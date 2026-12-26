/**
 * Manager Pulse: the only module that queues league captures.
 *
 * docs/manager-pulse/manager-pulse-plan.md sections 3.1, 4.1-4.5 and 9.
 *
 * ORDER OF OPERATIONS, AND IT MATTERS (section 9's "validate before claiming
 * anything" rule, the same one Trade Ideas holds):
 *   1. Validate the handle shape. Invalid returns not_found, no network call,
 *      no rate-limit spend.
 *   2. Resolve the handle against Sleeper. Unknown returns not_found.
 *   3. Claim the lookup rate-limit slot (fails closed).
 *   4. Discover the league-seasons. A season Sleeper never answered for
 *      returns error, before anything is claimed. None found returns empty.
 *   5. Decide needs_capture per league-season from one batched read of
 *      leagues.capture_completed_at / status / season, via
 *      lib/manager-pulse/freshness.ts. A league we hold no row for always
 *      needs capture; never guessed.
 *   6. Claim the run via try_claim_manager_pulse, spending the count of
 *      league-seasons that need capture against a rolling-hour budget. A
 *      budget reply returns throttled with the retry window and the used and
 *      total figures; a resumed reply (an open run for this exact reader,
 *      subject and window already exists) skips straight to reading its
 *      progress rather than enqueueing anything new.
 *   7. Call enqueue_manager_pulse_capture with the league list, for a fresh
 *      claim only, then wake the sync worker so it drains without waiting
 *      for the next cron tick.
 *
 * A stale link must not burn a reader's rate-limit budget, and garbage input
 * must gain an attacker nothing: that is why validation runs before the
 * Sleeper call and the Sleeper call runs before the rate-limit claim.
 *
 * BOTH RPCS ARE SERVICE-ROLE ONLY (migrations 0257 and 0265: SECURITY
 * DEFINER, revoked from public/anon/authenticated by name, granted to
 * service_role only), so `admin` here must be the service-role client, never
 * a session-scoped one.
 */

import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { currentNflSeason } from "@/lib/sleeper";
import { wakeLeagueSyncWorker } from "@/lib/league-sync-wake";
import { discoverLeagueSeasons, isValidSleeperHandle, resolveManagerHandle } from "./discover";
import { managerPulseNeedsCapture, type LeagueCaptureState } from "./freshness";
import { claimManagerLookupSlot } from "./rate-limit";
import { loadManagerPulseSettings } from "./settings";
import type { CaptureProgress, ManagerPulseSettings } from "./types";

export type CaptureOutcome =
  | { status: "started"; runId: string; progress: CaptureProgress }
  | { status: "warm"; runId: string; progress: CaptureProgress }
  | {
      status: "throttled";
      retryAfterSeconds: number;
      budgetUsed?: number;
      budgetTotal?: number;
    }
  | { status: "not_found" }
  | { status: "empty" }
  | { status: "error"; detail: string };

type TryClaimManagerPulseResult = {
  claimed?: boolean;
  run_id?: string;
  resumed?: boolean;
  reason?: string;
  retry_after_seconds?: number;
  budget_used?: number;
  budget_total?: number;
};

/**
 * A budget large enough that no real reader can hit it, passed for an admin
 * bypass instead of a special-cased SQL path. Comfortably inside Postgres's
 * int4 range so the RPC argument never overflows.
 */
const UNRESTRICTED_LEAGUE_BUDGET = 1_000_000_000;

const BUDGET_WINDOW_SECONDS = 3600;

/** Clamp a requested season window into the settings-declared bounds, defaulting when absent. */
function resolveSeasonWindowSize(seasons: number | undefined, settings: ManagerPulseSettings): number {
  const { seasonWindowDefault, seasonWindowMin, seasonWindowMax } = settings.capture;
  const requested =
    typeof seasons === "number" && Number.isFinite(seasons) ? Math.trunc(seasons) : seasonWindowDefault;
  return Math.min(seasonWindowMax, Math.max(seasonWindowMin, requested));
}

/** How many ids one `.in()` filter carries. Keeps every request line well under PostgREST's limit. */
const ID_CHUNK = 200;

/**
 * The league-seasons this run will NEWLY queue, which is what the budget is
 * charged for: ones that need a capture and that nobody is already capturing
 * with a footprint job. Pure, so the rule is testable without a database.
 */
export function countLeaguesToQueue(
  leagueSeasons: { sleeperLeagueId: string }[],
  needsCapture: (sleeperLeagueId: string) => boolean,
  inFlight: ReadonlySet<string>,
): number {
  let count = 0;
  for (const ls of leagueSeasons) {
    if (needsCapture(ls.sleeperLeagueId) && !inFlight.has(ls.sleeperLeagueId)) count += 1;
  }
  return count;
}

/**
 * Which of these leagues already have a footprint job pending or processing,
 * for ANY reader. The same rule `enqueue_manager_pulse_capture` links on, so a
 * league in this set is one the run will join rather than queue.
 *
 * On a failed read the set is empty, which charges the reader the full count:
 * the conservative side, and what happened before this existed.
 */
async function leaguesWithInFlightFootprintJob(
  admin: SupabaseClient<Database>,
  sleeperLeagueIds: string[],
): Promise<Set<string>> {
  const out = new Set<string>();
  const ids = [...new Set(sleeperLeagueIds)];
  try {
    for (let i = 0; i < ids.length; i += ID_CHUNK) {
      const { data, error } = await admin
        .from("league_sync_jobs")
        .select("sleeper_league_id")
        .eq("job_kind", "footprint")
        .in("status", ["pending", "processing"])
        .in("sleeper_league_id", ids.slice(i, i + ID_CHUNK));
      if (error) return new Set();
      for (const row of data ?? []) out.add(row.sleeper_league_id);
    }
  } catch {
    return new Set();
  }
  return out;
}

/** A past season whose capture failed this often is left alone for a while. */
export const FAILED_CAPTURE_LIMIT = 2;
/** How far back failed captures count against FAILED_CAPTURE_LIMIT. */
export const FAILED_CAPTURE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The leagues whose footprint job has used all its tries FAILED_CAPTURE_LIMIT
 * times inside the window. On a failed read, none: one extra try is cheap.
 */
async function leaguesThatKeepFailing(
  admin: SupabaseClient<Database>,
  sleeperLeagueIds: string[],
  nowMs: number,
): Promise<Set<string>> {
  const out = new Set<string>();
  const failures = new Map<string, number>();
  const since = new Date(nowMs - FAILED_CAPTURE_WINDOW_MS).toISOString();
  try {
    for (let i = 0; i < sleeperLeagueIds.length; i += ID_CHUNK) {
      const { data, error } = await admin
        .from("league_sync_jobs")
        .select("sleeper_league_id")
        .eq("job_kind", "footprint")
        .eq("status", "failed")
        .gte("finished_at", since)
        .in("sleeper_league_id", sleeperLeagueIds.slice(i, i + ID_CHUNK));
      if (error) return new Set();
      for (const row of data ?? []) {
        const count = (failures.get(row.sleeper_league_id) ?? 0) + 1;
        failures.set(row.sleeper_league_id, count);
        if (count >= FAILED_CAPTURE_LIMIT) out.add(row.sleeper_league_id);
      }
    }
  } catch {
    return new Set();
  }
  return out;
}

/**
 * Start (or resume, via the fresh-league short-circuit) a capture for one
 * Sleeper handle. Never throws: every failure mode is a member of
 * `CaptureOutcome`.
 */
export async function startManagerCapture(params: {
  admin: SupabaseClient<Database>;
  userId: string;
  handle: string;
  seasons?: number;
  settings: ManagerPulseSettings;
  /**
   * The already-resolved subject, when the caller has one.
   *
   * `getManagerFootprint` resolves the handle itself, because it has to meter
   * that resolution and it needs the Sleeper user id to read the cache before
   * deciding whether to capture at all. Passing the result down means one
   * outbound request per lookup rather than two identical ones.
   */
  resolved?: { sleeperUserId: string; handle: string; avatarUrl: string | null };
  /**
   * Skip the lookup rate limit and the per-user league budget.
   *
   * Set only for a verified admin, and only when
   * `settings.capture.adminBypassThrottle` is on. THROTTLING ONLY: it does not
   * widen `maxLeaguesPerRun`, does not change what a report contains, and does
   * not touch any authorization. Somebody has to be able to run this tool
   * twenty times in an afternoon to know whether it works.
   */
  bypassThrottle?: boolean;
}): Promise<CaptureOutcome> {
  const { admin, userId, handle, seasons, settings } = params;

  // 1. Validate the handle shape. No network call, no rate-limit spend.
  const trimmedHandle = typeof handle === "string" ? handle.trim() : "";
  if (!isValidSleeperHandle(trimmedHandle)) {
    return { status: "not_found" };
  }

  // 2. THE RATE-LIMIT CLAIM COMES BEFORE THE SLEEPER CALL.
  //
  // It used to sit after it, on the reasoning that a handle Sleeper has never
  // heard of should not cost a reader their budget. That reasoning is right
  // about the budget and wrong about the risk: resolving a handle IS the
  // enumerable, outbound, third-party call, so leaving it on the free side of
  // the line meant a signed-in reader could walk a wordlist through
  // /tools/manager-pulse/<candidate> at whatever rate they liked, learning
  // which handles exist and pointing our whole egress at api.sleeper.app while
  // they did it. Shape validation above still runs first, so garbage input is
  // still free; a well-formed guess is not.
  //
  // A caller that has already claimed and already resolved passes `resolved`
  // and is not charged twice.
  if (!params.resolved && !params.bypassThrottle) {
    const lookupClaim = await claimManagerLookupSlot({ admin, userId, settings });
    if (!lookupClaim.ok) {
      return { status: "throttled", retryAfterSeconds: lookupClaim.retryAfterSeconds };
    }
  }

  // 3. Resolve against Sleeper. Unknown handle, same outcome as an invalid one:
  // neither reveals to the caller which case it was. A lookup Sleeper never
  // answered is an error, not an unknown handle.
  let resolved = params.resolved;
  if (!resolved) {
    const lookup = await resolveManagerHandle(trimmedHandle);
    if (lookup.status === "failed") {
      return { status: "error", detail: "Sleeper did not answer the handle lookup." };
    }
    if (lookup.status === "not_found") return { status: "not_found" };
    resolved = lookup.subject;
  }

  const windowSize = resolveSeasonWindowSize(seasons, settings);
  const seasonTo = Number(currentNflSeason());
  const seasonFrom = seasonTo - windowSize + 1;

  // 4. Discover the league-seasons.
  const {
    leagueSeasons,
    failedSeasons,
    skipped: skippedAtDiscovery,
  } = await discoverLeagueSeasons({
    sleeperUserId: resolved.sleeperUserId,
    seasonFrom,
    seasonTo,
    settings,
  });

  // A season Sleeper never answered for is not a season with no leagues.
  // Returning here, before the leagueSeasons.length check and before any
  // claim, means a 429 on one season never gets cached as "this manager has
  // no leagues" and never spends the reader's budget on a report that would
  // be missing a whole season's evidence.
  if (failedSeasons.length > 0) {
    return {
      status: "error",
      detail: `Sleeper did not answer for ${failedSeasons.join(", ")}`,
    };
  }

  if (leagueSeasons.length === 0) {
    return { status: "empty" };
  }

  // 5. Decide needs_capture per league-season from one batched read.
  // A league we hold no row for is never guessed fresh: it always needs capture.
  const sleeperLeagueIds = [...new Set(leagueSeasons.map((ls) => ls.sleeperLeagueId))];
  // Chunked at 200: maxLeaguesPerRun defaults to 250 and the admin ceiling is
  // 500, either of which can hand this a longer list of league ids than one
  // .in() filter should carry.
  const leagueRows: {
    sleeper_league_id: string;
    capture_completed_at: string | null;
    status: string | null;
    season: number;
    frozen_at: string | null;
    last_pulsed_at: string | null;
  }[] = [];
  for (let i = 0; i < sleeperLeagueIds.length; i += 200) {
    const { data } = await admin
      .from("leagues")
      .select("sleeper_league_id, capture_completed_at, status, season, frozen_at, last_pulsed_at")
      .in("sleeper_league_id", sleeperLeagueIds.slice(i, i + 200));
    if (data) leagueRows.push(...data);
  }

  const stateByLeague = new Map<string, LeagueCaptureState>();
  for (const row of leagueRows) {
    stateByLeague.set(row.sleeper_league_id, {
      capture_completed_at: row.capture_completed_at,
      status: row.status,
      season: row.season,
      frozen_at: row.frozen_at,
      last_pulsed_at: row.last_pulsed_at,
    });
  }

  const nowMs = Date.now();
  // seasonTo is already "the current NFL season" (resolveSeasonWindowSize only
  // moves seasonFrom), so it is reused rather than computed a second time.
  const owed = (sleeperLeagueId: string): boolean =>
    managerPulseNeedsCapture(stateByLeague.get(sleeperLeagueId), settings, nowMs, seasonTo);
  // A past season that can never be captured in full would otherwise be queued,
  // and charged, on every report.
  // Built from the discovered seasons, so a league whose first capture always
  // fails, and so has no stored row, is paused too.
  const gaveUp = await leaguesThatKeepFailing(
    admin,
    leagueSeasons
      .filter((ls) => ls.season < seasonTo && owed(ls.sleeperLeagueId))
      .map((ls) => ls.sleeperLeagueId),
    nowMs,
  );
  const needsCapture = (sleeperLeagueId: string): boolean =>
    !gaveUp.has(sleeperLeagueId) && owed(sleeperLeagueId);

  // THE BUDGET IS CHARGED FOR NEW WORK ONLY. A league somebody is already
  // capturing with a footprint job is one `enqueue_manager_pulse_capture` will
  // LINK to rather than queue, and a linked league costs nothing (it is not in
  // `leagues_charged`). Counting it here anyway refused a reader for joining a
  // capture that was already paid for, which is exactly the case the "a
  // manager someone else is already capturing costs you nothing" promise on the
  // throttled page covers.
  const inFlight = await leaguesWithInFlightFootprintJob(
    admin,
    sleeperLeagueIds.filter((id) => needsCapture(id)),
  );
  const leaguesRequested = countLeaguesToQueue(leagueSeasons, needsCapture, inFlight);

  // 6. Claim the run.
  // No `as never`. The generated types carry both RPC signatures (migrations
  // 0257 and 0265), and casting the name away throws out exactly the argument
  // checking that regenerating them bought.
  const claimRunResult = await admin.rpc("try_claim_manager_pulse", {
    p_user_id: userId,
    p_sleeper_user_id: resolved.sleeperUserId,
    p_sleeper_handle: resolved.handle,
    p_season_from: seasonFrom,
    p_season_to: seasonTo,
    p_leagues_requested: leaguesRequested,
    p_league_budget: params.bypassThrottle
      ? UNRESTRICTED_LEAGUE_BUDGET
      : settings.capture.leaguesPerUserPerHour,
    p_budget_window_seconds: BUDGET_WINDOW_SECONDS,
  });

  if (claimRunResult.error) {
    return { status: "error", detail: claimRunResult.error.message };
  }

  const claimRun = (claimRunResult.data ?? {}) as TryClaimManagerPulseResult;
  if (claimRun.claimed !== true || !claimRun.run_id) {
    if (claimRun.reason === "budget") {
      return {
        status: "throttled",
        retryAfterSeconds: claimRun.retry_after_seconds ?? BUDGET_WINDOW_SECONDS,
        budgetUsed: claimRun.budget_used ?? 0,
        budgetTotal: claimRun.budget_total ?? settings.capture.leaguesPerUserPerHour,
      };
    }
    return { status: "error", detail: `could not open a run (${claimRun.reason ?? "unknown"})` };
  }

  const runId = claimRun.run_id;

  // A RESUMED CLAIM SKIPS THE ENQUEUE ENTIRELY. The RPC found an open run for
  // this exact (user, subject, window) already in flight, so nothing new is
  // being asked of Sleeper: this call just reads where that run stands.
  // `findOpenRun` below exists for the same reason and saves this RPC round
  // trip on every poll-driven render; this is the belt-and-braces path for a
  // caller that claims directly.
  if (claimRun.resumed === true) {
    const progress = await readCaptureProgress(admin, runId, settings);
    if (!progress) {
      return { status: "error", detail: "the run was opened but its progress could not be read" };
    }
    return progress.status === "computing" || progress.status === "complete"
      ? { status: "warm", runId, progress }
      : { status: "started", runId, progress };
  }

  // The league-seasons discovery found and the per-lookup cap dropped. Written
  // BEFORE the enqueue, because a run that needs nothing queued moves straight
  // to 'computing' inside the enqueue and the drainer can finalize it at once;
  // written after, the report could be built without the count. A failed write
  // ends the run here: the report would otherwise say no league was skipped.
  if (skippedAtDiscovery > 0) {
    let failure: string | null = null;
    try {
      // Untyped: the column arrives with migration 0325, ahead of regenerated types.
      const { error } = await (admin as unknown as SupabaseClient)
        .from("manager_pulse_runs")
        .update({ leagues_skipped: skippedAtDiscovery })
        .eq("id", runId);
      failure = error?.message ?? null;
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err);
    }
    if (failure !== null) {
      await releaseFailedRun(admin, runId, "Could not save how many leagues were skipped.");
      return { status: "error", detail: failure };
    }
  }

  // 7. Enqueue what the run needs.
  const leaguesPayload = leagueSeasons.map((ls) => ({
    sleeper_league_id: ls.sleeperLeagueId,
    season: ls.season,
    league_name: ls.leagueName,
    league_category: ls.category,
    needs_capture: needsCapture(ls.sleeperLeagueId),
    // Not queued and not read: stored as failed (migration 0417), so the report
    // never counts it as part of the history.
    paused: gaveUp.has(ls.sleeperLeagueId),
  }));

  const enqueueResult = await admin.rpc("enqueue_manager_pulse_capture", {
    p_run_id: runId,
    p_leagues: leaguesPayload,
    p_max_leagues: settings.capture.maxLeaguesPerRun,
  });

  if (enqueueResult.error) {
    await releaseFailedRun(admin, runId, "Could not queue this lookup's leagues.");
    return { status: "error", detail: enqueueResult.error.message };
  }

  const progress = await readCaptureProgress(admin, runId, settings);
  if (!progress) {
    return { status: "error", detail: "the run was opened but its progress could not be read" };
  }

  // Wake the sync worker so a fresh queue (or a run that has already moved
  // straight to computing and needs finalizing) drains now rather than
  // waiting for the next cron tick. Never awaited on the request path: a
  // failed wake costs at most one minute, which is what the cron tick is for.
  const enqueue = (enqueueResult.data ?? {}) as { queued?: number };
  if ((enqueue.queued ?? 0) > 0 || progress.status === "computing") {
    after(async () => {
      await wakeLeagueSyncWorker("manager-pulse-enqueue");
    });
  }

  // A run that queued nothing (everything already fresh) moves straight to
  // 'computing' inside enqueue_manager_pulse_capture; that is the "warm"
  // outcome. Anything still 'capturing' has real Sleeper work in flight.
  return progress.status === "computing" || progress.status === "complete"
    ? { status: "warm", runId, progress }
    : { status: "started", runId, progress };
}

/**
 * Close a run that queued nothing, without charging the reader for it.
 *
 * THE RUN IS RELEASED, OR THE READER LOSES AN HOUR TO OUR ERROR.
 * `try_claim_manager_pulse` has already written the run row with
 * `counts_against_cooldown` defaulting true, and only a successful enqueue
 * clears it. Returning without this would leave a run that queued nothing
 * holding the reader's whole budget, so a transient database error on our side
 * locks them out for an hour. The bulk sync equivalent has always deleted its
 * own request row when it queued nothing (migration 0172); this is the same
 * courtesy.
 *
 * The flag is cleared rather than the row deleted, because the row is also the
 * observability record: an admin looking at /admin/manager-pulse/runs should
 * see that this run happened and failed, not an absence.
 *
 * TRIED TWICE, because whatever failed the run may have failed this too. If
 * neither try works, readCaptureProgress closes the run once it is
 * PENDING_RUN_STALE_MS old. Only a run still 'pending' is touched, so one that
 * did get queued is never closed. Returns whether it closed the run.
 *
 * Never throws. The caller is already returning an error.
 */
async function releaseFailedRun(
  admin: SupabaseClient<Database>,
  runId: string,
  detail: string,
): Promise<boolean> {
  let failure: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const now = new Date().toISOString();
    try {
      const { data, error } = await admin
        .from("manager_pulse_runs")
        .update({
          status: "error",
          detail,
          counts_against_cooldown: false,
          completed_at: now,
          updated_at: now,
        })
        .eq("id", runId)
        .eq("status", "pending")
        .select("id");
      if (!error) return (data ?? []).length > 0;
      failure = error.message;
    } catch (err) {
      failure = err;
    }
  }
  console.error("[manager-pulse] could not close a failed run", failure);
  return false;
}

/**
 * How old a 'pending' run is before somebody waiting on it is told it failed.
 *
 * 'pending' lasts from the claim to the enqueue, a moment inside one request.
 * The drainer's own sweep waits a quarter of an hour (PENDING_RUN_ABANDON_MS in
 * finalize.ts), which is too long for a reader looking at a progress bar with
 * nothing behind it.
 */
const PENDING_RUN_STALE_MS = 60_000;
const PENDING_RUN_STALE_DETAIL =
  "This lookup was interrupted before its leagues were queued. Try again.";

/**
 * Close out any league row whose JOB has already finished.
 *
 * THE RACE THIS EXISTS FOR, AND IT STALLS A RUN FOREVER.
 * `enqueue_manager_pulse_capture` (migration 0257) does not duplicate a job
 * for a league that is already syncing for this user: it LINKS the new run's
 * league row to the existing job. The worker closes a job by updating every
 * `manager_pulse_run_leagues` row that points at it. Those two steps are not
 * ordered against each other, so a link written in the instant AFTER the
 * worker's update lands on a job that is already `done`, and nothing will ever
 * update that row again: the queue is empty, so no worker pass touches the job
 * a second time. The run sits at "45 of 60 leagues read" for good, the poller
 * keeps polling, and the reader is told the sync is still going when every
 * league it was waiting on finished minutes ago.
 *
 * Reconciling on read is the fix because the JOB is the fact and the run row
 * is bookkeeping about it. This writes nothing that is not already true: a row
 * only moves when its own job says it is finished.
 *
 * Costs one indexed read on a run that still has open rows, and nothing at all
 * once there are none, which is the common case.
 *
 * Never throws. A failed reconcile leaves the counts where they were.
 */
async function reconcileFinishedJobs(
  admin: SupabaseClient<Database>,
  runId: string,
): Promise<void> {
  try {
    const { data: open, error } = await admin
      .from("manager_pulse_run_leagues")
      .select("id, job_id")
      .eq("run_id", runId)
      .in("status", ["pending", "queued"])
      .not("job_id", "is", null);
    if (error || !open || open.length === 0) return;

    const jobIds = [...new Set(open.map((row) => row.job_id).filter((id): id is string => !!id))];
    if (jobIds.length === 0) return;

    // CHUNKED. A large history links up to maxLeaguesPerRun jobs (500 at the
    // admin ceiling), and one `.in()` of that many UUIDs runs past PostgREST's
    // request-line limit, comes back 414, and this whole reconcile silently
    // does nothing on every poll, which is the stall it exists to prevent.
    const statusByJob = new Map<string, string>();
    for (let i = 0; i < jobIds.length; i += ID_CHUNK) {
      const { data: jobs, error: jobsError } = await admin
        .from("league_sync_jobs")
        .select("id, status")
        .in("id", jobIds.slice(i, i + ID_CHUNK));
      if (jobsError || !jobs) return;
      for (const job of jobs) statusByJob.set(job.id, job.status);
    }
    const doneIds: string[] = [];
    const failedIds: string[] = [];
    for (const row of open) {
      const jobStatus = row.job_id ? statusByJob.get(row.job_id) : undefined;
      if (jobStatus === "done") doneIds.push(row.id);
      else if (jobStatus === "failed") failedIds.push(row.id);
    }

    const now = new Date().toISOString();
    for (let i = 0; i < doneIds.length; i += ID_CHUNK) {
      await admin
        .from("manager_pulse_run_leagues")
        .update({ status: "done", detail: null, updated_at: now })
        .in("id", doneIds.slice(i, i + ID_CHUNK));
    }
    for (let i = 0; i < failedIds.length; i += ID_CHUNK) {
      await admin
        .from("manager_pulse_run_leagues")
        .update({
          status: "failed",
          detail: "This league could not be read from Sleeper.",
          updated_at: now,
        })
        .in("id", failedIds.slice(i, i + ID_CHUNK));
    }

    if (doneIds.length + failedIds.length === open.length) {
      // Nothing left waiting, so the run can move on. Guarded on 'capturing'
      // exactly as the worker's own recount is, so a late close can never send
      // a run backwards from 'computing', 'complete' or 'error'.
      await admin
        .from("manager_pulse_runs")
        .update({ status: "computing", updated_at: now })
        .eq("id", runId)
        .eq("status", "capturing");
    }
  } catch {
    // Bookkeeping. The report is built from the league rows either way.
  }
}

/**
 * Real, counted progress for one run. Reads `manager_pulse_runs` for the
 * status and totals, a grouped read over `manager_pulse_run_leagues` for
 * `leaguesDone` / `leaguesFailed` (the live truth: the run row's own counters
 * are updated by the sync worker as jobs close out and can lag a moment
 * behind the league rows they are derived from), then the linked jobs
 * themselves for `leaguesProcessing`, `queueAhead` and `workerSeenAt`, and
 * finally the live-report cache for `partialVersion`.
 *
 * Reconciles first, so a league whose job finished but whose row was never
 * closed does not hold the run open forever. See reconcileFinishedJobs.
 *
 * `settings`: pass it in when the caller already has it, to avoid a second
 * read of the single-row settings table.
 *
 * Never throws.
 */
export async function readCaptureProgress(
  admin: SupabaseClient<Database>,
  runId: string,
  settings?: ManagerPulseSettings,
): Promise<CaptureProgress | null> {
  try {
    await reconcileFinishedJobs(admin, runId);

    const { data: run, error: runError } = await admin
      .from("manager_pulse_runs")
      .select(
        "id, status, requested_at, sleeper_user_id, season_from, season_to, leagues_total, leagues_done, leagues_failed, detail",
      )
      .eq("id", runId)
      .maybeSingle();
    if (runError || !run) return null;

    if (
      run.status === "pending" &&
      Date.now() - Date.parse(run.requested_at) > PENDING_RUN_STALE_MS &&
      (await releaseFailedRun(admin, runId, PENDING_RUN_STALE_DETAIL))
    ) {
      run.status = "error";
      run.detail = PENDING_RUN_STALE_DETAIL;
    }

    const { data: leagueRows } = await admin
      .from("manager_pulse_run_leagues")
      .select("status, job_id")
      .eq("run_id", runId);

    let leaguesDone = run.leagues_done;
    let leaguesFailed = run.leagues_failed;
    const jobIds: string[] = [];
    if (leagueRows) {
      leaguesDone = 0;
      leaguesFailed = 0;
      for (const row of leagueRows) {
        if (row.status === "fresh" || row.status === "done") leaguesDone += 1;
        else if (row.status === "failed") leaguesFailed += 1;
        if ((row.status === "queued" || row.status === "pending") && row.job_id) {
          jobIds.push(row.job_id);
        }
      }
    }

    let leaguesProcessing = 0;
    let queueAhead = 0;
    let workerSeenAt: string | null = null;
    if (jobIds.length > 0) {
      // 200-id chunk: a run linking more than 200 open jobs reports
      // processing counts over its first 200, which is a display figure.
      const { data: jobs } = await admin
        .from("league_sync_jobs")
        .select("status, updated_at, created_at")
        .in("id", jobIds.slice(0, 200));
      let oldestPending: string | null = null;
      for (const job of jobs ?? []) {
        if (job.status === "processing") leaguesProcessing += 1;
        if (!workerSeenAt || job.updated_at > workerSeenAt) workerSeenAt = job.updated_at;
        if (job.status === "pending" && (!oldestPending || job.created_at < oldestPending)) {
          oldestPending = job.created_at;
        }
      }
      if (oldestPending) {
        // NO "NOT IN (id, id, id, ...)" HERE. Migration 0267 added
        // league_sync_jobs_pending_created_idx on (created_at) where
        // status = 'pending', which turns the count below into a range scan,
        // but a NOT IN list of up to 250 UUIDs (the maxLeaguesPerRun default,
        // 500 at the admin ceiling) defeats that index and runs to about
        // 9.3 kB of query string, past PostgREST's 8 kB request-line buffer:
        // it comes back 414, `count` lands as null, queueAhead silently reads
        // 0, and a reader is told nothing is ahead of them when a hundred
        // jobs are.
        //
        // The exclusion this run needs is done in JavaScript instead, over
        // the jobs already fetched above. It cannot be pushed into the
        // filter without reintroducing the same unbounded id list: none of
        // this run's own pending jobs can have a created_at strictly before
        // its own oldest pending job (oldestPending is that minimum by
        // construction), so ownOlder is 0 in the ordinary case and only ever
        // guards the case where the 200-job slice above did not capture this
        // run's true oldest pending job.
        const { count } = await admin
          .from("league_sync_jobs")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
          .lt("created_at", oldestPending);
        const ownOlder = (jobs ?? []).filter(
          (job) => job.status === "pending" && job.created_at < oldestPending!,
        ).length;
        queueAhead = Math.max(0, (count ?? 0) - ownOlder);
      }
    }

    const modelVersion = settings
      ? settings.modelVersion
      : (await loadManagerPulseSettings(admin)).modelVersion;

    const { data: live } = await admin
      .from("manager_pulse_live_reports")
      .select("version")
      .eq("sleeper_user_id", run.sleeper_user_id)
      .eq("season_from", run.season_from)
      .eq("season_to", run.season_to)
      .eq("model_version", modelVersion)
      .maybeSingle();

    return {
      runId: run.id,
      status: run.status as CaptureProgress["status"],
      requestedAt: run.requested_at,
      leaguesTotal: run.leagues_total,
      leaguesDone,
      leaguesFailed,
      leaguesProcessing,
      queueAhead,
      workerSeenAt,
      partialVersion: live?.version ?? 0,
      detail: run.detail,
    };
  } catch {
    return null;
  }
}

/**
 * The run this reader already has open for this exact question, if there is
 * one.
 *
 * A capture is not instant: it queues footprint jobs that a background worker
 * drains over minutes, and the page renders again (a poll's `router.refresh`,
 * a manual reload, a return visit) while that is happening. Every one of those
 * renders used to walk straight back into `startManagerCapture`, which claims a
 * NEW run, which is exactly what the per-user budget exists to refuse. The
 * result was the worst possible ending: the reader waited out the whole
 * capture, the leagues finished syncing, and the next render answered "one
 * lookup at a time" and left the report unbuilt for an hour.
 *
 * A RUN IS THE UNIT OF WORK, SO A SECOND RENDER RESUMES IT RATHER THAN
 * REPLACING IT. This finds the open one and the caller carries on with it, at
 * no budget cost, because nothing new is being asked of Sleeper.
 *
 * Only runs for the SAME (reader, subject, window) qualify. A reader who moves
 * on to a different manager is asking a different question and takes the
 * normal path.
 *
 * AND ONLY A RUN THAT IS STILL MOVING. A run whose worker died mid-drain must
 * not stay "open" forever, or resuming it parks the reader on a progress bar
 * that can never reach the end, which is a worse ending than the one this
 * function exists to fix. Rather than bounding this by the run's own age
 * (`updated_at`, which can lag), liveness is checked against the JOBS a run's
 * still-open league rows point at: if none of them is still pending or
 * processing, or every processing one has gone quiet for longer than twice
 * `settings.sync.staleProcessingMinutes`, the run is treated as abandoned. A
 * run with no open job rows at all (everything computing, or every league
 * already fresh) is alive by definition; there is nothing left to check.
 *
 * `try_claim_manager_pulse`'s own `resumed: true` reply (migration 0265) makes
 * this belt and braces rather than the only guard, but it is kept because it
 * saves the RPC round trip on every poll-driven render.
 *
 * Never throws: an unreadable run is simply no run, and the caller falls back
 * to claiming a fresh one.
 */
export async function findOpenRun(
  admin: SupabaseClient<Database>,
  params: {
    userId: string;
    sleeperUserId: string;
    seasonFrom: number;
    seasonTo: number;
    settings: ManagerPulseSettings;
  },
): Promise<{ runId: string; progress: CaptureProgress } | null> {
  try {
    const { data, error } = await admin
      .from("manager_pulse_runs")
      .select("id")
      .eq("user_id", params.userId)
      .eq("sleeper_user_id", params.sleeperUserId)
      .eq("season_from", params.seasonFrom)
      .eq("season_to", params.seasonTo)
      .in("status", ["pending", "capturing", "computing"])
      .order("requested_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;

    const { data: openRows } = await admin
      .from("manager_pulse_run_leagues")
      .select("job_id")
      .eq("run_id", data.id)
      .in("status", ["pending", "queued"])
      .not("job_id", "is", null)
      .limit(200);
    const jobIds = (openRows ?? []).map((r) => r.job_id).filter((id): id is string => !!id);
    if (jobIds.length > 0) {
      const stale = new Date(
        Date.now() - params.settings.sync.staleProcessingMinutes * 2 * 60_000,
      ).toISOString();
      const { count } = await admin
        .from("league_sync_jobs")
        .select("id", { count: "exact", head: true })
        .in("id", jobIds)
        .in("status", ["pending", "processing"]);
      const { count: deadCount } = await admin
        .from("league_sync_jobs")
        .select("id", { count: "exact", head: true })
        .in("id", jobIds)
        .eq("status", "processing")
        .lt("updated_at", stale);
      if ((count ?? 0) === 0 || (deadCount ?? 0) === jobIds.length) return null; // nothing alive
    }

    const progress = await readCaptureProgress(admin, data.id, params.settings);
    // An error here is a run that was found stuck and has just been closed.
    if (!progress || progress.status === "error") return null;
    return { runId: data.id, progress };
  } catch {
    return null;
  }
}
