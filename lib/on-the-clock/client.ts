/**
 * Browser-side fetch wrappers for the On The Clock Phase 3 routes.
 *
 * The client NEVER calls Sleeper or Supabase-write paths directly: it goes through
 * these three thin wrappers, which always attach the required header guard
 * (x-requested-with: ff-beacon) and map HTTP status codes to a small, typed set of
 * UI states so the cockpit can render clean loading / error / disabled / throttled
 * / no-leagues states instead of leaking raw responses.
 *
 * No Sleeper access and no service-role. Each function performs exactly one fetch
 * when called; nothing here schedules repeats. The room's automatic refresh does
 * the scheduling, in lib/on-the-clock/use-draft-sync.ts, and calls syncDraft with
 * trigger "auto" so the server measures it against the longer shared window.
 */

import type { LeagueCard, PlayerPool, ShapedDraftCache, SyncStatus } from "./types";
import type { BoardResult } from "./board-types";
import type { DraftSnapshotPayload } from "./snapshot-types";
import type { HistoryTransaction } from "./trade-history";
import type { PulsePayload as OtcPulsePayload } from "./pulse-types";
import type { SeasonFinish } from "./rationale";

export type { OtcPulsePayload };

/** Header that every On The Clock route requires (CSRF-lite / bot filter). */
export const OTC_REQUEST_HEADER = { "x-requested-with": "ff-beacon" } as const;

export type ApiErrorCode =
  | "signed-out"
  | "feature-disabled"
  | "throttled"
  | "not-found"
  | "bad-input"
  | "forbidden"
  | "server"
  | "network";

export type ApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      code: ApiErrorCode;
      message: string;
      /**
       * How long the server asked the caller to wait, when it said. Present on
       * the throttled routes, which report their own window rather than leaving
       * the caller to guess one.
       */
      retryAfterSeconds?: number;
    };

/**
 * What the leagues route answers, also with a 401, when a saved-handle lookup
 * finds no saved handle. A signed-in member can get it, so it says nothing
 * about the session.
 */
const NO_SAVED_HANDLE_MESSAGE = "Sign in and save your Sleeper username first.";

function codeForResponse(status: number, error: unknown): ApiErrorCode {
  switch (status) {
    case 400:
      return "bad-input";
    case 401:
      return error === NO_SAVED_HANDLE_MESSAGE ? "server" : "signed-out";
    case 403:
      return "forbidden";
    case 404:
      return "not-found";
    case 429:
      return "throttled";
    case 503:
      return "feature-disabled";
    default:
      return "server";
  }
}

function defaultMessage(code: ApiErrorCode): string {
  switch (code) {
    case "signed-out":
      return "Sign in to use On The Clock.";
    case "feature-disabled":
      return "On The Clock is not enabled yet.";
    case "throttled":
      return "Too many lookups. Try again in a few seconds.";
    case "not-found":
      return "We could not find that.";
    case "bad-input":
      return "Please check what you entered and try again.";
    case "forbidden":
      return "This request was blocked. Reload the page and try again.";
    case "network":
      return "Network error. Check your connection and try again.";
    default:
      return "Something went wrong. Try again shortly.";
  }
}

/** Parse a JSON body defensively (routes always send JSON, but never assume). */
async function parseJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const body = await res.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function request<T>(
  input: string,
  init: RequestInit,
  shape: (body: Record<string, unknown>) => T,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(input, {
      ...init,
      headers: { ...OTC_REQUEST_HEADER, ...(init.headers ?? {}) },
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 0, code: "network", message: defaultMessage("network") };
  }

  const body = await parseJson(res);
  if (!res.ok) {
    const code = codeForResponse(res.status, body.error);
    const message = typeof body.error === "string" && body.error ? body.error : defaultMessage(code);
    const retry = Number(body.retryInSeconds);
    return {
      ok: false,
      status: res.status,
      code,
      message,
      ...(Number.isFinite(retry) && retry > 0 ? { retryAfterSeconds: retry } : {}),
    };
  }
  return { ok: true, data: shape(body) };
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export interface LeaguesResponse {
  season: string;
  /** Resolved Sleeper user id, used for connected-team detection. */
  userId: string | null;
  leagues: LeagueCard[];
  truncated: boolean;
}

/**
 * Which identity a league lookup is for.
 *
 * `{ saved: true }` sends NO username. The route reads the reader's saved
 * handle out of their session instead, which is the only way an identity can
 * reach a URL bar, a proxy log or a Referer header by accident. A username
 * typed into the form travels as `{ username }` exactly as it always has.
 */
export type LookupRequest = { username: string } | { saved: true };

/** GET /api/on-the-clock/leagues?username=&season=, or ?saved=1&season= */
export function fetchLeagues(
  lookup: LookupRequest,
  season: string,
): Promise<ApiResult<LeaguesResponse>> {
  const qs = new URLSearchParams(
    "saved" in lookup ? { saved: "1", season } : { username: lookup.username, season },
  ).toString();
  return request(`/api/on-the-clock/leagues?${qs}`, { method: "GET" }, (body) => ({
    season: typeof body.season === "string" ? body.season : season,
    userId: typeof body.userId === "string" ? body.userId : null,
    leagues: Array.isArray(body.leagues) ? (body.leagues as LeagueCard[]) : [],
    truncated: Boolean(body.truncated),
  }));
}

/**
 * GET /api/on-the-clock/board?format=&pool= (FF Beacon ranked board for the
 * league's auto-detected format; source is forced to FF Beacon server-side).
 * `pool` only steers which Sleeper ADP market the board's adp values use
 * (rookie drafts prefer rookie ADP when it has data).
 */
export function fetchBoard(
  formatSlug: string,
  pool: PlayerPool = "everyone",
): Promise<ApiResult<{ board: BoardResult }>> {
  const qs = new URLSearchParams({ format: formatSlug, pool }).toString();
  return request(`/api/on-the-clock/board?${qs}`, { method: "GET" }, (body) => ({
    board: body.board as BoardResult,
  }));
}

export interface PlayerBriefResponse {
  /** Display label for the scoring the finishes were computed in ("PPR"). */
  scoringLabel: string;
  briefs: Array<{ playerId: string; finishes: SeasonFinish[] }>;
}

/**
 * GET /api/on-the-clock/player-brief?format=&ids= (season-end positional
 * finishes for the players the spotlight is recommending).
 *
 * Enrichment only. Every caller must treat a failure as "no history", never as
 * an error worth surfacing: the spotlight rendered without finishes before this
 * route existed and still does.
 */
export function fetchPlayerBrief(
  formatSlug: string,
  playerIds: string[],
): Promise<ApiResult<PlayerBriefResponse>> {
  const qs = new URLSearchParams({ format: formatSlug, ids: playerIds.join(",") }).toString();
  return request(`/api/on-the-clock/player-brief?${qs}`, { method: "GET" }, (body) => ({
    scoringLabel: typeof body.scoringLabel === "string" ? body.scoringLabel : "PPR",
    briefs: Array.isArray(body.briefs)
      ? (body.briefs as PlayerBriefResponse["briefs"])
      : [],
  }));
}

export interface SnapshotResponse {
  /** Null when the draft is not complete (live mode applies) or no board data exists. */
  snapshot: DraftSnapshotPayload | null;
  reason: string | null;
}

/**
 * GET /api/on-the-clock/draft/snapshot?draft_id=&format=&league_name=
 * Finalized results for a completed draft (created server-side on first open).
 */
export function fetchSnapshot(params: {
  draftId: string;
  formatSlug?: string | null;
  leagueName?: string | null;
}): Promise<ApiResult<SnapshotResponse>> {
  const qp = new URLSearchParams({ draft_id: params.draftId });
  if (params.formatSlug) qp.set("format", params.formatSlug);
  if (params.leagueName) qp.set("league_name", params.leagueName);
  return request(`/api/on-the-clock/draft/snapshot?${qp.toString()}`, { method: "GET" }, (body) => ({
    snapshot: (body.snapshot as DraftSnapshotPayload | null) ?? null,
    reason: typeof body.reason === "string" ? body.reason : null,
  }));
}

export interface TransactionsResponse {
  transactions: HistoryTransaction[];
  /** True when the league had more trades than the route's cap. */
  truncated: boolean;
}

/**
 * GET /api/on-the-clock/transactions?league_id= (every completed trade in the
 * league, newest first, shaped for the Trade History tab). The server is the only
 * Sleeper-touching path; the client caches the result for the session.
 */
export function fetchTransactions(leagueId: string): Promise<ApiResult<TransactionsResponse>> {
  const qs = new URLSearchParams({ league_id: leagueId }).toString();
  return request(`/api/on-the-clock/transactions?${qs}`, { method: "GET" }, (body) => ({
    transactions: Array.isArray(body.transactions)
      ? (body.transactions as HistoryTransaction[])
      : [],
    truncated: Boolean(body.truncated),
  }));
}

export interface DraftResponse {
  cache: ShapedDraftCache;
  /** The room's two shared countdowns, so both timers start on the draft's clock. */
  cooldownRemainingSeconds: number;
  autoRemainingSeconds: number;
  autoRefreshEnabled: boolean;
  autoRefreshSeconds: number;
}

/** GET /api/on-the-clock/draft?draft_id= (warm read; cold cache warms once server-side) */
export function fetchDraft(draftId: string): Promise<ApiResult<DraftResponse>> {
  const qs = new URLSearchParams({ draft_id: draftId }).toString();
  return request(`/api/on-the-clock/draft?${qs}`, { method: "GET" }, (body) => ({
    cache: body.cache as ShapedDraftCache,
    cooldownRemainingSeconds: Number(body.cooldownRemainingSeconds ?? 0),
    autoRemainingSeconds: Number(body.autoRemainingSeconds ?? 0),
    // Absent only from a response older than this field; treating that as "on"
    // matches the shipped default and keeps the room refreshing itself.
    autoRefreshEnabled: body.autoRefreshEnabled !== false,
    autoRefreshSeconds: Number(body.autoRefreshSeconds ?? 60),
  }));
}

export interface SyncResponse {
  status: SyncStatus;
  /** Seconds until the manual Sync button is allowed again (shared per draft). */
  cooldownRemainingSeconds: number;
  /** Seconds until the room's shared automatic refresh is due. */
  autoRemainingSeconds: number;
  /** False when the owner switched automatic refresh off; the room stops its loop. */
  autoRefreshEnabled: boolean;
  /** The interval in force right now, so an open room follows an admin change. */
  autoRefreshSeconds: number;
  lastSyncedAt: string | null;
  cache: ShapedDraftCache | null;
  error?: string;
}

/**
 * POST /api/on-the-clock/draft/sync. The route returns HTTP 200 with a status
 * union even when the logical outcome is "cooldown" / "synced-by-other" / a soft
 * "error", so the caller renders from data.status; only 400/403/500/503 surface as
 * ApiResult errors.
 */
export function syncDraft(params: {
  draftId: string;
  leagueId?: string;
  season?: string;
  /** Which shared window this attempt spends. Defaults to a manual press. */
  trigger?: "auto" | "manual";
  /**
   * The last_synced_at of the draft snapshot already on screen. When the server
   * finds nothing has been fetched since, it answers without the cache at all and
   * the caller keeps what it has, which is what most automatic refreshes of a
   * quiet draft come back as.
   */
  knownLastSyncedAt?: string | null;
}): Promise<ApiResult<SyncResponse>> {
  const payload: Record<string, string> = { draft_id: params.draftId };
  if (params.leagueId) payload.league_id = params.leagueId;
  if (params.season) payload.season = params.season;
  if (params.trigger) payload.trigger = params.trigger;
  if (params.knownLastSyncedAt) payload.known_last_synced_at = params.knownLastSyncedAt;
  return request(
    `/api/on-the-clock/draft/sync`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    (body) => ({
      status: (typeof body.status === "string" ? body.status : "error") as SyncStatus,
      cooldownRemainingSeconds: Number(body.cooldownRemainingSeconds ?? 0),
      autoRemainingSeconds: Number(body.autoRemainingSeconds ?? 0),
      autoRefreshEnabled: body.autoRefreshEnabled !== false,
      autoRefreshSeconds: Number(body.autoRefreshSeconds ?? 0),
      lastSyncedAt: typeof body.lastSyncedAt === "string" ? body.lastSyncedAt : null,
      cache: (body.cache as ShapedDraftCache | null) ?? null,
      ...(typeof body.error === "string" ? { error: body.error } : {}),
    }),
  );
}

/**
 * POST /api/on-the-clock/pulse. Draft Pulse for every team, per-player
 * projection summaries for the board, and the marginal starting-lineup value of
 * the candidates named.
 *
 * Sends asset REFERENCES only. Values, the roster contents, the league's scoring
 * and its slot model all come from the server's own cache; a candidate list is a
 * filter, not an assertion.
 *
 * Every caller must treat a failure as "no projections", never as an error worth
 * blocking the room over: the value-based half of On The Clock worked before
 * Draft Pulse existed and still does when this returns nothing. That includes a
 * 429, which the route returns on its own CPU budget rather than the shared
 * Sleeper one.
 */
export function fetchPulse(params: {
  draftId: string;
  includePreDraftRoster: boolean;
  myRosterId: number | null;
  candidateIds: string[];
  survivorIds: string[] | null;
  nextPickNo: number | null;
  picksUntilNext: number | null;
  /**
   * The projection board fingerprint from the last response. When it still
   * matches, the server leaves the ~43 KB per-player map out and the caller
   * keeps the one it already has.
   */
  boardEtag?: string | null;
}): Promise<ApiResult<{ pulse: OtcPulsePayload }>> {
  return request(
    `/api/on-the-clock/pulse`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    },
    (body) => ({ pulse: body.pulse as OtcPulsePayload }),
  );
}
