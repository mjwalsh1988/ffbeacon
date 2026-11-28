/**
 * Counting league page views per account.
 *
 * WHY
 *   The league page budget (lib/league-view-gate.ts) counts loads per account
 *   for five minutes and then forgets. To recognize an account that is walking
 *   leagues, the site needs the long view: how many league pages an account
 *   has opened, how many in its first day, across how many leagues, and how
 *   often a cap turned it away. Those running totals live on the account's row
 *   in account_signup_records (migration 0383).
 *
 * BUFFERED, NEVER ONE WRITE PER VIEW
 *   A write per league view is the pattern that took the database down on
 *   2026-11-27. Views are added up in this server instance's memory and
 *   written at most once every FLUSH_INTERVAL_MS, as ONE call that carries
 *   every account's totals (add_account_league_activity). The first view after
 *   a quiet spell is written at once. What is still in memory when an instance
 *   is recycled is lost, which costs a few views of an advisory counter and
 *   never a reader's data.
 *
 * BOUNDED
 *   At most MAX_BUFFERED_ACCOUNTS accounts are held between writes, and at
 *   most MAX_LEAGUES_PER_ACCOUNT league ids per account. Past either limit the
 *   extra is dropped, not grown.
 *
 * Never throws and never waits longer than FLUSH_TIMEOUT_MS. The caller runs
 * it after the response has gone out (after() in
 * components/league-view-refused.tsx), so a reader never waits on it. Plain
 * fetch with a deadline, for the reason the gate uses one.
 *
 * Same shape as recordLeagueViewRefusal in lib/league-view-alerts.ts.
 */

/** How often one server instance may write its buffered activity. */
export const FLUSH_INTERVAL_MS = 30_000;
/** Accounts held between writes. The database function reads at most 500. */
export const MAX_BUFFERED_ACCOUNTS = 500;
/** League ids held per account between writes. The stored list stops at 60. */
export const MAX_LEAGUES_PER_ACCOUNT = 60;
/** How long the write may take before it is given up on. */
const FLUSH_TIMEOUT_MS = 1_500;

const ACCOUNT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEAGUE_ID_PATTERN = /^\d{1,24}$/;

type BufferedActivity = { views: number; refusals: number; leagueIds: Set<string> };

const buffered = new Map<string, BufferedActivity>();
let lastFlushAt = 0;

/**
 * Count one league page load for a signed-in reader.
 *
 * `userId` must be the verified account id the page already holds
 * (lib/league-reader.ts). `refused` is true when a cap turned the load away.
 */
export async function recordAccountLeagueActivity(args: {
  userId: string;
  sleeperLeagueId: string;
  refused: boolean;
}): Promise<void> {
  try {
    const userId = String(args.userId ?? "").toLowerCase();
    if (!ACCOUNT_ID_PATTERN.test(userId)) return;
    let held = buffered.get(userId);
    if (!held) {
      // Full. This view goes uncounted, and the buffer does not grow.
      if (buffered.size >= MAX_BUFFERED_ACCOUNTS) return;
      held = { views: 0, refusals: 0, leagueIds: new Set() };
      buffered.set(userId, held);
    }
    held.views += 1;
    if (args.refused) held.refusals += 1;
    const leagueId = String(args.sleeperLeagueId ?? "");
    if (LEAGUE_ID_PATTERN.test(leagueId) && held.leagueIds.size < MAX_LEAGUES_PER_ACCOUNT) {
      held.leagueIds.add(leagueId);
    }

    const now = Date.now();
    // Inside the interval the views wait in memory, with one exception: an
    // account that has piled up a burst is written now. A burst is the
    // behavior this count exists to catch, and it is also the case most
    // likely to be lost if the instance is recycled before the next view.
    if (now - lastFlushAt < FLUSH_INTERVAL_MS && held.views < BURST_FLUSH_VIEWS) return;
    lastFlushAt = now;
    await flushAccountLeagueActivity();
  } catch (err) {
    console.warn(
      "[account-tracking] league view not counted:",
      err instanceof Error ? err.message : String(err),
    );
  }
}

/** Write everything buffered in one call. Never throws. Exported for tests. */
/** One account holding this many unwritten views is flushed without waiting. */
const BURST_FLUSH_VIEWS = 25;

export async function flushAccountLeagueActivity(): Promise<void> {
  try {
    const batch = [...buffered.entries()].map(([userId, held]) => ({
      user_id: userId,
      views: held.views,
      refusals: held.refusals,
      league_ids: [...held.leagueIds],
    }));
    buffered.clear();
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (!url || !secret || batch.length === 0) return;
    const response = await fetch(`${url}/rest/v1/rpc/add_account_league_activity`, {
      method: "POST",
      headers: {
        apikey: secret,
        authorization: `Bearer ${secret}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_batch: batch }),
      cache: "no-store",
      signal: AbortSignal.timeout(FLUSH_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.warn(`[account-tracking] league activity answered ${response.status}`);
    }
  } catch (err) {
    console.warn(
      "[account-tracking] league activity not counted:",
      err instanceof Error ? err.message : String(err),
    );
  }
}

/** Test seam: forget what is buffered and when the last write happened. */
export function resetAccountLeagueActivityBuffer(): void {
  buffered.clear();
  lastFlushAt = 0;
}
