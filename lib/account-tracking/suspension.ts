/**
 * Which accounts an admin has suspended from league pages.
 *
 * WHAT A SUSPENSION IS
 *   An admin sets suspended_at on an account's record at
 *   /admin/system/accounts. From then on that account, when signed in, gets
 *   the refusal page in place of every league page
 *   (components/league-view-refused.tsx). Nothing else changes: the account is
 *   not signed out and the rest of the site works as before.
 *
 * NO DATABASE READ PER LEAGUE VIEW
 *   The set of suspended account ids is held in this server instance's memory
 *   and read again at most once every REFRESH_INTERVAL_MS. A league view only
 *   looks an id up in that set.
 *   - The first signed-in league view on a fresh instance waits for the first
 *     read (one indexed query with a REFRESH_TIMEOUT_MS deadline), so a
 *     suspended account is not let through once per cold start.
 *   - After that a stale set is refreshed behind the response (the caller's
 *     `defer`, which is after() from next/server), and the view is answered
 *     from the set in hand.
 *   So a suspension, or lifting one, takes up to a minute to reach every
 *   instance.
 *
 * FAILS OPEN
 *   A refresh that fails keeps the last set that loaded, and an instance that
 *   has never managed to load one treats nobody as suspended. A suspension is
 *   a convenience for the admin. It must never be the reason a real member
 *   cannot open their league.
 *
 * Plain fetch with a deadline, for the reason lib/league-view-gate.ts gives.
 */

/** How often one server instance may read the suspended ids again. */
export const REFRESH_INTERVAL_MS = 60_000;
/** How long that read may take. */
const REFRESH_TIMEOUT_MS = 1_500;
const PAGE_SIZE = 1_000;
/** Pages read per refresh. Five thousand suspended accounts is beyond any real use. */
const MAX_PAGES = 5;

let suspended: ReadonlySet<string> = new Set();
let loadedOnce = false;
let lastAttemptAt = 0;
let inFlight: Promise<void> | null = null;

async function readSuspendedIds(): Promise<Set<string>> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new Error("account suspension list is not configured");
  const ids = new Set<string>();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query =
      "select=user_id&suspended_at=not.is.null&order=user_id.asc" +
      `&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
    const response = await fetch(`${url}/rest/v1/account_signup_records?${query}`, {
      method: "GET",
      headers: { apikey: secret, authorization: `Bearer ${secret}` },
      cache: "no-store",
      signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`suspension list answered ${response.status}`);
    const rows = (await response.json()) as Array<{ user_id?: unknown }>;
    if (!Array.isArray(rows)) throw new Error("suspension list was not a list");
    for (const row of rows) {
      if (typeof row?.user_id === "string") ids.add(row.user_id.toLowerCase());
    }
    if (rows.length < PAGE_SIZE) break;
  }
  return ids;
}

/**
 * Read the suspended ids again. Never throws: a failed read keeps the set in
 * hand. Calls that overlap share one read.
 */
export function refreshSuspendedAccounts(): Promise<void> {
  if (inFlight) return inFlight;
  lastAttemptAt = Date.now();
  inFlight = (async () => {
    try {
      suspended = await readSuspendedIds();
      loadedOnce = true;
    } catch (err) {
      console.warn(
        "[account-tracking] suspension list not refreshed:",
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * Whether this account is suspended from league pages, as far as this
 * instance knows. Never throws.
 *
 * `defer` runs a task after the response has gone out. The league page passes
 * after() from next/server.
 */
export async function isLeagueAccessSuspended(
  userId: string,
  defer: (task: () => Promise<void>) => void,
): Promise<boolean> {
  try {
    const due = Date.now() - lastAttemptAt >= REFRESH_INTERVAL_MS;
    if (!loadedOnce) {
      // Nothing loaded yet. Wait for the first read, unless one was tried in
      // the last minute and failed, in which case fail open and do not hammer.
      if (due || inFlight) await refreshSuspendedAccounts();
    } else if (due) {
      // Stamped HERE, not when the deferred read starts. The read runs after
      // the response, and until it did every other request on the instance
      // also saw the list as due and queued a read of its own.
      lastAttemptAt = Date.now();
      defer(() => refreshSuspendedAccounts());
    }
    return suspended.has(String(userId ?? "").toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Make this instance read the list again on its next league view. Called by
 * the admin action after a change, so the admin's own instance does not serve
 * the old answer for a minute. Other instances catch up on their own clock.
 */
export function expireSuspendedAccounts(): void {
  lastAttemptAt = 0;
}

/** Test seam: forget everything. */
export function resetSuspendedAccounts(): void {
  suspended = new Set();
  loadedOnce = false;
  lastAttemptAt = 0;
  inFlight = null;
}
