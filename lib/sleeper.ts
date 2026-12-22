import { acquireSleeperToken, pauseSleeperBudget, isSleeperJobContext } from "@/lib/sleeper-budget";

const BASE = "https://api.sleeper.app/v1";

/** The schedule and projections host. Same origin, no /v1 prefix. */
const SCHEDULE_BASE = "https://api.sleeper.com";

const headers = { "user-agent": "ffbeacon/1.0" };

const DEFAULT_TIMEOUT_MS = 20_000;

/**
 * Hard response-size cap for Sleeper fetches (FFB-SEC-020). Generous enough to exceed
 * the largest legitimate payload (the full NFL players dump is only a few MB) while
 * bounding a pathological or malformed response so it cannot exhaust server memory.
 * Callers may override per endpoint if they ever need a different ceiling.
 */
export const MAX_RESPONSE_BYTES = 32 * 1024 * 1024;

/** Statuses worth a second try: Sleeper is asking us to slow down, not refusing the request. */
const RETRYABLE = new Set([429, 503]);

/** Never wait longer than this on a single retry, however large Retry-After claims to be. */
const MAX_RETRY_AFTER_MS = 30_000;

/** How long to wait before the retry, from the response's Retry-After header (seconds or an
 * HTTP date), or a small jittered default when the header is missing. */
function retryAfterMs(response: Response): number {
  const header = response.headers.get("retry-after");
  if (!header) return 2_000 + Math.floor(Math.random() * 1_000);
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, seconds * 1000));
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.min(MAX_RETRY_AFTER_MS, Math.max(0, at - Date.now())) : 2_000;
}

/**
 * Every Sleeper request goes through here, and every call first acquires a
 * token from the process-wide budget (lib/sleeper-budget.ts), so a burst of
 * requests spreads itself out instead of hammering Sleeper. Outside a queue
 * job that acquire is deadline-bound (lib/sleeper-budget.ts), so a starved or
 * paused budget returns null here rather than blocking an interactive render.
 *
 * Retrying on a 429/503 only happens INSIDE a queue job. There, one retry
 * after the server's own Retry-After is worth the wait, and a second refusal
 * is not a fact about this one URL, it is a fact about our current rate, so it
 * pauses the WHOLE budget (every caller in the process) rather than just
 * returning null to this caller. Outside a job, on an interactive request
 * path, a single refusal is answered immediately: waiting out Retry-After
 * there could block a page render for up to 30 seconds, and one 429 is one
 * data point, not enough to conclude the whole process needs to slow down.
 */
async function safeFetch<T>(
  url: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxBytes = MAX_RESPONSE_BYTES,
): Promise<T | null> {
  const outcome = await fetchOutcome<T>(url, timeoutMs, maxBytes);
  return outcome.answered ? outcome.body : null;
}

/**
 * What one Sleeper request came back with, with the two kinds of null kept
 * apart. `answered: false` is a request that did not come back usefully
 * (timeout, 429, 5xx, any other non-2xx, an oversized or unparseable body, no
 * budget token). `answered: true` with `body: null` is Sleeper replying with
 * the literal JSON `null`, either as a 200 or as the 404 it sends for a league
 * id that does not exist.
 *
 * safeFetch flattens both into null, which is right for nearly every caller.
 * lookupSleeperLeague is the one that must not, because "Sleeper says this
 * league is gone" is the only evidence allowed to delete a league's data.
 */
type FetchOutcome<T> = { answered: true; body: T | null } | { answered: false };

type FetchInit = { method: "POST"; body: string; contentType: string };

async function fetchOutcome<T>(
  url: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxBytes = MAX_RESPONSE_BYTES,
  init?: FetchInit,
): Promise<FetchOutcome<T>> {
  const failed: FetchOutcome<T> = { answered: false };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      await acquireSleeperToken();
      const response = await fetch(
        url,
        init
          ? {
              method: init.method,
              headers: { ...headers, "content-type": init.contentType },
              cache: "no-store",
              signal: controller.signal,
              body: init.body,
            }
          : {
              headers,
              cache: "no-store",
              signal: controller.signal,
            },
      );
      if (RETRYABLE.has(response.status)) {
        const insideJob = isSleeperJobContext();
        if (attempt === 0 && insideJob) {
          const wait = retryAfterMs(response);
          await new Promise((r) => setTimeout(r, wait));
          continue;
        }
        if (insideJob) {
          // Second refusal inside a job: a fact about our rate, not this URL.
          const wait = retryAfterMs(response);
          pauseSleeperBudget(Math.max(wait, 10_000));
        }
        return failed;
      }
      // Sleeper reports an unknown league as HTTP 404 with the literal JSON
      // body `null` (measured 2026-09-29 against a deleted league). That is an
      // answer, not a failure. Any other 404 body (an HTML error page from an
      // edge, an empty body) stays a failure, because it is not Sleeper
      // speaking about the id.
      if (response.status === 404) {
        const text = await readCapped(response, 1024).catch(() => null);
        return text !== null && text.trim() === "null" ? { answered: true, body: null } : failed;
      }
      if (!response.ok) return failed;

      // Fast reject when the server declares an over-limit body up front.
      const declared = Number(response.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > maxBytes) return failed;

      // Enforce the cap while reading, since Content-Length may be absent or wrong
      // (chunked / gzipped responses). Abort past the cap rather than buffer unbounded.
      const text = await readCapped(response, maxBytes);
      if (text === null) return failed;
      return { answered: true, body: JSON.parse(text) as T | null };
    } catch {
      return failed;
    } finally {
      clearTimeout(timer);
    }
  }
  return failed;
}

/** Read a response body enforcing a hard byte cap. Returns null if the cap is exceeded.
 * Exported for the FFB-SEC-020 size-guard tests. */
export async function readCapped(response: Response, maxBytes: number): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    return Buffer.byteLength(text, "utf8") > maxBytes ? null : text;
  }
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export type SleeperUser = {
  user_id: string;
  username: string;
  display_name: string;
  avatar: string | null;
  metadata?: Record<string, unknown> | null;
};

export type SleeperLeague = {
  league_id: string;
  name: string;
  season: string;
  sport: string;
  status: string;
  total_rosters: number;
  previous_league_id?: string | null;
  scoring_settings?: Record<string, number>;
  roster_positions?: string[];
  settings?: Record<string, number>;
  // The Sleeper league object carries the draft id and avatar at the top level.
  // On The Clock reads draft_id from here to avoid a per-league drafts fetch.
  draft_id?: string | null;
  avatar?: string | null;
};

export type SleeperRoster = {
  roster_id: number;
  owner_id: string | null;
  co_owners?: string[] | null;
  players: string[] | null;
  starters: string[] | null;
  reserve?: string[] | null;
  taxi?: string[] | null;
  settings?: Record<string, number>;
  metadata?: Record<string, unknown> | null;
};

export type SleeperLeagueUser = SleeperUser & {
  is_owner?: boolean;
  is_bot?: boolean;
};

export type SleeperTransaction = {
  transaction_id: string;
  type: string;
  status: string;
  status_updated?: number | null;
  created?: number | null;
  week?: number | null;
  leg?: number | null;
  roster_ids?: number[];
  adds: Record<string, number> | null;
  drops: Record<string, number> | null;
  draft_picks?: unknown;
  waiver_budget?: unknown;
  metadata?: Record<string, unknown> | null;
};

export type SleeperTradedPick = {
  season: string;
  round: number;
  roster_id: number;
  previous_owner_id: number;
  owner_id: number;
};

export type SleeperDraft = {
  draft_id: string;
  league_id: string | null;
  season: string;
  status: string;
  type: string;
  settings?: Record<string, number>;
  metadata?: Record<string, unknown> | null;
  slot_to_roster_id?: Record<string, number>;
  /** Sleeper user id to draft slot. Set once the order is, like slot_to_roster_id. */
  draft_order?: Record<string, number> | null;
  start_time?: number | null;
  last_picked?: number | null;
};

/**
 * `timeoutMs` exists for one caller: `lib/sleeper-handle/resolve.ts`, which
 * resolves a handle DURING A PAGE RENDER to backfill a pre-0268 row. The
 * default 20 seconds is right for a queue job and far too long to hold a
 * render, so that path passes a short one and degrades to null instead.
 */
export async function getSleeperUser(
  username: string,
  timeoutMs?: number,
): Promise<SleeperUser | null> {
  return safeFetch<SleeperUser>(
    `${BASE}/user/${encodeURIComponent(username)}`,
    timeoutMs,
  );
}

/**
 * The three answers a user lookup can have, kept apart, on the same terms as
 * lookupSleeperLeague below. `not_found` is Sleeper answering with the literal
 * JSON `null` (as a 200 or a 404). `failed` is everything that says nothing
 * about the username: no budget token, timeout, network error, 429, 5xx, any
 * other non-2xx, or a body that is neither a user nor null.
 */
export type SleeperUserLookup =
  | { status: "found"; user: SleeperUser }
  | { status: "not_found" }
  | { status: "failed" };

export async function lookupSleeperUser(
  username: string,
  timeoutMs?: number,
): Promise<SleeperUserLookup> {
  const outcome = await fetchOutcome<SleeperUser>(
    `${BASE}/user/${encodeURIComponent(username)}`,
    timeoutMs,
  );
  if (!outcome.answered) return { status: "failed" };
  if (outcome.body === null) return { status: "not_found" };
  return typeof outcome.body.user_id === "string" && outcome.body.user_id
    ? { status: "found", user: outcome.body }
    : { status: "failed" };
}

export async function getSleeperLeagues(
  userId: string,
  season: string,
): Promise<SleeperLeague[]> {
  // Encoded to match getSleeperLeaguesOrNull below. The id used to arrive only
  // from a Sleeper response; since the saved handle started carrying a cached
  // one, it can also arrive from a jsonb column the account owner can write, so
  // an unencoded segment would let a stored string steer the request onto a
  // different path (and safeFetch follows redirects).
  return (
    (await safeFetch<SleeperLeague[]>(
      `${BASE}/user/${encodeURIComponent(userId)}/leagues/nfl/${season}`,
    )) ?? []
  );
}

/** Null when the REQUEST failed; [] when Sleeper answered with no leagues. */
export async function getSleeperLeaguesOrNull(
  userId: string,
  season: string,
): Promise<SleeperLeague[] | null> {
  return safeFetch<SleeperLeague[]>(`${BASE}/user/${encodeURIComponent(userId)}/leagues/nfl/${season}`);
}

export async function getSleeperLeague(leagueId: string): Promise<SleeperLeague | null> {
  return safeFetch<SleeperLeague>(`${BASE}/league/${leagueId}`);
}

/**
 * The three answers a league lookup can have, kept apart.
 *
 * - `found`: Sleeper returned the league.
 * - `not_found`: Sleeper ANSWERED with the literal body `null` (a 404 today, a
 *   200 in the past), which is how it reports a league id that does not
 *   exist. This is the only answer that is evidence a league was deleted.
 * - `failed`: the request did not come back (timeout, 429, 5xx, no budget
 *   token), or came back with something that is neither a league nor null.
 *   Says nothing about the league at all.
 */
export type SleeperLeagueLookup =
  | { status: "found"; league: SleeperLeague }
  | { status: "not_found" }
  | { status: "failed" };

export async function lookupSleeperLeague(
  leagueId: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<SleeperLeagueLookup> {
  const outcome = await fetchOutcome<SleeperLeague>(
    `${BASE}/league/${encodeURIComponent(leagueId)}`,
    timeoutMs,
  );
  if (!outcome.answered) return { status: "failed" };
  if (outcome.body === null) return { status: "not_found" };
  const body = outcome.body as unknown;
  if (
    body &&
    typeof body === "object" &&
    typeof (body as { league_id?: unknown }).league_id === "string"
  ) {
    return { status: "found", league: body as SleeperLeague };
  }
  return { status: "failed" };
}

export async function getSleeperRosters(leagueId: string): Promise<SleeperRoster[]> {
  return (await getSleeperRostersOrNull(leagueId)) ?? [];
}

/**
 * Null when the REQUEST failed; [] when Sleeper answered with no rosters.
 * A body that is not an array (Sleeper answers `null` for a league it does not
 * know) is treated as a failure too: it is not a list of rosters, empty or not.
 */
export async function getSleeperRostersOrNull(leagueId: string): Promise<SleeperRoster[] | null> {
  return arrayOrNull(
    await safeFetch<SleeperRoster[]>(`${BASE}/league/${encodeURIComponent(leagueId)}/rosters`),
  );
}

export async function getSleeperLeagueUsers(leagueId: string): Promise<SleeperLeagueUser[]> {
  return (await getSleeperLeagueUsersOrNull(leagueId)) ?? [];
}

/** Null when the REQUEST failed; [] when Sleeper answered with no members. */
export async function getSleeperLeagueUsersOrNull(
  leagueId: string,
): Promise<SleeperLeagueUser[] | null> {
  return arrayOrNull(
    await safeFetch<SleeperLeagueUser[]>(`${BASE}/league/${encodeURIComponent(leagueId)}/users`),
  );
}

function arrayOrNull<T>(value: T[] | null): T[] | null {
  return Array.isArray(value) ? value : null;
}

export async function getSleeperWeekTransactions(
  leagueId: string,
  week: number,
): Promise<SleeperTransaction[]> {
  return (
    (await safeFetch<SleeperTransaction[]>(`${BASE}/league/${leagueId}/transactions/${week}`)) ?? []
  );
}

/** Null when the REQUEST failed; [] when Sleeper answered with no transactions. */
export async function getSleeperWeekTransactionsOrNull(
  leagueId: string,
  week: number,
): Promise<SleeperTransaction[] | null> {
  return safeFetch<SleeperTransaction[]>(
    `${BASE}/league/${encodeURIComponent(leagueId)}/transactions/${Math.trunc(week)}`,
  );
}

/**
 * How many Sleeper requests we allow in flight at once when walking a range of
 * weeks. Sleeper's published ceiling is 1000 calls per minute, so this is not
 * about their limit: it is about not opening 26 sockets from one page render.
 */
export const SLEEPER_BATCH_SIZE = 6;

/**
 * Run `task` over `items` with at most `limit` running concurrently, returning
 * results in input order. Used to turn the week-by-week walks below from a
 * queue of sequential round trips into a handful of batches.
 */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (;;) {
      const i = next;
      next += 1;
      if (i >= items.length) return;
      results[i] = await task(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Every transaction in a league from `fromWeek` forward.
 *
 * Sleeper exposes transactions one week at a time with no "give me everything"
 * endpoint, and no way to ask how many weeks exist, so we walk until we see
 * `emptyStop` consecutive empty weeks. The walk runs in batches rather than one
 * request at a time; the stop condition is still evaluated in week order, so a
 * batch may fetch a few weeks past the stopping point. That costs a couple of
 * cheap requests and saves the wall-clock of ~20 sequential ones.
 *
 * `fromWeek` exists because past weeks are settled history. A caller that has
 * already stored weeks 0 through 9 only needs to ask about 9 onward.
 *
 * `emptyStop` is only a guess at where an unbounded walk ends. When the caller
 * KNOWS the last week (the league's last scored week, or week 18 for a settled
 * season) it passes `Infinity` and every week up to `maxWeek` is read. Three
 * quiet weeks are normal in a real league (a bye stretch, a waiver freeze, the
 * weeks before a trade deadline), and stopping on them dropped every move after
 * the gap. Worse, the resume point (stored max week minus one) sat right before
 * the same gap, so every later sync stopped at the same place forever.
 *
 * A week whose request fails (as opposed to answering with no transactions)
 * throws rather than being silently treated as empty: a throttled or timed-out
 * week could otherwise stop the emptyStop counter and cut the walk short, or
 * simply drop that week's real transactions on the floor. Callers that must
 * render regardless (the deep view) already wrap this in a try/catch; callers
 * that must retry (the footprint worker) rely on the throw propagating.
 */
export async function getAllSleeperTransactions(
  leagueId: string,
  maxWeek = 25,
  emptyStop = 3,
  fromWeek = 0,
): Promise<SleeperTransaction[]> {
  const all: SleeperTransaction[] = [];
  const start = Math.max(0, Math.trunc(fromWeek));
  let emptyStreak = 0;

  for (let batchStart = start; batchStart <= maxWeek; batchStart += SLEEPER_BATCH_SIZE) {
    const weeks: number[] = [];
    for (let w = batchStart; w <= Math.min(maxWeek, batchStart + SLEEPER_BATCH_SIZE - 1); w += 1) {
      weeks.push(w);
    }
    const batches = await mapLimit(weeks, SLEEPER_BATCH_SIZE, (week) =>
      getSleeperWeekTransactionsOrNull(leagueId, week),
    );

    for (let i = 0; i < weeks.length; i += 1) {
      if (batches[i] === null) {
        throw new Error(`Sleeper did not answer for week ${weeks[i]} of league ${leagueId}`);
      }
    }

    let stop = false;
    for (let i = 0; i < weeks.length; i += 1) {
      const batch = batches[i] as SleeperTransaction[];
      if (batch.length === 0) {
        emptyStreak += 1;
        if (emptyStreak >= emptyStop && weeks[i] > 0) {
          stop = true;
          break;
        }
        continue;
      }
      emptyStreak = 0;
      all.push(...batch);
    }
    if (stop) break;
  }
  return all;
}

export async function getSleeperTradedPicks(leagueId: string): Promise<SleeperTradedPick[]> {
  return (await getSleeperTradedPicksOrNull(leagueId)) ?? [];
}

/**
 * Null when the REQUEST failed; [] when Sleeper answered and no pick has been
 * traded. The difference decides whether every roster's pick list may be
 * rebuilt: rebuilding from a failed call hands every traded pick back to its
 * original owner.
 */
export async function getSleeperTradedPicksOrNull(
  leagueId: string,
): Promise<SleeperTradedPick[] | null> {
  return arrayOrNull(
    await safeFetch<SleeperTradedPick[]>(
      `${BASE}/league/${encodeURIComponent(leagueId)}/traded_picks`,
    ),
  );
}

/**
 * One roster's entry in a week's head-to-head slate. `matchup_id` pairs the two
 * rosters facing each other; both sides carry the same value. `points` is 0 for
 * any week that has not been played.
 *
 * `starters` is the lineup Sleeper has set for that week. For future weeks this
 * is the manager's current lineup, which is what makes lineup efficiency
 * measurable before kickoff.
 */
export type SleeperMatchup = {
  roster_id: number;
  matchup_id: number | null;
  points: number | null;
  custom_points?: number | null;
  starters: string[] | null;
  starters_points?: number[] | null;
  players: string[] | null;
  players_points?: Record<string, number> | null;
};

/**
 * The head-to-head slate for one week. Sleeper generates the full season
 * schedule when a league is created, so weeks far in the future already return
 * populated `matchup_id` pairings during the preseason.
 *
 * Returns `null` when the request itself failed (timeout, 429, 5xx) and `[]`
 * when Sleeper answered and the league genuinely has no games that week. The
 * distinction is load-bearing: Power Pulse reads "no games all season" as "this
 * league has no schedule", and collapsing a throttled request into an empty
 * week made a transient failure look like a permanent fact about the league.
 */
export async function getSleeperMatchups(
  leagueId: string,
  week: number,
): Promise<SleeperMatchup[] | null> {
  // The league id can originate in a route param, so it is encoded rather than
  // interpolated raw: a crafted id containing path separators would otherwise
  // reach a different Sleeper endpoint than the one intended. The week is
  // always ours, but coercing it keeps the path free of anything unexpected.
  const id = encodeURIComponent(leagueId);
  const w = Number.isFinite(week) ? Math.trunc(week) : 0;
  return safeFetch<SleeperMatchup[]>(`${BASE}/league/${id}/matchups/${w}`);
}

export async function getSleeperLeagueDrafts(leagueId: string): Promise<SleeperDraft[]> {
  return (await getSleeperLeagueDraftsOrNull(leagueId)) ?? [];
}

/** Null when the REQUEST failed; [] when Sleeper answered and the league has no drafts. */
export async function getSleeperLeagueDraftsOrNull(
  leagueId: string,
): Promise<SleeperDraft[] | null> {
  return arrayOrNull(
    await safeFetch<SleeperDraft[]>(`${BASE}/league/${encodeURIComponent(leagueId)}/drafts`),
  );
}

export async function getSleeperDraft(draftId: string): Promise<SleeperDraft | null> {
  return safeFetch<SleeperDraft>(`${BASE}/draft/${draftId}`);
}

/**
 * One drafted pick from `GET /draft/{id}/picks`.
 *
 * `player_id` is the Sleeper player id (numeric string for skill players, a team
 * code like "BUF" for defenses). `metadata` is loosely typed by Sleeper and may
 * carry first_name / last_name / position / team / amount (auction). `is_keeper`
 * arrives as boolean or null. Normalize defensively at the call site.
 */
export type SleeperDraftPick = {
  draft_id: string;
  pick_no: number;
  round: number;
  draft_slot: number;
  roster_id: number | null;
  picked_by: string | null;
  player_id: string | null;
  is_keeper?: boolean | null;
  metadata?: Record<string, unknown> | null;
};

/**
 * Every pick in a draft, or NULL when the request failed.
 *
 * The distinction matters, and collapsing it is a bug we have shipped before:
 * `[]` means Sleeper answered and the draft has no picks, while `null` means we
 * do not know. A caller that treats a throttled or 5xx response as "no picks"
 * will conclude the draft is empty and act on it. See the same rule for
 * getSleeperMatchups, and CLAUDE.md's Power Pulse note about a failed request
 * not being evidence.
 */
export async function getSleeperDraftPicksOrNull(
  draftId: string,
): Promise<SleeperDraftPick[] | null> {
  // Encoded like getSleeperMatchups does with its league id. Every caller today
  // passes a value that originated from Sleeper itself, so this is not
  // exploitable, but the id now also reaches here from the League Pulse capture
  // path rather than only from a route that had already validated it.
  const id = encodeURIComponent(draftId);
  return await safeFetch<SleeperDraftPick[]>(`${BASE}/draft/${id}/picks`);
}

/** Picks, with a failure flattened to empty. Only safe where empty is harmless. */
export async function getSleeperDraftPicks(draftId: string): Promise<SleeperDraftPick[]> {
  return (await getSleeperDraftPicksOrNull(draftId)) ?? [];
}

/**
 * One match in a Sleeper playoff bracket tree, from `GET /league/{id}/winners_bracket`
 * or `.../losers_bracket`.
 *
 * `t1` and `t2` are roster ids and are null when the match is fed by the winner
 * or loser of an earlier match rather than seeded directly (see `t1_from`
 * `t2_from`). `w` and `l` are the winning and losing roster ids, both null
 * until the match has been played. `p` is the placement this match decides:
 * `p: 1` is the title game, and higher numbers decide lower finishes. A match
 * with no `p` decides nothing on its own, it only feeds a later match.
 */
export type SleeperBracketMatch = {
  m: number;
  r: number;
  t1: number | null;
  t2: number | null;
  w: number | null;
  l: number | null;
  p?: number;
  t1_from?: { w?: number; l?: number } | null;
  t2_from?: { w?: number; l?: number } | null;
};

/**
 * The winners bracket for one league's completed (or in-progress) playoffs.
 *
 * Returns null when the request itself failed (timeout, 429, 5xx) and [] when
 * Sleeper answered and the league genuinely has no bracket (season not over
 * yet, or the league runs no playoffs). Collapsing those two is the same bug
 * already fixed once for getSleeperMatchups and getSleeperDraftPicksOrNull: a
 * throttled response read as "no bracket" becomes a false claim that a league
 * never crowned a champion, when the truth is only that we could not ask.
 */
export async function getSleeperWinnersBracket(
  leagueId: string,
): Promise<SleeperBracketMatch[] | null> {
  const id = encodeURIComponent(leagueId);
  return safeFetch<SleeperBracketMatch[]>(`${BASE}/league/${id}/winners_bracket`);
}

/** The losers (consolation) bracket. Same null-vs-empty contract as getSleeperWinnersBracket. */
export async function getSleeperLosersBracket(
  leagueId: string,
): Promise<SleeperBracketMatch[] | null> {
  const id = encodeURIComponent(leagueId);
  return safeFetch<SleeperBracketMatch[]>(`${BASE}/league/${id}/losers_bracket`);
}

/**
 * Champion and runner-up roster ids from a winners bracket, or nulls.
 *
 * Finds the one match carrying `p: 1`, the title game, and reads its winner
 * and loser. Returns nulls when the bracket is null, when no match carries
 * `p: 1`, or when that match has not been played yet (`w` is still null).
 * Never infers the champion from the highest round: a bracket can carry a
 * bye or a bye-adjacent structure where the last round played is not the
 * title game, so "last round" and "p: 1" are not the same match.
 */
export function bracketChampion(bracket: SleeperBracketMatch[] | null): {
  championRosterId: number | null;
  runnerUpRosterId: number | null;
} {
  const none = { championRosterId: null, runnerUpRosterId: null };
  if (!Array.isArray(bracket)) return none;
  const title = bracket.find((match) => match && match.p === 1);
  if (!title || title.w === null || title.w === undefined) return none;
  return {
    championRosterId: title.w,
    runnerUpRosterId: title.l ?? null,
  };
}

/**
 * Sleeper's undocumented GraphQL host. Isolated behind
 * getSleeperDraftAutopickers so nothing else in the codebase touches it
 * directly, matching how getSleeperDraftPicksOrNull is the one place that
 * knows the REST draft-picks path. It only answers usefully while a draft is
 * RUNNING: a completed draft returns an empty list, so a call here is a live
 * capture or it is nothing.
 */
const SLEEPER_GRAPHQL_HOST = "https://sleeper.com/graphql";

/** A Sleeper draft id is always numeric. Guards the GraphQL string interpolation below. */
const DRAFT_ID_PATTERN = /^[0-9]{1,32}$/;

/**
 * User ids currently set to autopick in a live draft, from Sleeper's
 * `draft_autopickers(sport, draft_id)` GraphQL query.
 *
 * Returns null on any failure: a non-200, a body carrying a GraphQL `errors`
 * array, a shape that is not an array of strings, a timeout, or the draft id
 * failing DRAFT_ID_PATTERN. The id check runs before any request is made,
 * since the id is interpolated into a GraphQL string literal rather than a
 * URL path segment, so this is the injection guard for that interpolation,
 * not just input hygiene.
 */
export async function getSleeperDraftAutopickers(draftId: string): Promise<string[] | null> {
  if (!DRAFT_ID_PATTERN.test(draftId)) return null;

  // Through the same budgeted fetch as every REST call, so this request takes
  // a token from lib/sleeper-budget.ts and honors a paused budget. It used to
  // call fetch directly and was the one Sleeper request the budget never saw.
  const outcome = await fetchOutcome<{
    data?: { draft_autopickers?: unknown } | null;
    errors?: unknown[];
  }>(SLEEPER_GRAPHQL_HOST, DEFAULT_TIMEOUT_MS, MAX_RESPONSE_BYTES, {
    method: "POST",
    contentType: "application/json",
    body: JSON.stringify({
      query: `{ draft_autopickers(sport: "nfl", draft_id: "${draftId}") }`,
    }),
  });
  if (!outcome.answered || !outcome.body || typeof outcome.body !== "object") return null;

  const parsed = outcome.body;
  if (Array.isArray(parsed.errors) && parsed.errors.length > 0) return null;

  const ids = parsed.data?.draft_autopickers;
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) return null;
  return ids;
}

export type SleeperNflState = {
  week: number;
  leg: number;
  season: string;
  season_type: string; // "pre" | "regular" | "post" | "off"
  league_season: string;
  previous_season: string;
  display_week: number;
  season_has_scores?: boolean;
  season_start_date?: string | null;
};

/**
 * Current NFL state: which season, phase, and week Sleeper considers live.
 * `season_type` is "off" between the Super Bowl and the next preseason, which
 * is the signal the stats sync uses to skip work entirely. Null on failure.
 *
 * Memoised in-process for NFL_STATE_TTL_MS. This answer changes at most once a
 * week, and every league page load asks for it (Power Pulse checks it before
 * deciding it has nothing to recompute), so an uncached call put a Sleeper
 * round trip on the critical path of a page that otherwise reads only our own
 * database. A failure is not cached, so a blip is retried on the next call.
 */
const NFL_STATE_TTL_MS = 60 * 1000;
let nflStateCache: { at: number; value: SleeperNflState } | null = null;
let nflStateInFlight: Promise<SleeperNflState | null> | null = null;

export async function getNflState(): Promise<SleeperNflState | null> {
  if (nflStateCache && Date.now() - nflStateCache.at < NFL_STATE_TTL_MS) {
    return nflStateCache.value;
  }
  // Concurrent callers (a page rendering several league surfaces at once) share
  // one request rather than starting a stampede of identical ones.
  if (!nflStateInFlight) {
    nflStateInFlight = safeFetch<SleeperNflState>(`${BASE}/state/nfl`)
      .then((value) => {
        if (value) nflStateCache = { at: Date.now(), value };
        return value;
      })
      .finally(() => {
        nflStateInFlight = null;
      });
  }
  return nflStateInFlight;
}

/**
 * One scheduled NFL game, from Sleeper's published season schedule.
 *
 * This is the ONLY place we can learn home and away. The weekly projections and
 * the weekly stats both carry `opponent` as a bare team code with no venue
 * marker, and `game_id` is an opaque numeric id shared by both sides of the
 * game, so neither can answer "is this a road game". A schedule row names the
 * two teams by role and carries the same `game_id`, which is what joins them.
 */
export type SleeperScheduleGame = {
  game_id: string;
  week: number;
  date: string | null;
  status: string | null;
  home: string | null;
  away: string | null;
};

/**
 * Home and away for one season, keyed `${week}|${TEAM}` to true when that team
 * is at home.
 *
 * WHY A DERIVED MAP RATHER THAN THE ROWS. Every caller asks the same question
 * one player at a time ("is BUF home in week 4"), and a list scan per player per
 * week is the shape that turns a lineup render into a few hundred array walks.
 *
 * Memoised for an hour. A season's schedule is fixed once published, and the
 * only thing that moves is a flexed kickoff time, which this does not read.
 * Failures are not cached, so a blip retries on the next call, and a null tells
 * the caller to say nothing about venue rather than guess.
 */
const NFL_SCHEDULE_TTL_MS = 60 * 60 * 1000;
const nflScheduleCache = new Map<number, { at: number; value: Map<string, boolean> }>();
const nflScheduleInFlight = new Map<number, Promise<Map<string, boolean> | null>>();

export async function getNflHomeAwayMap(
  season: number,
  seasonType: SleeperSeasonType = "regular",
): Promise<Map<string, boolean> | null> {
  const cached = nflScheduleCache.get(season);
  if (cached && Date.now() - cached.at < NFL_SCHEDULE_TTL_MS) return cached.value;

  const existing = nflScheduleInFlight.get(season);
  if (existing) return existing;

  const request = safeFetch<SleeperScheduleGame[]>(
    `${SCHEDULE_BASE}/schedule/nfl/${encodeURIComponent(seasonType)}/${season}`,
    20_000,
  )
    .then((games) => {
      if (!Array.isArray(games) || games.length === 0) return null;
      const map = new Map<string, boolean>();
      for (const game of games) {
        const week = Number(game?.week);
        if (!Number.isFinite(week)) continue;
        if (typeof game?.home === "string" && game.home) {
          map.set(`${week}|${game.home.toUpperCase()}`, true);
        }
        if (typeof game?.away === "string" && game.away) {
          map.set(`${week}|${game.away.toUpperCase()}`, false);
        }
      }
      if (map.size === 0) return null;
      nflScheduleCache.set(season, { at: Date.now(), value: map });
      return map;
    })
    .finally(() => {
      nflScheduleInFlight.delete(season);
    });

  nflScheduleInFlight.set(season, request);
  return request;
}

export type SleeperSeasonType = "regular" | "post" | "pre";

export type SleeperStatEntry = {
  sleeperId: string;
  /**
   * The FULL per-player object from api.sleeper.com. The stat map is nested
   * under `.stats`; game context lives at the top level (`opponent`, `team`,
   * `game_id`, `date`, `player`). Preserved verbatim into player_stats.metadata.
   */
  payload: Record<string, unknown>;
};

/**
 * Weekly player stats for one (seasonType, season, week).
 *
 * We read from api.sleeper.com (NOT api.sleeper.app/v1). Both hosts expose the
 * same underlying Sleeper stat data, but the .com host returns the richer per-
 * player object that carries game context: `opponent`, `team`, `game_id`, and
 * `date`, with the stat map nested under `.stats`. The legacy .app/v1 endpoint
 * returned only the flat stat map with no opponent, which is why weekly game
 * logs had no opponent column. The `.stats` sub-object is byte-for-byte
 * identical to the old .app payload, so column mapping is unchanged; we simply
 * also capture the opponent and game id (see lib/sleeper-stats-map.ts).
 *
 * The .com host requires a User-Agent header (403s without one); safeFetch
 * already sends one. Response is an ARRAY of per-player rows.
 *
 * Returns [] on any failure. Kept for the one-time history backfill script;
 * the nightly sync uses getWeeklyStatsOrNull, because a week whose request
 * failed is not a week with no stats and must not be reported as one.
 */
export async function getWeeklyStats(
  seasonType: SleeperSeasonType,
  season: number,
  week: number,
): Promise<SleeperStatEntry[]> {
  return (await getWeeklyStatsOrNull(seasonType, season, week)) ?? [];
}

/** Null when the REQUEST failed; [] when Sleeper answered with no stat rows. */
export async function getWeeklyStatsOrNull(
  seasonType: SleeperSeasonType,
  season: number,
  week: number,
): Promise<SleeperStatEntry[] | null> {
  const raw = await safeFetch<Array<Record<string, unknown>>>(
    `https://api.sleeper.com/stats/nfl/${season}/${week}?season_type=${seasonType}`,
  );
  if (!Array.isArray(raw)) return null;
  const out: SleeperStatEntry[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const sleeperId = (row as { player_id?: unknown }).player_id;
    if (typeof sleeperId !== "string" || sleeperId.length === 0) continue;
    out.push({ sleeperId, payload: row });
  }
  return out;
}

/**
 * One row from Sleeper's season projections endpoint. `stats` is a flat map
 * carrying both projection points (pts_ppr / pts_half_ppr / pts_std plus
 * component stats) and ADP keys (adp_ppr, adp_half_ppr, adp_std, adp_2qb,
 * adp_dynasty_ppr, adp_dynasty_half_ppr, adp_dynasty_std, adp_dynasty_2qb,
 * adp_idp, adp_idp_1qb, adp_rookie, adp_dynasty). Sleeper uses 999 as the
 * "no ADP data" sentinel; callers must strip it. `player` is a reduced player
 * object (name / position / team) that may lag the canonical players sync.
 */
export type SleeperSeasonProjection = {
  player_id: string;
  season: string;
  season_type: string;
  week: number | null;
  stats: Record<string, number> | null;
  player?: {
    first_name?: string | null;
    last_name?: string | null;
    position?: string | null;
    team?: string | null;
    fantasy_positions?: string[] | null;
    years_exp?: number | null;
    /**
     * Sleeper's injury designation for this player, carried on every
     * projection row. This is the SAME designation the full player dump
     * publishes, which makes it a second, independent copy that arrives with
     * the nightly projections even if the player sync has not run. That
     * redundancy is deliberate: when Sleeper withholds a point projection, the
     * designation sitting next to it is the evidence for why.
     */
    injury_status?: string | null;
    injury_body_part?: string | null;
  } | null;
  company?: string | null;
  updated_at?: number | null;
  last_modified?: number | null;
};

/**
 * Season-long projections + ADP for every fantasy-relevant position, from
 * Sleeper's undocumented (but stable, publicly read-only) projections host.
 * NOTE: this endpoint lives on api.sleeper.com WITHOUT the /v1 prefix, unlike
 * everything else in this file. One call returns the full player set, defenders
 * included (about 7 MB),
 * so the timeout is raised above the default. Returns [] on any failure.
 */
const PROJECTIONS_BASE = "https://api.sleeper.com";
const PROJECTION_POSITIONS = ["DEF", "K", "QB", "RB", "TE", "WR"] as const;

/**
 * Individual defensive player positions Sleeper projects (RotoWire). They join
 * both fetches, in the same URL as the six above:
 *
 * - WEEKLY: one request per week returns every row, so the sync's stale-row
 *   rules see one complete set (plan IDP-114, hazard A).
 * - SEASON/MARKET: the nightly ADP snapshot stores every position Sleeper
 *   publishes a draft position for, defenders included (adp_idp, adp_idp_1qb),
 *   so the market history covers IDP drafts too. No VALUE source prices a
 *   defender; this is draft position, not value, and every reader of the
 *   market tables that grades or ranks already drops DL/LB/DB itself.
 *
 * Sleeper's position filter takes DL, LB and DB only. Its finer labels (DE,
 * DT, NT, ILB, OLB, CB, S, FS, SS) return nothing as filters and arrive INSIDE
 * these three, measured 2026-09-24, so these three are every defender.
 */
export const IDP_PROJECTION_POSITIONS = ["DL", "LB", "DB"] as const;

export async function getSleeperSeasonProjections(
  season: string,
  seasonType: SleeperSeasonType = "regular",
): Promise<SleeperSeasonProjection[]> {
  const params = new URLSearchParams({ season_type: seasonType, order_by: "adp_ppr" });
  for (const pos of [...PROJECTION_POSITIONS, ...IDP_PROJECTION_POSITIONS]) params.append("position[]", pos);
  const url = `${PROJECTIONS_BASE}/projections/nfl/${encodeURIComponent(season)}?${params.toString()}`;
  // About 7 MB with defenders (3 MB without); the timeout has the headroom.
  return (await safeFetch<SleeperSeasonProjection[]>(url, 60_000)) ?? [];
}

/**
 * One row from Sleeper's per-week projections endpoint. Same `stats` shape as
 * the season projection (pts_ppr / pts_half_ppr / pts_std plus component stats),
 * but a single week and with the game context (opponent / team / game_id) at the
 * top level, matching the weekly stats endpoint.
 */
export type SleeperWeeklyProjection = SleeperSeasonProjection & {
  opponent?: string | null;
  team?: string | null;
  game_id?: string | null;
};

/**
 * Per-player projected points for one week, from Sleeper's projections host.
 * Same host and empty-on-failure convention as getSleeperSeasonProjections, but
 * the URL carries the week segment. A single week is far smaller than the season
 * dump, but the timeout is kept generous for parity. Returns [] on any failure.
 */
export async function getSleeperWeeklyProjections(
  season: number,
  week: number,
  seasonType: SleeperSeasonType = "regular",
  /**
   * Which positions to ask for. Defaults to all nine, which is what the
   * nightly sync must use (one complete set per week, hazard A). Only the
   * one-time IDP history backfill narrows it, so re-fetching a finished
   * season's defenders does not also rewrite its offensive record.
   */
  positions: readonly string[] = [...PROJECTION_POSITIONS, ...IDP_PROJECTION_POSITIONS],
): Promise<SleeperWeeklyProjection[]> {
  const params = new URLSearchParams({ season_type: seasonType, order_by: "pts_ppr" });
  for (const pos of positions) params.append("position[]", pos);
  const url = `${PROJECTIONS_BASE}/projections/nfl/${season}/${week}?${params.toString()}`;
  return (await safeFetch<SleeperWeeklyProjection[]>(url, 45_000)) ?? [];
}

/**
 * One player from Sleeper's full NFL player dump.
 *
 * `injury_status` is the field the whole availability model hangs on: it is
 * Sleeper's own designation (IR, PUP, Questionable, Out, ...) and it is what
 * tells us a player is unavailable for the rest of the season rather than for
 * one week. `status` is the roster-level state (Active, Inactive, Practice
 * Squad) and answers a different question, so both are kept.
 */
export type SleeperPlayer = {
  player_id?: string;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  position?: string;
  fantasy_positions?: string[];
  team?: string | null;
  status?: string;
  injury_status?: string | null;
  injury_body_part?: string | null;
  active?: boolean;
  birth_date?: string;
  height?: string;
  weight?: string;
  college?: string;
  years_exp?: number;
};

/**
 * The full NFL player dump, keyed by Sleeper player id.
 *
 * This is a large response (roughly 15 MB for ~12,000 players), so the timeout
 * is generous and the size cap is left at the file default, which already sits
 * well above it. Returns null on any failure rather than an empty map, because
 * an empty map and a failed request mean opposite things here: one would say
 * "the NFL has no players" and the caller must never act on that.
 */
export async function getSleeperPlayers(): Promise<Record<string, SleeperPlayer> | null> {
  return safeFetch<Record<string, SleeperPlayer>>(`${BASE}/players/nfl`, 90_000);
}

/**
 * Re-exported from `lib/nfl-season.ts`, which holds the single copy of the
 * rollover rule. It was moved out of this file because this file now imports
 * the Sleeper call budget, which imports `node:async_hooks`, which webpack
 * cannot bundle for a browser: a client component that wants the season and
 * nothing else imports `@/lib/nfl-season` directly.
 * `lib/client-sleeper-import.test.ts` holds that line.
 */
export { currentNflSeason } from "./nfl-season";
