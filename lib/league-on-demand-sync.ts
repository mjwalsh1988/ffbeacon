import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  captureIsOwed,
  isLeaguePulseFresh,
  pulseLeagueCore,
  pulseLeagueDerived,
  readCaptureState,
  scoresAreMissing,
} from "@/lib/league-pulse";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import type { OutdatedLeague } from "@/lib/stale-rosters-notice";
import {
  GUEST_SYNC_BUSY_MESSAGE,
  GUEST_SYNC_SITE_BUDGET,
} from "@/lib/league-endpoint-limits";
import { preDraftVerdictIsReopened, withinRetryBackoff } from "@/lib/league-power-pulse";

/**
 * Sync one league on demand, from wherever the reader happens to be.
 *
 * A league nobody has opened has no rosters stored, which used to make it a
 * dead end in every tool that asks you to pick one: the FAAB calculator grayed
 * it out, the Beacon Breakdown refused to compare against it. Picking it now
 * runs exactly the sync opening the league would have run, and the tool carries
 * on with the answer.
 *
 * ONE BUDGET FOR EVERY CALLER. The claim below is the same per-visitor slot
 * /api/leagues/[league_id]/sync holds, so a reader alternating between the
 * League Pulse list, the FAAB calculator, and the Breakdown cannot buy three
 * sync budgets. The claim is atomic (a SECURITY DEFINER RPC behind a row lock),
 * so two picks landing together collapse into one sync.
 *
 * SIGNED-OUT CALLERS ALSO SHARE ONE SITE-WIDE BUDGET
 * (GUEST_SYNC_SITE_BUDGET), claimed after their own slot and only when a sync
 * is really needed, so one visitor cannot use it up and a fresh or frozen
 * league costs none of it.
 *
 * The slot is released in a finally, so a sync that throws costs a cooldown
 * rather than locking the visitor out until the lease expires.
 */

type ServiceClient = SupabaseClient<Database>;

/** Gap between the end of one sync and the start of the next. Matches the
 *  p_cooldown_seconds default on try_claim_league_sync, and COOLDOWN_SECONDS in
 *  lib/league-sync-queue.tsx. */
export const LEAGUE_SYNC_COOLDOWN_SECONDS = 5;

/**
 * How long a claim may sit unreleased before another request may take it over.
 * Only reached when a process dies mid-sync; a normal run releases in a finally.
 */
export const LEAGUE_SYNC_LEASE_SECONDS = 180;

/**
 * What we tell a caller blocked by their own in-flight sync. The RPC reports the
 * remaining lease, which is a crash guard and not a real wait, so quoting it
 * back would tell someone to wait three minutes for work that is seconds away.
 */
const IN_FLIGHT_RETRY_SECONDS = 5;

export type LeagueSyncFailure =
  /** Another sync by this visitor is running right now. */
  | "in_flight"
  /** This visitor synced something moments ago. */
  | "cooldown"
  /** Signed-out visitors together have used up their shared budget. */
  | "busy"
  /** Sleeper does not know about this league. */
  | "not_found"
  /** The claim itself could not be evaluated, or the sync threw. */
  | "failed";

export type LeagueSyncOutcome =
  | { ok: true; cached: boolean }
  | { ok: false; reason: LeagueSyncFailure; error: string; retryInSeconds: number };

/**
 * Bring the leagues a many-league tool is about to read back inside the
 * 60-minute cache, before it reads them.
 *
 * The cross-league tools (every-league FAAB bids, the portfolio Trade Finder,
 * the Free Agent Finder) answered straight from stored rosters, so a league
 * synced once was read as it stood that day for as long as nobody opened it.
 * This is the same freshness rule League Pulse runs on, applied up front.
 *
 * Only leagues we ALREADY HOLD are refreshed. A league never synced stays the
 * caller's "we hold nothing for this league" case, as before: pulling a whole
 * portfolio of new leagues from Sleeper is the Sync all button's job, not a
 * side effect of one search.
 *
 * Deliberately not behind the per-visitor claim in syncLeagueOnDemand, whose
 * five-second cooldown would let one league in a batch through and refuse the
 * rest. Each caller holds its own per-minute limit, every Sleeper call still
 * draws on the site-wide budget in lib/sleeper-budget.ts, and a league refreshed
 * here is fresh for an hour, so it cannot be charged twice inside that window.
 *
 * `max` takes the STALEST leagues first, so repeated runs work through a large
 * portfolio rather than refreshing the same few each time. Never throws: a
 * failed refresh leaves the stored rows in place, which is what the caller
 * would have read anyway. Those leagues, and any past `max`, come back in
 * `outdated` so the tool can say so; `checkFailed` means we could not read
 * which leagues were stale at all.
 */
export async function refreshStaleLeagues(
  admin: ServiceClient,
  sleeperLeagueIds: string[],
  options: {
    /** Also run the transaction and derived pass. Off when only rosters are read. */
    derived: boolean;
    max: number;
    concurrency: number;
  },
): Promise<{
  refreshed: number;
  failed: number;
  outdated: OutdatedLeague[];
  checkFailed: boolean;
}> {
  const ids = [...new Set(sleeperLeagueIds)];
  if (ids.length === 0 || options.max <= 0) {
    return { refreshed: 0, failed: 0, outdated: [], checkFailed: false };
  }

  const { data: rows, error } = await admin
    .from("leagues")
    .select("sleeper_league_id, name, last_pulsed_at, pulse_status, frozen_at")
    .in("sleeper_league_id", ids);
  if (error) {
    console.warn("[league-sync] stale check failed", error);
    return { refreshed: 0, failed: 0, outdated: [], checkFailed: true };
  }

  const now = Date.now();
  const stale = (rows ?? [])
    // A frozen past season is never refreshed: what is stored is the answer.
    .filter((r) => !r.frozen_at && !isLeaguePulseFresh(r, now))
    .sort(
      (a, b) =>
        (a.last_pulsed_at ? new Date(a.last_pulsed_at).getTime() : 0) -
        (b.last_pulsed_at ? new Date(b.last_pulsed_at).getTime() : 0),
    );

  const asStored = (r: (typeof stale)[number]): OutdatedLeague => ({
    name: r.name,
    lastSyncedAt: r.last_pulsed_at,
  });
  // Stale leagues past the cap are read as stored.
  const outdated = stale.slice(options.max).map(asStored);
  const due = stale.slice(0, options.max);

  let refreshed = 0;
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < due.length) {
      const row = due[next];
      const sleeperLeagueId = row.sleeper_league_id;
      next += 1;
      let rostersRefreshed = false;
      try {
        // A finished league can still trade, and the caller prices its rosters.
        const core = await pulseLeagueCore(admin, sleeperLeagueId, { resyncSettled: true });
        // A failed child request left the old rows in place: not refreshed.
        if (!core.ok || core.syncFailed) {
          failed += 1;
          outdated.push(asStored(row));
          continue;
        }
        rostersRefreshed = true;
        if (options.derived) {
          await pulseLeagueDerived(admin, core.leagueRowId, {
            resynced: !core.cached,
          });
        }
        refreshed += 1;
      } catch (err) {
        failed += 1;
        if (!rostersRefreshed) outdated.push(asStored(row));
        console.error(
          `[league-sync] refresh failed for ${sleeperLeagueId}:`,
          (err as Error).message,
        );
      }
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.max(1, Math.min(options.concurrency, due.length)) },
      worker,
    ),
  );
  return { refreshed, failed, outdated, checkFailed: false };
}

/** A sync that did not finish for a reason that passes: retry after the cooldown. */
function temporaryFailure(): LeagueSyncOutcome {
  return {
    ok: false,
    reason: "failed",
    error: "That sync did not finish. Try again in a few seconds.",
    retryInSeconds: LEAGUE_SYNC_COOLDOWN_SECONDS,
  };
}

/**
 * Whether a stored league may still be owed a Power Pulse run. 'ok' has one and
 * 'settled' has its answer, unless that answer was reached before a draft or a
 * schedule and the league has synced since (the model's own rule). No status
 * means it was never attempted (a footprint sync stores rosters without it).
 * 'error' and 'skipped' are owed once the model's own retry window has passed:
 * inside it the run would calculate nothing, after paying for the whole derived
 * pass.
 */
function powerPulseIsOwed(row: {
  status?: string | null;
  power_pulse_status?: string | null;
  power_pulse_detail?: string | null;
  power_pulse_attempted_at?: string | null;
  last_pulsed_at: string | null;
}): boolean {
  const status = row.power_pulse_status;
  if (status === "ok") return false;
  if (status === "settled") {
    return (
      row.status !== "complete" &&
      preDraftVerdictIsReopened({
        last_pulsed_at: row.last_pulsed_at,
        power_pulse_detail: row.power_pulse_detail ?? null,
        power_pulse_attempted_at: row.power_pulse_attempted_at ?? null,
      })
    );
  }
  if (status === "error" || status === "skipped") {
    return !withinRetryBackoff({
      power_pulse_status: status,
      power_pulse_detail: null,
      power_pulse_attempted_at: row.power_pulse_attempted_at ?? null,
      last_pulsed_at: row.last_pulsed_at,
    });
  }
  return true;
}

export async function syncLeagueOnDemand(
  admin: ServiceClient,
  sleeperLeagueId: string,
  actorKey: string,
  options: {
    /** The Sync button: a fresh copy with no projection still gets one, and
     *  one still owed its transactions and brackets takes them. Tools that only
     *  read rosters leave this off and never pay the cooldown. */
    calculateIfMissing?: boolean;
  } = {},
): Promise<LeagueSyncOutcome> {
  // A league synced inside the last hour is answered without the claim. The
  // pulse below would make no Sleeper call for it anyway, and charging the slot
  // would put a five-second cooldown between two picks of fresh leagues. This
  // is what lets the tools call this on EVERY pick rather than only the first,
  // which is how a league synced once used to be priced off day-old rosters.
  const { data: stored } = await admin
    .from("leagues")
    .select(
      "id, status, last_pulsed_at, pulse_status, frozen_at, power_pulse_status, power_pulse_detail, power_pulse_attempted_at",
    )
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  // A frozen past season is a stored snapshot and is never synced again.
  if (stored?.frozen_at) return { ok: true, cached: true };
  // Set when the stored copy is fresh and only its derived half is missing.
  let calculateOnly: string | null = null;
  // The last sync did not get the scores, so this press pulls them again
  // whatever the retry gap says. The claim below still limits it.
  let scoresMissing = false;
  if (stored && isLeaguePulseFresh(stored)) {
    if (!options.calculateIfMissing) return { ok: true, cached: true };
    const capture = await readCaptureState(admin, stored.id);
    scoresMissing = capture !== null && scoresAreMissing(capture);
    if (!scoresMissing && !powerPulseIsOwed(stored)) {
      if (!capture || !captureIsOwed(capture)) return { ok: true, cached: true };
    }
    calculateOnly = stored.id;
  }

  const { data: claim, error: claimErr } = await admin.rpc(
    "try_claim_league_sync" as never,
    {
      p_actor_key: actorKey,
      p_sleeper_league_id: sleeperLeagueId,
      p_cooldown_seconds: LEAGUE_SYNC_COOLDOWN_SECONDS,
      p_lease_seconds: LEAGUE_SYNC_LEASE_SECONDS,
    } as never,
  );
  if (claimErr) {
    console.error("[league-sync] claim rpc failed", claimErr);
    return {
      ok: false,
      reason: "failed",
      error: "We could not start that sync. Try again shortly.",
      retryInSeconds: LEAGUE_SYNC_COOLDOWN_SECONDS,
    };
  }

  const result = (claim ?? {}) as {
    claimed?: boolean;
    retry_after_seconds?: number;
    in_flight?: boolean;
    /** Which claim this is. Missing until migration 0443 is applied. */
    claimed_at?: string;
  };
  if (result.claimed !== true) {
    const inFlight = result.in_flight === true;
    return {
      ok: false,
      reason: inFlight ? "in_flight" : "cooldown",
      error: inFlight
        ? "One league syncs at a time. Wait for the current one to finish."
        : `Only one sync every ${LEAGUE_SYNC_COOLDOWN_SECONDS} seconds.`,
      retryInSeconds: inFlight
        ? IN_FLIGHT_RETRY_SECONDS
        : (result.retry_after_seconds ?? LEAGUE_SYNC_COOLDOWN_SECONDS),
    };
  }

  try {
    // Every caller's actor key starts "user:" or "ip:" (lib/rate-limit-actor.ts).
    if (!actorKey.startsWith("user:") && !(await claimRateLimitSlot(GUEST_SYNC_SITE_BUDGET))) {
      return {
        ok: false,
        reason: "busy",
        error: GUEST_SYNC_BUSY_MESSAGE,
        retryInSeconds: GUEST_SYNC_SITE_BUDGET.windowSeconds,
      };
    }

    if (calculateOnly) {
      const owed = await pulseLeagueDerived(admin, calculateOnly, { resynced: scoresMissing });
      return owed.scoresFailed ? temporaryFailure() : { ok: true, cached: true };
    }

    // Exactly what the deep view does, in the same order. Core first, so a
    // league Sleeper does not know about fails before any derived work starts.
    // resyncSettled: the reader asked for this league, finished or not.
    const core = await pulseLeagueCore(admin, sleeperLeagueId, { resyncSettled: true });
    if (!core.ok) {
      // Only Sleeper saying "no such league" is a not-found. A timeout, a
      // throttle or our own failed write says nothing about the league, and
      // telling the reader it does not exist sent them away from a real one.
      if (core.reason === "not_found" || core.reason === "not_found_unconfirmed") {
        return {
          ok: false,
          reason: "not_found",
          error: "We could not find that league on Sleeper.",
          retryInSeconds: 0,
        };
      }
      return temporaryFailure();
    }
    // Sleeper answered for the league but not for its rosters, members, picks
    // or drafts. Nothing was overwritten, and the caller is about to read rows
    // this sync did not refresh, so it is a failed sync, said so.
    if (core.syncFailed) return temporaryFailure();

    // Awaited rather than backgrounded: the caller is about to read rosters,
    // transactions, and the schedule this half writes.
    const derived = await pulseLeagueDerived(admin, core.leagueRowId, { resynced: !core.cached });
    // Old scores on the page is not a sync that worked.
    if (derived.scoresFailed) return temporaryFailure();

    return { ok: true, cached: core.cached };
  } catch (err) {
    console.error(
      `[league-sync] sync failed for ${sleeperLeagueId}:`,
      (err as Error).message,
    );
    // Deliberately not the underlying message: it can carry connection strings
    // and upstream detail a public caller has no business seeing.
    return {
      ok: false,
      reason: "failed",
      error: "That sync did not finish. It usually works on a second try.",
      retryInSeconds: LEAGUE_SYNC_COOLDOWN_SECONDS,
    };
  } finally {
    // Frees the slot and starts the cooldown, on every path including a throw.
    // Names this claim, so a sync that outran its lease cannot free the slot a
    // newer one has taken over.
    const { error: releaseErr } = result.claimed_at
      ? await admin.rpc(
          "release_league_sync_claim" as never,
          { p_actor_key: actorKey, p_claimed_at: result.claimed_at } as never,
        )
      : await admin.rpc("release_league_sync" as never, { p_actor_key: actorKey } as never);
    if (releaseErr) {
      // The lease expiry covers this; the visitor waits it out rather than
      // being locked out for good.
      console.warn("[league-sync] release failed", releaseErr);
    }
  }
}
