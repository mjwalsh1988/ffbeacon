"use server";

/**
 * League mode's server calls.
 *
 * The FAAB page is public and stays public: connecting a league is an opt-in
 * extra, not a sign-in wall. So these take a Sleeper username the same way
 * /tools/league-pulse does, rather than requiring an account.
 *
 * A signed-in reader with a saved handle passes `{ saved: true }` instead of a
 * username. The handle is then read server-side through
 * `lib/sleeper-handle/resolve.ts`, never taken from the browser, and the
 * Sleeper user id cached beside it means the lookup costs one Sleeper call
 * instead of two.
 *
 * All three are expensive by design. Pricing one league runs a full projection
 * pass over every roster plus two season simulations, and the all-leagues call
 * does that up to ten times. They are rate limited per actor and fail closed,
 * because this is exactly the shape of work an unbounded caller would enjoy
 * spending our database on.
 *
 * Nothing here writes. See lib/faab/league-faab.ts for why that matters.
 *
 * WHY THE SERVICE ROLE
 *   `faab_calculator_settings` is service-role-only, so the settings read needs
 *   it, and the public FAAB page already loads them the same way. Everything
 *   else these actions touch (leagues, rosters, league_users, transactions,
 *   players, projections, stats) is public-read under RLS and already rendered
 *   to anyone by /leagues/<id>. So passing a league id you are not in reveals
 *   nothing you could not read from the public league page, exactly as the Free
 *   Agent Finder documents. The gate that matters here is the rate limit, not
 *   an ownership check.
 */

import { createAdminClient, createClient } from "@/lib/supabase/server";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { lookupSleeperUser } from "@/lib/sleeper";
import { isLookupUsername } from "@/lib/lookup-username";
import { listMemberLeagues } from "@/lib/sleeper-leagues/list-member-leagues";
import {
  SLEEPER_ID_PATTERN,
  syncMemberLeague,
} from "@/lib/sleeper-leagues/sync-member-league";
import {
  ensureSleeperUserId,
  loadSavedSleeperHandle,
} from "@/lib/sleeper-handle/resolve";
import { ACCOUNT_UNREAD_RETRY } from "@/lib/sleeper-handle/types";
import { loadFaabSettings } from "@/lib/faab/settings";
import {
  categorizeLeague,
  type LeagueCategoryKey,
} from "@/lib/league-category";
import { calculateLeagueFaab } from "@/lib/faab/league-faab";
import { loadFaabDefenders } from "@/lib/faab/idp-free-agents";
import {
  calculateAcrossLeagues,
  MAX_PRICED_LEAGUES,
} from "@/lib/faab/multi-league";
import { refreshStaleLeagues } from "@/lib/league-on-demand-sync";
import { staleRostersNotice } from "@/lib/stale-rosters-notice";
import { loadPlayerOutlook, type PlayerOutlook } from "@/lib/faab/outlook";
import { WeekUnknownError } from "@/lib/live-week";
import { loadPriorCellsCached } from "@/lib/faab/priors-read";
import { pickCell, type PriorCell } from "@/lib/faab/priors-math";
import type { PriorBidders, PriorLeagueKind } from "@/lib/faab/priors-build";
import {
  loadLeagueFreeAgents,
  type FreeAgentOption,
  type ReservedFreeAgent,
} from "@/lib/faab/free-agents";
import { resolveSourceForFormatId } from "@/lib/faab/value-source";
import { loadLeagueValueContext } from "@/lib/faab/league-load";
import { leagueUsesWaiverOrder } from "@/lib/league-waivers/faab-budget";
import type {
  LeagueFaabReport,
  MultiLeagueRow,
  NeedLevel,
} from "@/lib/faab/types";

const PLAYER_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const NEEDS: NeedLevel[] = ["low", "medium", "high"];

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const FORMAT_PATTERN = /^[a-z0-9-]{1,64}$/;

const RATE_WINDOW_SECONDS = 60;
const CONNECT_RATE_MAX = 10;
const SINGLE_RATE_MAX = 12;
const ALL_LEAGUES_RATE_MAX = 4;
const OUTLOOK_RATE_MAX = 30;
const MARKET_CELL_RATE_MAX = 30;

/**
 * One slot in a per-actor limit, through the shared claim. It fails closed: a
 * limit we cannot evaluate is not a limit that passes.
 */
async function claimSlot(bucket: string, max: number): Promise<boolean> {
  return claimRateLimitSlot({ bucket, max, windowSeconds: RATE_WINDOW_SECONDS });
}

/**
 * The source as the browser sent it. Null when absent, false when present and
 * malformed. Only the shape is checked: the value is then ignored, because a
 * decision tool always prices on FF Beacon values (owner decision 2026-12-21).
 */
function readSourceInput(value: unknown): string | null | false {
  if (value === null || value === undefined || value === "") return null;
  const slug = String(value);
  return FORMAT_PATTERN.test(slug) ? slug : false;
}

function readNeed(value: unknown): NeedLevel {
  return NEEDS.includes(value as NeedLevel) ? (value as NeedLevel) : "medium";
}

export type OutlookResult =
  { ok: true; outlook: PlayerOutlook } | { ok: false; error: string };

/**
 * One player's rest-of-season outlook, for the calculator with no league
 * connected.
 *
 * Fetched once per player rather than per keystroke: the response carries the
 * whole position projection curve, so league size, starter count, budget, and
 * need all stay instant in the browser.
 */
export async function fetchPlayerOutlook(input: {
  playerId: string;
  formatSlug: string;
}): Promise<OutlookResult> {
  const playerId = String(input.playerId ?? "");
  if (!UUID_PATTERN.test(playerId)) {
    return { ok: false, error: "Invalid player" };
  }
  const formatSlug = String(input.formatSlug ?? "");
  if (!FORMAT_PATTERN.test(formatSlug)) {
    return { ok: false, error: "Invalid format" };
  }

  // Guests may use this tool. A suspended account may not.
  const suspended = await suspendedRefusal();
  if (suspended) return { ok: false, error: suspended };

  if (!(await claimSlot("faab_outlook", OUTLOOK_RATE_MAX))) {
    return { ok: false, error: "Slow down a moment and try that again." };
  }

  const admin = createAdminClient();
  const settings = await loadFaabSettings(admin);

  try {
    const outlook = await loadPlayerOutlook(admin, {
      playerId,
      formatSlug,
      settings,
    });
    if (!outlook)
      return { ok: false, error: "We have no data for that player." };
    return { ok: true, outlook };
  } catch (err) {
    console.error("[faab] outlook failed", err);
    if (err instanceof WeekUnknownError) return { ok: false, error: err.message };
    return { ok: false, error: "Something went wrong reading that player." };
  }
}

export type MarketCellResult =
  | { ok: true; cell: PriorCell; fellBackTo: string | null }
  | { ok: false; error: string };

// No "any": manual mode always names its league type, and a pooled cell
// would price a claim from a mix of three different games.
const PRIOR_KINDS: PriorLeagueKind[] = ["redraft", "dynasty", "chopped"];
const PRIOR_BIDDERS: Array<PriorBidders | "any"> = ["1", "2", "3", "4p", "any"];
const POSITION_PATTERN = /^[A-Z]{1,4}$/;
const PHASE_PATTERN = /^[a-z0-9_]{1,16}$/;

/**
 * One market cell, for the calculator with no league connected.
 *
 * WHY THE SERVER PICKS IT. The whole set is about two thousand rows, which is
 * far too much to ship to a browser that will use exactly one of them. So the
 * reader's situation comes up, the fallback ladder runs here, and one cell
 * goes back. The math that turns it into a win curve is pure
 * (lib/faab/priors-math.ts) and runs in the browser, so dragging the budget
 * or the bid style stays instant and costs nothing.
 *
 * The cells are public by policy and carry no identifier: no league, no
 * manager, no player. The rate limit is here because the cached read is still
 * work, not because the answer is sensitive.
 */
export async function fetchMarketCell(input: {
  leagueKind: string;
  superflex: boolean | null;
  position: string | null;
  phase: string | null;
  bidders: string;
}): Promise<MarketCellResult> {
  const leagueKind = String(input.leagueKind ?? "");
  if (!PRIOR_KINDS.includes(leagueKind as PriorLeagueKind)) {
    return { ok: false, error: "Invalid league type" };
  }
  const bidders = String(input.bidders ?? "");
  if (!PRIOR_BIDDERS.includes(bidders as PriorBidders | "any")) {
    return { ok: false, error: "Invalid bidder count" };
  }
  const position =
    input.position === null || input.position === undefined
      ? null
      : String(input.position).toUpperCase();
  if (position !== null && !POSITION_PATTERN.test(position)) {
    return { ok: false, error: "Invalid position" };
  }
  const phase =
    input.phase === null || input.phase === undefined ? null : String(input.phase);
  if (phase !== null && !PHASE_PATTERN.test(phase)) {
    return { ok: false, error: "Invalid time of season" };
  }
  const superflex =
    input.superflex === null || input.superflex === undefined
      ? null
      : Boolean(input.superflex);

  // Guests may use this tool. A suspended account may not.
  const suspended = await suspendedRefusal();
  if (suspended) return { ok: false, error: suspended };

  if (!(await claimSlot("faab_market_cell", MARKET_CELL_RATE_MAX))) {
    return { ok: false, error: "Slow down a moment and try that again." };
  }

  try {
    const settings = await loadFaabSettings(createAdminClient());
    const cells = await loadPriorCellsCached(settings.priors.minCellSamples);
    const picked = pickCell(
      cells,
      {
        leagueKind: leagueKind as PriorLeagueKind,
        superflex,
        position,
        phase,
        bidders: bidders as PriorBidders | "any",
      },
      settings.priors.minCellSamples,
    );
    if (!picked) {
      return {
        ok: false,
        error: "We have not built the market read yet, so no win chance here.",
      };
    }
    return { ok: true, cell: picked.cell, fellBackTo: picked.fellBackTo };
  } catch (err) {
    console.error("[faab] market cell failed", err);
    return { ok: false, error: "Something went wrong reading the market." };
  }
}

export type FreeAgentsResult =
  | {
      ok: true;
      players: FreeAgentOption[];
      rostered: number;
      /** The positions this league actually starts. */
      positions: string[];
      /**
       * The board the list is ranked on, or null when the league had no board
       * and the header's format stood in. `closestMatch` is true when the
       * source does not publish values for this league's own scoring.
       */
      valueBoard: FreeAgentsValueBoard | null;
      /** Unrostered players left out, and the status that says why. */
      onReserve: ReservedFreeAgent[];
      /** The week they were judged on. Null when it is not known. */
      week: number | null;
    }
  | { ok: false; error: string };

export type FreeAgentsValueBoard = {
  formatDisplay: string;
  sourceDisplay: string;
  closestMatch: boolean;
};

/**
 * Who is actually available in the selected league.
 *
 * Without this the search box offered the top 300 ranked players regardless of
 * whether anyone owned them, which in a real league is mostly a list of players
 * you cannot bid on, and left out the deeper names FAAB is actually for.
 */
export async function fetchLeagueFreeAgents(input: {
  sleeperLeagueId: string;
  /**
   * The header's format. Used ONLY for a league whose Sleeper settings matched
   * none of our formats: every other league is ranked on its own derived
   * format, the same one the bid is priced on.
   */
  formatSlug: string;
  /**
   * The request's source. Validated for shape and then ignored: a decision tool
   * always prices on FF Beacon values (owner decision 2026-12-21).
   */
  sourceSlug: string | null;
}): Promise<FreeAgentsResult> {
  const sleeperLeagueId = String(input.sleeperLeagueId ?? "");
  if (!SLEEPER_ID_PATTERN.test(sleeperLeagueId)) {
    return { ok: false, error: "Invalid league id" };
  }
  const formatSlug = String(input.formatSlug ?? "");
  const sourceSlug = readSourceInput(input.sourceSlug);
  if (!FORMAT_PATTERN.test(formatSlug) || sourceSlug === false) {
    return { ok: false, error: "Invalid format or source" };
  }

  // Guests may use this tool. A suspended account may not.
  const suspended = await suspendedRefusal();
  if (suspended) return { ok: false, error: suspended };

  if (!(await claimSlot("faab_free_agents", OUTLOOK_RATE_MAX))) {
    return { ok: false, error: "Slow down a moment and try that again." };
  }

  const admin = createAdminClient();

  const { data: league, error: leagueError } = await admin
    .from("leagues")
    .select("id")
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();

  // A failed read is not a league that has yet to sync.
  if (leagueError) {
    console.error("[faab] league read failed", leagueError.message);
    return { ok: false, error: "Something went wrong reading that league. Try again." };
  }

  if (!league) {
    return {
      ok: false,
      error: "That league did not finish syncing. Pick it again in a moment.",
    };
  }

  // The league's format is chosen the way the league pages choose it, on FF
  // Beacon values whatever source the request names, so the list is ranked on
  // the same board the bid is priced on. The header's format stands in only for
  // a league with no board.
  let valueContext: Awaited<ReturnType<typeof loadLeagueValueContext>>;
  try {
    valueContext = await loadLeagueValueContext(admin, league.id, FFBEACON_SOURCE_SLUG);
  } catch (err) {
    console.error("[faab] league value context failed", err);
    return { ok: false, error: "Something went wrong reading that league. Try again." };
  }
  let formatConfigId = valueContext.formatConfigId;
  if (!formatConfigId) {
    const { data: format } = await admin
      .from("format_configs")
      .select("id")
      .eq("slug", formatSlug)
      .eq("is_active", true)
      .maybeSingle();
    formatConfigId = format?.id ?? null;
  }
  if (!formatConfigId) return { ok: false, error: "Unknown format" };

  // The source the league pages resolved when the league had a board, else FF
  // Beacon values. Either way it must still rank this format; if it does not,
  // the standard fall-through applies (lib/source.ts resolveSourceForFormat).
  const rankingSource = await resolveSourceForFormatId(
    admin,
    "rankings",
    formatConfigId,
    valueContext.formatConfigId
      ? (valueContext.valueSourceSlug ?? FFBEACON_SOURCE_SLUG)
      : FFBEACON_SOURCE_SLUG,
  );
  if (!rankingSource) {
    return {
      ok: false,
      error: "No source ranks this league's format yet, so we cannot list its free agents.",
    };
  }

  try {
    const result = await loadLeagueFreeAgents(admin, {
      leagueRowId: league.id,
      formatConfigId,
      source: rankingSource,
    });
    if (!result) {
      return {
        ok: false,
        error:
          "We hold no rosters for this league yet, so we cannot tell who is available. Pick it again in a moment.",
      };
    }
    // THE DEFENDERS NOBODY HOLDS (plan R-6, IDP-312), only once the IDP switch
    // is on in a league that starts them. No value source ranks one, so none is
    // in the ranked universe above; they come from this week's projections,
    // top fifteen per position, marked unranked and listed after everyone else.
    const defenders = await loadFaabDefenders(admin, league.id);
    const positions = [...result.positions];
    for (const d of defenders.players)
      if (!positions.includes(d.position)) positions.push(d.position);
    return {
      ok: true,
      players: [...result.players, ...defenders.players],
      positions,
      rostered: result.rostered,
      onReserve: [...result.onReserve, ...defenders.onReserve],
      week: result.week,
      valueBoard:
        valueContext.formatConfigId &&
        valueContext.formatDisplay &&
        valueContext.sourceDisplay
          ? {
              formatDisplay: valueContext.formatDisplay,
              sourceDisplay: valueContext.sourceDisplay,
              closestMatch: valueContext.closestMatch,
            }
          : null,
    };
  } catch (err) {
    console.error("[faab] free agent list failed", err);
    return {
      ok: false,
      error: "Something went wrong reading that league's rosters.",
    };
  }
}

export type ConnectedLeague = {
  sleeperLeagueId: string;
  name: string;
  season: string;
  /** Sleeper's own avatar id for the league. Null when it has no custom image. */
  avatar: string | null;
  totalRosters: number | null;
  /** Your roster in it. Null when we hold no rosters for the league yet. */
  rosterId: number | null;
  teamName: string | null;
  /** False when we have never synced this league, so we cannot price it. */
  synced: boolean;
  /** Remaining FAAB, when the league publishes a budget. */
  remainingBudget: number | null;
  /**
   * Which bucket the picker's type toggles put this league in, from the site's
   * one classification rule. Computed here rather than shipping the raw
   * Sleeper settings the panel has no other use for.
   */
  categoryKey: LeagueCategoryKey;
};

/**
 * Why a lookup did not produce leagues.
 *
 * The panel needs the difference: a rate limit is worth a Retry button, a
 * handle Sleeper cannot resolve is worth opening the form. A message string is
 * not something a caller can branch on.
 */
export type ConnectFailure =
  | "invalid-input"
  | "no-saved-handle"
  | "rate-limited"
  | "unknown-user"
  | "no-leagues"
  | "lookup-failed"
  | "suspended";

export type ConnectResult =
  | {
      ok: true;
      sleeperUserId: string;
      /** The handle the lookup actually ran for, resolved server-side. */
      username: string;
      leagues: ConnectedLeague[];
    }
  | { ok: false; error: string; reason: ConnectFailure };

/** What the caller is asking for: a typed handle, or the one we already hold. */
export type ConnectInput = { season: string } & (
  | { username: string; saved?: undefined }
  | { saved: true; username?: undefined }
);

/**
 * Find the reader's leagues for a season.
 *
 * Sleeper is the source for WHICH leagues they are in, because we do not store
 * that. Our own tables decide which of those we can actually price: a league
 * nobody has opened in League Pulse has no stored rosters, and pricing a bid
 * against rosters we do not have would be a guess dressed as an answer.
 *
 * Every cheap check runs BEFORE the rate-limit claim, so a typo or a missing
 * handle costs the reader nothing out of their minute's budget.
 */
export async function connectSleeperLeagues(
  input: ConnectInput,
): Promise<ConnectResult> {
  const season = String(input.season ?? "").trim();
  if (!/^\d{4}$/.test(season)) {
    return { ok: false, error: "Pick a season.", reason: "invalid-input" };
  }

  // Before the saved handle is read: a suspended account gets this answer, not
  // "no saved username".
  const suspended = await suspendedRefusal();
  if (suspended) return { ok: false, error: suspended, reason: "suspended" };

  const useSaved = input.saved === true;

  let username = "";
  // Filled from the saved identity when we already hold it, which is what lets
  // the auto-run skip the user lookup entirely.
  let cachedUserId: string | null = null;
  // Held over the rate-limit claim so the pre-0268 upgrade happens after it.
  let pendingHandle: Awaited<ReturnType<typeof loadSavedSleeperHandle>> = null;
  let pendingClient: Awaited<ReturnType<typeof createClient>> | null = null;

  if (useSaved) {
    // Server-side, always. A handle the browser sent us is a handle anyone can
    // send us, and this branch exists precisely because it is not one.
    const supabase = await createClient();
    let accountUnread = false;
    const handle = await loadSavedSleeperHandle(supabase, {
      onReadFailed: () => void (accountUnread = true),
    });
    if (accountUnread) {
      return { ok: false, error: ACCOUNT_UNREAD_RETRY, reason: "lookup-failed" };
    }
    if (!handle) {
      return {
        ok: false,
        error: "We have no Sleeper username saved for you yet.",
        reason: "no-saved-handle",
      };
    }
    username = handle.username.trim();
    cachedUserId = handle.sleeperUserId;
    // NOTE: a row saved before the id was stored is upgraded AFTER the rate
    // limit below, never here. `ensureSleeperUserId` spends a Sleeper call and
    // a write, and doing that before the claim would let a reader who clears
    // their own cached id draw on the shared budget in lib/sleeper-budget.ts
    // without spending any of their own. The Breakdown action orders it the
    // same way.
    pendingHandle = handle;
    pendingClient = supabase;
  } else {
    username = String(input.username ?? "").trim();
  }

  if (!isLookupUsername(username)) {
    return {
      ok: false,
      error: "That does not look like a Sleeper username.",
      reason: "invalid-input",
    };
  }

  if (!(await claimSlot("faab_connect", CONNECT_RATE_MAX))) {
    return {
      ok: false,
      error: "That is a lot of lookups in one minute. Give it a moment.",
      reason: "rate-limited",
    };
  }

  // The slot is claimed. Now the pre-0268 upgrade may spend its call.
  if (!cachedUserId && pendingHandle && pendingClient) {
    cachedUserId = (await ensureSleeperUserId(pendingClient, pendingHandle))
      .sleeperUserId;
  }

  let sleeperUserId = cachedUserId;
  if (!sleeperUserId) {
    const lookup = await lookupSleeperUser(username);
    if (lookup.status === "failed") {
      return {
        ok: false,
        error: `Sleeper did not answer, so we could not look up "${username}". Try again in a moment.`,
        reason: "lookup-failed",
      };
    }
    if (lookup.status === "found") sleeperUserId = lookup.user.user_id;
  }
  if (!sleeperUserId) {
    return {
      ok: false,
      error: `Sleeper has no user called "${username}".`,
      reason: "unknown-user",
    };
  }
  const user = { user_id: sleeperUserId };

  // Sleeper's list, joined to the rows we hold. The shared core does the reads
  // (chunked and paged) and picks the reader's roster in each league; a failed
  // read comes back as nothing synced, never as a partial list.
  const { leagues, failed, storedFor } = await listMemberLeagues({
    sleeperUserId: user.user_id,
    season,
    stored: {
      withBudget: true,
      leaguesLabel: "faab connect leagues",
      rostersLabel: "faab connect rosters",
      readFailedLog: "[faab] connect leagues read failed:",
    },
  });
  if (failed) {
    return {
      ok: false,
      error: "Sleeper did not answer, so we could not load those leagues. Try again in a moment.",
      reason: "lookup-failed",
    };
  }
  if (leagues.length === 0) {
    return {
      ok: false,
      error: `No ${season} leagues found for ${username}.`,
      reason: "no-leagues",
    };
  }

  const out: ConnectedLeague[] = leagues.map((l) => {
    const stored = storedFor(l.league_id);
    const mine = stored?.mine
      ? {
          rosterId: Number(stored.mine.sleeper_roster_id),
          waiverBudgetUsed: Number(stored.mine.waiver_budget ?? 0),
        }
      : undefined;
    const meta = (stored?.row.metadata ?? {}) as {
      settings?: Record<string, unknown>;
    };
    const total = Number(meta.settings?.waiver_budget);
    const remaining =
      mine && Number.isFinite(total) && !leagueUsesWaiverOrder(meta)
        ? Math.max(0, total - mine.waiverBudgetUsed)
        : null;
    return {
      sleeperLeagueId: l.league_id,
      name: l.name,
      season: l.season,
      avatar: l.avatar ?? null,
      totalRosters: l.total_rosters ?? null,
      rosterId: mine?.rosterId ?? null,
      teamName: null,
      synced: Boolean(stored && stored.rosterCount > 0),
      remainingBudget: remaining,
      categoryKey: categorizeLeague(l),
    };
  });

  out.sort((a, b) => {
    if (a.synced !== b.synced) return a.synced ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  return { ok: true, sleeperUserId: user.user_id, username, leagues: out };
}

export type LeagueSyncPatch = {
  rosterId: number | null;
  synced: boolean;
  remainingBudget: number | null;
};

export type SyncConnectedLeagueResult =
  { ok: true; patch: LeagueSyncPatch } | { ok: false; error: string };

/**
 * Sync one league the reader just picked, then report what it changed.
 *
 * Picking a league nobody has opened used to be impossible: the option was
 * grayed out and the reader was told to go and open it in League Pulse first,
 * which is an errand, not an answer. Now picking it runs the same sync opening
 * the league would have run, and the free-agent list loads behind it.
 *
 * Returns a patch rather than a whole league so the name, season, and team count
 * the reader is looking at keep coming from Sleeper's own list, not from a
 * string the browser sent us and we echoed back.
 *
 * The per-visitor claim inside syncLeagueOnDemand is the gate. It is the same
 * slot /api/leagues/[league_id]/sync holds, so a reader alternating between the
 * League Pulse list and this calculator gets one sync budget, not two.
 */
export async function syncConnectedLeague(input: {
  sleeperLeagueId: string;
  sleeperUserId: string;
}): Promise<SyncConnectedLeagueResult> {
  // The shared sequence: check both ids, derive the actor key, sync, then read
  // where the reader stands. The budget columns are asked for here because the
  // patch carries what is left of the reader's FAAB.
  const result = await syncMemberLeague(input, {
    actorRequestUrl: "https://ffbeacon.internal/faab",
    actorKeyFailedLog: "[faab] could not derive a sync limit key",
    withBudget: true,
  });
  if (!result.ok) return result;

  const { standing } = result;
  const mine = standing.mine
    ? {
        rosterId: Number(standing.mine.sleeper_roster_id),
        waiverBudgetUsed: Number(standing.mine.waiver_budget ?? 0),
      }
    : null;
  const meta = (standing.metadata ?? {}) as {
    settings?: Record<string, unknown>;
  };
  const total = Number(meta.settings?.waiver_budget);
  return {
    ok: true,
    patch: {
      rosterId: mine?.rosterId ?? null,
      synced: standing.rosterCount > 0,
      remainingBudget:
        mine && Number.isFinite(total) && !leagueUsesWaiverOrder(meta)
          ? Math.max(0, total - mine.waiverBudgetUsed)
          : null,
    },
  };
}

export type LeagueBidResult =
  { ok: true; report: LeagueFaabReport } | { ok: false; error: string };

/** Price one bid in one league. */
export async function runLeagueBid(input: {
  /** False for an account the reader looked up. It changes wording and nothing else. */
  ownTeam?: boolean;
  sleeperLeagueId: string;
  sleeperRosterId: number;
  candidateSleeperId: string;
  needLevel: string;
  budgetOverride?: number | null;
  /** Stands in when the league publishes no FAAB budget through Sleeper. */
  fallbackBudget?: number | null;
  /**
   * The request's source. Validated for shape and then ignored: a decision tool
   * always prices on FF Beacon values (owner decision 2026-12-21).
   */
  sourceSlug?: string | null;
}): Promise<LeagueBidResult> {
  const sleeperLeagueId = String(input.sleeperLeagueId ?? "");
  if (!SLEEPER_ID_PATTERN.test(sleeperLeagueId)) {
    return { ok: false, error: "Invalid league id" };
  }
  const sourceSlug = readSourceInput(input.sourceSlug);
  if (sourceSlug === false) return { ok: false, error: "Invalid source" };
  const candidateSleeperId = String(input.candidateSleeperId ?? "");
  if (!PLAYER_ID_PATTERN.test(candidateSleeperId)) {
    return { ok: false, error: "Invalid player id" };
  }
  const rosterId = Number(input.sleeperRosterId);
  if (!Number.isInteger(rosterId) || rosterId <= 0) {
    return { ok: false, error: "Invalid roster" };
  }

  // Guests may use this tool. A suspended account may not.
  const suspended = await suspendedRefusal();
  if (suspended) return { ok: false, error: suspended };

  if (!(await claimSlot("faab_league_bid", SINGLE_RATE_MAX))) {
    return {
      ok: false,
      error: "That is a lot of bids in one minute. Give it a moment.",
    };
  }

  const admin = createAdminClient();
  const { data: league, error: leagueError } = await admin
    .from("leagues")
    .select("id")
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  if (leagueError) {
    console.error("[faab] league read failed", leagueError.message);
    return { ok: false, error: "Something went wrong reading that league. Try again." };
  }
  if (!league) {
    return {
      ok: false,
      error: "That league did not finish syncing. Pick it again in a moment.",
    };
  }

  const settings = await loadFaabSettings(admin);
  const budgetOverride =
    input.budgetOverride != null &&
    Number.isFinite(Number(input.budgetOverride))
      ? Number(input.budgetOverride)
      : null;
  const fallbackBudget =
    input.fallbackBudget != null &&
    Number.isFinite(Number(input.fallbackBudget))
      ? Number(input.fallbackBudget)
      : null;

  try {
    const outcome = await calculateLeagueFaab(admin, {
      ownTeam: input.ownTeam !== false,
      leagueRowId: league.id,
      sleeperRosterId: rosterId,
      candidateSleeperId,
      needLevel: readNeed(input.needLevel),
      budgetOverride,
      fallbackBudget,
      sourceSlug: FFBEACON_SOURCE_SLUG,
      settings,
    });
    if (!outcome.ok) return { ok: false, error: outcome.error };
    return { ok: true, report: outcome.report };
  } catch (err) {
    console.error("[faab] league bid failed", err);
    return {
      ok: false,
      error: "Something went wrong pricing that bid. Try again.",
    };
  }
}

export type AllLeaguesResult =
  | {
      ok: true;
      rows: MultiLeagueRow[];
      notChecked: number;
      cap: number;
      /** Set when some leagues were priced on rosters that could not be refreshed. */
      staleNotice: string | null;
    }
  | { ok: false; error: string };

/** Price the same bid in every league the reader is in. */
export async function runAllLeagueBids(input: {
  /** False for an account the reader looked up. It changes wording and nothing else. */
  ownTeam?: boolean;
  sleeperUserId: string;
  sleeperLeagueIds: string[];
  candidateSleeperId: string;
  needLevel: string;
  fallbackBudget?: number | null;
  /**
   * The request's source. Validated for shape and then ignored: a decision tool
   * always prices on FF Beacon values (owner decision 2026-12-21).
   */
  sourceSlug?: string | null;
}): Promise<AllLeaguesResult> {
  const sleeperUserId = String(input.sleeperUserId ?? "");
  if (!SLEEPER_ID_PATTERN.test(sleeperUserId)) {
    return { ok: false, error: "Invalid Sleeper user" };
  }
  const sourceSlug = readSourceInput(input.sourceSlug);
  if (sourceSlug === false) return { ok: false, error: "Invalid source" };
  const candidateSleeperId = String(input.candidateSleeperId ?? "");
  if (!PLAYER_ID_PATTERN.test(candidateSleeperId)) {
    return { ok: false, error: "Invalid player id" };
  }
  const sleeperLeagueIds = (
    Array.isArray(input.sleeperLeagueIds) ? input.sleeperLeagueIds : []
  ).filter(
    (id): id is string => typeof id === "string" && SLEEPER_ID_PATTERN.test(id),
  );
  if (sleeperLeagueIds.length === 0) {
    return { ok: false, error: "No leagues to check" };
  }

  // Guests may use this tool. A suspended account may not.
  const suspended = await suspendedRefusal();
  if (suspended) return { ok: false, error: suspended };

  if (!(await claimSlot("faab_all_leagues", ALL_LEAGUES_RATE_MAX))) {
    return {
      ok: false,
      error:
        "Checking every league is heavy work. Give it a minute and try again.",
    };
  }

  const admin = createAdminClient();
  // Same 60-minute rule as the single-league pick: any league we hold that was
  // last synced over an hour ago is refreshed before it is priced. Only the
  // leagues this run will actually price, so the cap bounds the Sleeper work.
  const refresh = await refreshStaleLeagues(admin, sleeperLeagueIds.slice(0, MAX_PRICED_LEAGUES), {
    derived: true,
    max: MAX_PRICED_LEAGUES,
    concurrency: 3,
  });
  const settings = await loadFaabSettings(admin);

  try {
    const outcome = await calculateAcrossLeagues(admin, {
      ownTeam: input.ownTeam !== false,
      sleeperLeagueIds,
      sleeperUserId,
      candidateSleeperId,
      needLevel: readNeed(input.needLevel),
      fallbackBudget:
        input.fallbackBudget != null &&
        Number.isFinite(Number(input.fallbackBudget))
          ? Number(input.fallbackBudget)
          : null,
      sourceSlug: FFBEACON_SOURCE_SLUG,
      settings,
    });
    return {
      ok: true,
      rows: outcome.rows,
      notChecked: outcome.notChecked,
      cap: MAX_PRICED_LEAGUES,
      staleNotice: staleRostersNotice(refresh),
    };
  } catch (err) {
    console.error("[faab] all-leagues bid failed", err);
    return {
      ok: false,
      error: "Something went wrong checking your leagues. Try again.",
    };
  }
}
