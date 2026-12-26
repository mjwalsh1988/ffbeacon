/**
 * Which accounts an admin has suspended.
 *
 * WHAT A SUSPENSION IS
 *   An admin sets suspended_at on an account's record at
 *   /admin/system/accounts. From then on that account, when signed in, is
 *   refused every league page, My Beacon and anything that uses the account
 *   (lib/account-tracking/reader-access.ts). Public reading pages and paid
 *   orders stay open, and the account is not signed out.
 *
 * NO DATABASE READ PER REQUEST
 *   The set of suspended account ids is held in this server instance's memory
 *   and read again at most once every REFRESH_INTERVAL_MS. A request looks an
 *   id up in that set.
 *   - The first signed-in check on a fresh instance waits for the first
 *     read (one indexed query with a REFRESH_TIMEOUT_MS deadline), so a
 *     suspended account is not let through once per cold start.
 *   - After that a set due for a read is refreshed behind the response (the
 *     caller's `defer`, which is after() from next/server), and the request is
 *     answered from the set in hand.
 *   - A set older than MAX_AGE_MS (an instance that sat idle) is read again
 *     BEFORE the request is answered.
 *   So a busy instance picks up a suspension, or lifting one, in about a
 *   minute, and no instance answers from a list older than five minutes unless
 *   the reads are failing.
 *
 * FAILS OPEN
 *   A refresh that fails keeps the last set that loaded, and an instance that
 *   has never managed to load one treats nobody as suspended. A suspension is
 *   a convenience for the admin. It must never be the reason a real member
 *   cannot use their account.
 *
 * Plain fetch with a deadline, for the reason lib/league-view-gate.ts gives.
 */

/** How often one server instance may read the suspended ids again. */
export const REFRESH_INTERVAL_MS = 60_000;
/** A set older than this is read again before it answers anyone. */
export const MAX_AGE_MS = 5 * 60_000;
/** How long that read may take. */
const REFRESH_TIMEOUT_MS = 1_500;
const PAGE_SIZE = 1_000;
/** Pages read per refresh. Five thousand suspended accounts is beyond any real use. */
const MAX_PAGES = 5;

let suspended: ReadonlySet<string> = new Set();
let loadedOnce = false;
let loadedAt = 0;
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
      loadedAt = Date.now();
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
 * Whether this account is suspended, as far as this instance knows. Never throws.
 *
 * `defer` runs a task after the response has gone out. The league page passes
 * after() from next/server.
 */
export async function isAccountSuspended(
  userId: string,
  defer: (task: () => Promise<void>) => void,
): Promise<boolean> {
  try {
    const due = Date.now() - lastAttemptAt >= REFRESH_INTERVAL_MS;
    if (!loadedOnce || Date.now() - loadedAt >= MAX_AGE_MS) {
      // Nothing loaded yet, or too old to answer from. Wait for the read,
      // unless one was tried in the last minute and failed, in which case use
      // what is in hand and do not hammer.
      if (due || inFlight) await refreshSuspendedAccounts();
    } else if (due) {
      // Stamped HERE, not when the deferred read starts. The read runs after
      // the response, and until it did every other request on the instance
      // also saw the list as due and queued a read of its own.
      lastAttemptAt = Date.now();
      try {
        defer(() => refreshSuspendedAccounts());
      } catch {
        // No place to run it (no request scope). The loaded set still answers.
      }
    }
    return suspended.has(String(userId ?? "").toLowerCase());
  } catch {
    return false;
  }
}

/**
 * The same question for a caller about to charge a card, which must not guess:
 * reads the list now and throws when it cannot.
 */
export async function readAccountSuspended(userId: string): Promise<boolean> {
  return (await readSuspendedIds()).has(String(userId ?? "").toLowerCase());
}

/**
 * Read the list again now, after anything already in flight, which may have
 * started before the change. Called by the admin action, so the admin's own
 * instance is right at once. Other instances catch up on their own clock.
 */
export async function reloadSuspendedAccounts(): Promise<void> {
  if (inFlight) await inFlight;
  await refreshSuspendedAccounts();
}

/** Test seam: forget everything. */
export function resetSuspendedAccounts(): void {
  suspended = new Set();
  loadedOnce = false;
  loadedAt = 0;
  lastAttemptAt = 0;
  inFlight = null;
}
