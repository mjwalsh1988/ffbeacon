import { NextResponse, after } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import {
  ensureSleeperUserId,
  loadSavedSleeperHandle,
} from "@/lib/sleeper-handle/resolve";
import { ACCOUNT_UNREAD_RETRY } from "@/lib/sleeper-handle/types";
import { currentNflSeason, getSleeperLeaguesOrNull } from "@/lib/sleeper";
import { clearMemberLeagueList } from "@/lib/sleeper-leagues/cached-league-list";
import {
  BULK_SYNC_COOLDOWN_SECONDS,
  enqueueBulkLeagueSync,
  loadBulkSyncState,
} from "@/lib/league-bulk-sync";
import { BULK_SYNC_ACTOR_BUDGET } from "@/lib/league-endpoint-limits";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { wakeLeagueSyncWorker } from "@/lib/league-sync-wake";
import { suspendedJson } from "@/lib/account-tracking/reader-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The response goes out in a second or two; the head-start worker pass below is
// what needs the room.
export const maxDuration = 300;

/**
 * The Sync all endpoint behind /my-beacon/sleeper-leagues.
 *
 *   POST  queue this user's leagues, up to 100, once per 12 hours
 *   GET   how far the newest request got
 *
 * SIGNED IN ONLY, unlike every other league endpoint in this folder.
 * /refresh and /[id]/sync are public because each one can only cause the
 * work that opening a single league would cause. This one multiplies by however
 * many leagues the caller has, which is not a thing to hand to an anonymous
 * visitor. The public League Pulse tool keeps its one-at-a-time button and does
 * not link here.
 *
 * WHOSE LEAGUES GET QUEUED
 *   The ones Sleeper returns for the handle saved on this account, resolved here
 *   from the session. The request body is not read at all. A caller who could
 *   name the leagues to queue could spend someone else's twelve-hour slot, or
 *   point our sync at leagues chosen for how expensive they are.
 */

type LeagueToQueue = { sleeperLeagueId: string; leagueName: string | null };

export async function POST(req: Request) {
  // Same-origin defense used by every write endpoint here: a header a
  // cross-origin form post cannot set without a preflight we never grant.
  if (req.headers.get("x-requested-with") !== "ff-beacon") {
    return NextResponse.json({ error: "Invalid request" }, { status: 403 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to sync all of your leagues." },
      { status: 401 },
    );
  }
  const blocked = await suspendedJson();
  if (blocked) return blocked;

  // Resolved from the session, never from the body. See the header.
  let accountUnread = false;
  const saved = await loadSavedSleeperHandle(supabase, {
    onReadFailed: () => void (accountUnread = true),
  });
  if (accountUnread) {
    return NextResponse.json({ error: ACCOUNT_UNREAD_RETRY }, { status: 503 });
  }
  if (!saved) {
    return NextResponse.json(
      { error: "Save your Sleeper username first, then Sync all has something to sync." },
      { status: 400 },
    );
  }

  // Cheap pre-check before we spend two Sleeper calls resolving the league list.
  // The RPC below re-checks the same window under a lock and is the real gate;
  // this only stops a caller in cooldown from making us do the lookup anyway.
  // A failed read goes on to that gate.
  const state = await loadBulkSyncState(supabase, user.id);
  if (state && !state.canStart) {
    return NextResponse.json(
      {
        error: "Sync all runs once every 12 hours.",
        reason: "cooldown",
        nextAllowedAt: state.nextAllowedAt,
        state,
      },
      { status: 429 },
    );
  }

  // Before any Sleeper call: a press that queues nothing never spends the 12
  // hours, so this is what stops it being repeated without end.
  let limitUnread = false;
  const allowed = await claimRateLimitSlot({
    ...BULK_SYNC_ACTOR_BUDGET,
    onFailure: () => void (limitUnread = true),
  });
  if (!allowed) {
    return limitUnread
      ? NextResponse.json(
          { error: "We could not start that sync. Try again shortly." },
          { status: 503 },
        )
      : NextResponse.json(
          { error: "Too many tries in a row. Wait a minute, then press Sync all again." },
          { status: 429 },
        );
  }

  // The saved identity carries the Sleeper user id, so this is one Sleeper
  // call rather than two. `ensureSleeperUserId` fills it in for a row saved
  // before migration 0268 and writes it back; a handle Sleeper can no longer
  // resolve leaves it null, which is the 404 below.
  const handle = saved.sleeperUserId
    ? saved
    : await ensureSleeperUserId(supabase, saved);
  if (!handle.sleeperUserId) {
    return NextResponse.json(
      { error: `We could not load Sleeper user "${handle.username}".` },
      { status: 404 },
    );
  }

  const season = currentNflSeason();
  // Asked fresh, never from the 15 minute list: a press here is worth one per 12
  // hours, so it must cover a league joined a minute ago.
  const leagues = await getSleeperLeaguesOrNull(handle.sleeperUserId, season);
  if (leagues === null) {
    return NextResponse.json(
      { error: "Sleeper did not answer, so nothing was queued. Try again in a minute." },
      { status: 503 },
    );
  }
  // The page should list the leagues being queued. The clear may land just after
  // this response, so the first redraw can still show the older list; the next
  // refresh picks the new one up.
  try {
    clearMemberLeagueList(handle.sleeperUserId);
  } catch (err) {
    console.error("[bulk-sync] league list clear failed", err);
  }
  const toQueue: LeagueToQueue[] = leagues
    .filter((l) => l.league_id)
    .map((l) => ({ sleeperLeagueId: l.league_id, leagueName: l.name ?? null }));

  if (toQueue.length === 0) {
    return NextResponse.json(
      { error: `No active leagues found for ${season}.` },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const result = await enqueueBulkLeagueSync(admin, user.id, toQueue);

  if (!result.ok) {
    const status =
      result.reason === "cooldown" ? 429 : result.reason === "error" ? 500 : 409;
    return NextResponse.json(
      {
        error: result.message,
        reason: result.reason,
        retryInSeconds: result.retryInSeconds,
        nextAllowedAt: result.nextAllowedAt ?? null,
        // Left out when the read failed; the refusal stands on its own.
        state: (await loadBulkSyncState(supabase, user.id)) ?? undefined,
      },
      { status },
    );
  }

  // A head start, not the mechanism. The cron worker owns the queue and would
  // reach these rows on its own within the minute; waking it now means the
  // first few leagues are usually already done by the time the reader has
  // finished reading the notice. This no longer runs an inline pass itself:
  // exactly one worker pass may drain league_sync_jobs at a time (the lease
  // in league_sync_worker_lease), and a second inline drainer here would be
  // the moment the in-process Sleeper token bucket stops being the site's
  // real budget for queue traffic. wakeLeagueSyncWorker never throws.
  after(async () => {
    await wakeLeagueSyncWorker("bulk-sync-enqueue");
  });

  return NextResponse.json({
    ok: true,
    queued: result.queued,
    leftOut: result.leftOut,
    cooldownSeconds: BULK_SYNC_COOLDOWN_SECONDS,
    // Left out when the read failed: the jobs are queued either way.
    state: (await loadBulkSyncState(supabase, user.id)) ?? undefined,
  });
}

/**
 * Progress for the signed-in caller. Read through the caller's own client, so
 * the owner-select policy on both tables is what scopes it, not a filter we
 * remembered to write.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  const blocked = await suspendedJson();
  if (blocked) return blocked;
  const state = await loadBulkSyncState(supabase, user.id);
  // The page ignores a poll that is not ok and asks again.
  if (!state) {
    return NextResponse.json(
      { error: "We could not check your sync just now." },
      { status: 503 },
    );
  }
  return NextResponse.json({ ok: true, state });
}
