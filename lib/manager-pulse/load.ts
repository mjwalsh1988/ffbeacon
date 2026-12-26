/**
 * Every database read Manager Pulse makes. The only module in this feature
 * that touches Supabase.
 *
 * A FAILED READ THROWS. Every paged read goes through lib/supabase/fetch-all.ts,
 * so a failed page is an error rather than a partial set, and the caller
 * (finalize.ts, live-report.ts) closes the run as an error instead of
 * computing a report from half the rows. Only the documented best-effort
 * read (the trade grader) still degrades quietly.
 *
 * NEVER SELECT *. Every query below names its columns, because two of the
 * tables this reads (`manager_pulse_cache.report`, `league_matchups.player_points`)
 * are large and this module has no use for most of either.
 *
 * NEVER TRIGGERS A COMPUTE. This reads `league_manager_ledger_cache` as it
 * finds it. A league-season with no row is absent from `ledgers`, full stop.
 *
 * PAGES EVERYTHING. PostgREST truncates a plain `select()` at 1000 rows with
 * no error, so every read that can plausibly return more than that pages with
 * `.range()` over a unique order, and every `.in()` filter is chunked at 200
 * ids, matching the rest of the codebase's convention for exactly this bug.
 */

import { readManagerPosition } from "@/lib/manager-pulse/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import {
  categorizeLeague,
  type LeagueCategoryKey,
} from "@/lib/league-category";
import {
  bracketChampion,
  mapLimit,
  type SleeperBracketMatch,
  type SleeperLeague,
} from "@/lib/sleeper";
import { deriveLeagueFormat, mapToFormatSlug } from "@/lib/sleeper-to-format";
import { DEFAULT_PLAYOFF_TEAMS } from "@/lib/power-pulse/playoff-defaults";
import { parseBracket, playoffStates } from "@/lib/power-pulse/playoffs";
import { classifyDraftPool } from "@/lib/startup-draft";
import { pickOwnRoster } from "@/lib/league-viewer";
import { currentNflSeason } from "@/lib/nfl-season";
import { isNflTeamCode } from "@/lib/nfl-teams";
import {
  analyzeLeagueTrades,
  type LeagueTradeInput,
} from "@/lib/league-signal-check";
import type { SideKey } from "@/lib/signal-check/types";
import { resolveSourceForFormat, type SourceRegistryRow } from "@/lib/source";
import {
  fetchAllRows,
  fetchAllRowsInChunks,
  fetchAllRowsInChunksByKeyset,
} from "@/lib/supabase/fetch-all";
import { isAdpEligibleDraftType } from "@/lib/draft-value/room-adp";
import { adpScoreFromRoom, MIN_PICKS_FOR_ROOM_ADP, storedGradeFor } from "./draft-grades";
import type {
  ManagerAvoidCandidate,
  ManagerDraftFacts,
  ManagerDraftPick,
  ManagerLedgerFacts,
  ManagerLeagueSeason,
  ManagerMove,
  ManagerMoveKind,
  ManagerPickObservation,
  ManagerPlayerFacts,
  ManagerPulseInput,
  ManagerRosteredPlayers,
  ManagerTrade,
  ManagerWeeklyMoves,
} from "./input-types";
import type { ManagerLeagueCategory, ManagerPulseSettings } from "./types";

type Client = SupabaseClient<Database>;

/** How many ids go into one `.in()` filter, matching the rest of the codebase. */
const CHUNK = 200;

/**
 * Ids per read of the large tables (the two per-week tables, rosters, league
 * users, draft picks). Two hundred at once, ordered by id, made Postgres walk
 * the whole primary key and time out. A small chunk ordered by the table's own
 * unique index, led by the filtered column, does not.
 */
const LARGE_TABLE_CHUNK = 10;

/**
 * League-seasons graded at once by `analyzeLeagueTrades`.
 *
 * Four rather than one because the calls are independent and mostly latency;
 * four rather than forty because each one is a dozen queries and the point is
 * to shorten the wall clock, not to hand the connection pool a thundering herd.
 */
const TRADE_GRADE_CONCURRENCY = 4;

/**
 * The two format slugs Manager Pulse prices players against. Pinned rather
 * than derived per league, because a report has to compare a value across
 * many league-seasons of possibly-different exact formats, and consistency
 * across the report matters more than which two formats were chosen.
 *
 * dynasty-ppr-sflex: the dynasty market's most-published board (superflex is
 * the dominant dynasty shape this product prices).
 * redraft-ppr-std: lib/site.ts DEFAULT_FORMAT_SLUG, the site's own redraft
 * default, so a redraft figure here matches what a reader sees everywhere
 * else on the site with no source/format selected.
 */
const DYNASTY_MARKET_FORMAT_SLUG = "dynasty-ppr-sflex";
const REDRAFT_MARKET_FORMAT_SLUG = "redraft-ppr-std";

/**
 * A season's roster rates are used only once this many leagues are counted,
 * matching the floor the rates refresh itself aims for. Early in a new season
 * the previous one is read instead.
 */
const MIN_RATE_LEAGUES = 200;

function chunk<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function warn(where: string, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  console.warn(`[manager-pulse/load] ${where}: ${message}`);
}

function asStringArray(value: Json | null | undefined): string[] {
  return Array.isArray(value) ? value.map((v) => String(v)) : [];
}

function asNumberArray(value: Json | null | undefined): number[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => Number(v)).filter((n) => Number.isFinite(n));
}

function numberOrNull(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Sleeper's adds/drops shape: player id (string) to receiving roster id. */
function rosterMap(value: Json | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [playerId, raw] of Object.entries(value as Record<string, unknown>)) {
    const rosterId = Number(raw);
    if (Number.isFinite(rosterId)) out[playerId] = rosterId;
  }
  return out;
}

/**
 * Whole years from a birth date to report time. THE ONE PLACE A CLOCK IS
 * ALLOWED in this feature: the pure engine and everything under it is
 * clock-free by rule, so age is resolved to a plain number here and carried
 * as data from that point on.
 */
function ageFromBirthDate(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const birth = new Date(birthDate);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const hadBirthdayThisYear =
    now.getUTCMonth() > birth.getUTCMonth() ||
    (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() >= birth.getUTCDate());
  if (!hadBirthdayThisYear) age -= 1;
  return age >= 0 ? age : null;
}

/**
 * Rank every roster by a numeric value, descending, 1 = highest. Ties share
 * the better (lower) rank; the next distinct value skips ahead by the tie
 * size (standard competition ranking), matching the points-for convention
 * `ManagerLeagueSeason.pointsForRankByRoster` documents.
 */
function rankDescending(entries: Array<{ rosterId: number; value: number }>): Record<number, number> {
  const sorted = [...entries].sort((a, b) => b.value - a.value);
  const out: Record<number, number> = {};
  let rank = 0;
  let seen = 0;
  let prevValue: number | null = null;
  for (const { rosterId, value } of sorted) {
    seen += 1;
    if (prevValue === null || value !== prevValue) rank = seen;
    out[rosterId] = rank;
    prevValue = value;
  }
  return out;
}

/** Sleeper's traded-pick object as stored on a transaction. */
type TradedPickEntry = {
  season?: unknown;
  round?: unknown;
  roster_id?: unknown;
  previous_owner_id?: unknown;
  owner_id?: unknown;
};

function normalizePicks(value: Json | null | undefined): TradedPickEntry[] {
  if (!value) return [];
  if (Array.isArray(value)) return value as unknown as TradedPickEntry[];
  if (typeof value === "object") return Object.values(value as Record<string, unknown>) as TradedPickEntry[];
  return [];
}

/** Distinct roster ids on either side of a trade, ascending. Mirrors the
 * private `tradeRosters` in lib/league-signal-check.ts so this module's own
 * side assignment can never disagree with the one that produced the grade. */
function tradeRosterOrder(adds: Record<string, number>, picks: TradedPickEntry[]): number[] {
  const set = new Set<number>();
  for (const rid of Object.values(adds)) set.add(Number(rid));
  for (const p of picks) {
    const owner = p.owner_id;
    if (owner != null) set.add(Number(owner));
  }
  return Array.from(set)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
}

/* -------------------------------------------------------------------------- */
/* Raw row shapes                                                             */
/* -------------------------------------------------------------------------- */

type LeagueRow = {
  id: string;
  sleeper_league_id: string;
  season: number;
  name: string;
  status: string | null;
  total_rosters: number | null;
  roster_positions: Json;
  metadata: Json;
};

type RosterRow = {
  league_id: string;
  sleeper_roster_id: number;
  owner_user_id: string | null;
  co_owners: Json;
  wins: number;
  losses: number;
  ties: number;
  points_for: number;
  points_against: number;
  player_ids: Json;
  reserve_ids: Json;
  taxi_ids: Json;
  division: Json;
};

/* -------------------------------------------------------------------------- */
/* Phase 0: league rows                                                      */
/* -------------------------------------------------------------------------- */

async function fetchLeagueRows(
  admin: Client,
  sleeperLeagueIds: string[],
): Promise<Map<string, LeagueRow>> {
  const out = new Map<string, LeagueRow>();
  const rows = await fetchAllRowsInChunksByKeyset(
    "manager-pulse leagues",
    sleeperLeagueIds,
    (idChunk, after, limit) => {
      let q = admin
        .from("leagues")
        .select("id, sleeper_league_id, season, name, status, total_rosters, roster_positions, metadata")
        .in("sleeper_league_id", idChunk)
        .order("id", { ascending: true })
        .limit(limit);
      if (after !== null) q = q.gt("id", after);
      return q;
    },
    (row) => row.id,
  );
  for (const row of rows) out.set(row.sleeper_league_id, row as LeagueRow);
  return out;
}

/* -------------------------------------------------------------------------- */
/* Phase 1: rosters, per league-season                                       */
/* -------------------------------------------------------------------------- */

async function fetchRosters(admin: Client, leagueRowIds: string[]): Promise<Map<string, RosterRow[]>> {
  const out = new Map<string, RosterRow[]>();
  const rows = await fetchAllRowsInChunks(
    "manager-pulse rosters",
    leagueRowIds,
    (idChunk, from, to) =>
      admin
        .from("rosters")
        .select(
          "id, league_id, sleeper_roster_id, owner_user_id, co_owners, wins, losses, ties, points_for, points_against, player_ids, reserve_ids, taxi_ids, division:metadata->settings->division",
        )
        .in("league_id", idChunk)
        .order("league_id", { ascending: true })
        .order("sleeper_roster_id", { ascending: true })
        .range(from, to),
    LARGE_TABLE_CHUNK,
  );
  for (const row of rows as RosterRow[]) {
    const list = out.get(row.league_id) ?? [];
    list.push(row);
    out.set(row.league_id, list);
  }
  return out;
}

function findManagerRoster(rosters: RosterRow[], sleeperUserId: string): RosterRow | null {
  return pickOwnRoster(rosters, sleeperUserId);
}

/* -------------------------------------------------------------------------- */
/* League-season assembly                                                    */
/* -------------------------------------------------------------------------- */

function faabFromMetadata(metadata: Json): { usesFaab: boolean; faabBudget: number | null } {
  const meta = (metadata ?? {}) as { settings?: Record<string, unknown> };
  const waiverType = Number(meta.settings?.waiver_type);
  const waiverBudget = Number(meta.settings?.waiver_budget);
  const hasBudget = Number.isFinite(waiverBudget) && waiverBudget > 0;
  return {
    usesFaab: waiverType === 2 || hasBudget,
    faabBudget: hasBudget ? waiverBudget : null,
  };
}

function bracketsFromMetadata(metadata: Json): {
  championRosterId: number | null;
  runnerUpRosterId: number | null;
  playoffRosterIds: number[] | null;
} {
  const meta = (metadata ?? {}) as { brackets?: { winners?: unknown } };
  const winners = meta.brackets?.winners;
  if (!Array.isArray(winners) || winners.length === 0) {
    return { championRosterId: null, runnerUpRosterId: null, playoffRosterIds: null };
  }
  const bracket = winners as SleeperBracketMatch[];
  const { championRosterId, runnerUpRosterId } = bracketChampion(bracket);
  const ids = new Set<number>();
  for (const match of bracket) {
    if (match.t1 != null) ids.add(match.t1);
    if (match.t2 != null) ids.add(match.t2);
  }
  return { championRosterId, runnerUpRosterId, playoffRosterIds: Array.from(ids) };
}

/**
 * Where one team finished, 1 = first, once the title game has been played.
 *
 * The order is the one Power Pulse draws (lib/power-pulse/playoffs.ts): the
 * places the brackets decide, then the rest of the playoff field by seed, then
 * everyone else by record. A toilet bowl decides no places there, so it does
 * not here. Null when no bracket is stored (chopped leagues have none), when
 * the title game has no result, or when we hold fewer or more teams than the
 * league has, since a place in a partial table means nothing.
 */
function finalPlace(leagueRow: LeagueRow, rosters: RosterRow[], rosterId: number): number | null {
  if (leagueRow.total_rosters !== null && leagueRow.total_rosters !== rosters.length) return null;
  const meta = (leagueRow.metadata ?? {}) as {
    settings?: Record<string, unknown>;
    brackets?: { winners?: unknown; losers?: unknown };
  };
  const setting = (key: string): number | null => {
    const raw = meta.settings?.[key];
    return raw === null || raw === undefined ? null : numberOrNull(raw);
  };
  const playoffTeams = setting("playoff_teams");
  const { states } = playoffStates(
    rosters.map((r) => ({
      sleeperRosterId: r.sleeper_roster_id,
      wins: Number(r.wins) || 0,
      ties: Number(r.ties) || 0,
      pointsFor: Number(r.points_for) || 0,
      division: r.division === null || r.division === undefined ? null : numberOrNull(r.division),
    })),
    {
      playoffTeams: playoffTeams !== null && playoffTeams > 0 ? playoffTeams : DEFAULT_PLAYOFF_TEAMS,
      divisions: setting("divisions") ?? 0,
      playoffType: setting("playoff_type") ?? 0,
      winnersBracket: parseBracket(meta.brackets?.winners),
      losersBracket: parseBracket(meta.brackets?.losers),
    },
    false,
  );
  return states.get(rosterId)?.finalPlace ?? null;
}

/**
 * Build the kept league-seasons: one per requested (sleeperLeagueId, season)
 * pair we hold AND can place this manager's roster in. Everything else is
 * dropped (a league we do not hold, an uncategorizable league, a league where
 * we could not find the manager's roster) with a console.warn, per the load
 * contract's "never throws, contributes what it can" rule.
 */
function buildLeagueSeasons(
  requested: Array<{
    sleeperLeagueId: string;
    season: number;
    category: ManagerLeagueCategory | null;
    leagueName: string | null;
  }>,
  leagueRows: Map<string, LeagueRow>,
  rostersByLeagueRowId: Map<string, RosterRow[]>,
  sleeperUserId: string,
): { leagueSeasons: ManagerLeagueSeason[]; leagueRowIdToSeason: Map<string, ManagerLeagueSeason> } {
  const leagueSeasons: ManagerLeagueSeason[] = [];
  const leagueRowIdToSeason = new Map<string, ManagerLeagueSeason>();

  for (const req of requested) {
    const leagueRow = leagueRows.get(req.sleeperLeagueId);
    if (!leagueRow) continue; // We do not hold this league. Skip entirely.
    if (leagueRow.season !== req.season) continue; // Defensive: should not happen by construction.

    const rawLeague = leagueRow.metadata as unknown as SleeperLeague;
    const category: LeagueCategoryKey | null =
      req.category ?? (rawLeague && typeof rawLeague === "object" ? categorizeLeague(rawLeague) : null);
    if (!category) {
      console.warn(
        `[manager-pulse/load] could not categorize league ${req.sleeperLeagueId} season ${req.season}, skipping`,
      );
      continue;
    }

    const rosters = rostersByLeagueRowId.get(leagueRow.id) ?? [];
    const managerRoster = findManagerRoster(rosters, sleeperUserId);
    if (!managerRoster) {
      // Not in this league-season, or we did not capture their roster. Skip.
      continue;
    }

    // Before a season starts every team has zero points, which would rank as a
    // tie for first. No games or no points means no rank at all.
    const played =
      (Number(managerRoster.wins) || 0) +
        (Number(managerRoster.losses) || 0) +
        (Number(managerRoster.ties) || 0) >
        0 && rosters.some((r) => Number(r.points_for) > 0);
    const rankBy = (key: "points_for" | "points_against"): Record<number, number> =>
      played
        ? rankDescending(
            rosters.map((r) => ({ rosterId: r.sleeper_roster_id, value: Number(r[key]) || 0 })),
          )
        : {};
    const pointsForRankByRoster = rankBy("points_for");
    const pointsAgainstRankByRoster = rankBy("points_against");

    const { usesFaab, faabBudget } = faabFromMetadata(leagueRow.metadata);
    const { championRosterId, runnerUpRosterId, playoffRosterIds } = bracketsFromMetadata(
      leagueRow.metadata,
    );
    const rosterId = managerRoster.sleeper_roster_id;
    const finish =
      championRosterId === rosterId
        ? 1
        : runnerUpRosterId === rosterId
          ? 2
          : finalPlace(leagueRow, rosters, rosterId);

    const meta = (leagueRow.metadata ?? {}) as { settings?: Record<string, unknown> };
    const sleeperLeagueType = numberOrNull(meta.settings?.type);

    const season: ManagerLeagueSeason = {
      leagueId: leagueRow.id,
      sleeperLeagueId: req.sleeperLeagueId,
      season: req.season,
      leagueName: req.leagueName ?? leagueRow.name,
      // Lifted from the raw object this function already reads, rather than
      // widening the select with a second expression for a field that is
      // sitting right here.
      avatar: typeof rawLeague?.avatar === "string" ? rawLeague.avatar : null,
      category,
      sleeperLeagueType,
      teamCount: leagueRow.total_rosters ?? rosters.length ?? null,
      rosterPositions: asStringArray(leagueRow.roster_positions),
      usesFaab,
      faabBudget,
      rosterId,
      wins: Number(managerRoster.wins) || 0,
      losses: Number(managerRoster.losses) || 0,
      ties: Number(managerRoster.ties) || 0,
      pointsFor: Number.isFinite(Number(managerRoster.points_for)) ? Number(managerRoster.points_for) : null,
      pointsAgainst: Number.isFinite(Number(managerRoster.points_against))
        ? Number(managerRoster.points_against)
        : null,
      finish,
      championRosterId,
      runnerUpRosterId,
      playoffRosterIds,
      isComplete: leagueRow.status === "complete",
      pointsForRankByRoster,
      pointsAgainstRankByRoster,
    };
    leagueSeasons.push(season);
    leagueRowIdToSeason.set(leagueRow.id, season);
  }

  // Most recent season first, matching the report's own convention.
  leagueSeasons.sort((a, b) => b.season - a.season);
  return { leagueSeasons, leagueRowIdToSeason };
}

/* -------------------------------------------------------------------------- */
/* League users (handles, and rosterLabels for Signal Check)                 */
/* -------------------------------------------------------------------------- */

async function fetchLeagueUsers(
  admin: Client,
  leagueRowIds: string[],
): Promise<Map<string, Map<string, string>>> {
  // leagueRowId -> (sleeper_user_id -> display_name)
  const out = new Map<string, Map<string, string>>();
  const rows = await fetchAllRowsInChunks(
    "manager-pulse league_users",
    leagueRowIds,
    (idChunk, from, to) =>
      admin
        .from("league_users")
        .select("id, league_id, sleeper_user_id, display_name")
        .in("league_id", idChunk)
        .order("league_id", { ascending: true })
        .order("sleeper_user_id", { ascending: true })
        .range(from, to),
    LARGE_TABLE_CHUNK,
  );
  for (const row of rows) {
    const map = out.get(row.league_id) ?? new Map<string, string>();
    if (row.display_name) map.set(row.sleeper_user_id, row.display_name);
    out.set(row.league_id, map);
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Phase 2: drafts                                                           */
/* -------------------------------------------------------------------------- */

type DraftRow = {
  league_id: string;
  sleeper_draft_id: string;
  season: number;
  type: string | null;
  status: string | null;
  start_time: string | null;
  settings: Json;
  metadata: Json;
};

async function fetchDrafts(admin: Client, leagueRowIds: string[]): Promise<DraftRow[]> {
  const out: DraftRow[] = [];
  const rows = await fetchAllRowsInChunksByKeyset(
    "manager-pulse league_drafts",
    leagueRowIds,
    (idChunk, after, limit) => {
      let q = admin
        .from("league_drafts")
        .select("id, league_id, sleeper_draft_id, season, type, status, start_time, settings, metadata")
        .in("league_id", idChunk)
        .order("id", { ascending: true })
        .limit(limit);
      if (after !== null) q = q.gt("id", after);
      return q;
    },
    (row) => row.id,
  );
  out.push(...(rows as DraftRow[]));
  return out;
}

/* -------------------------------------------------------------------------- */
/* Phase 3: draft selections (picks)                                         */
/* -------------------------------------------------------------------------- */

type SelectionRow = {
  sleeper_draft_id: string;
  pick_no: number;
  round: number | null;
  roster_id: number | null;
  player_id: string | null;
  sleeper_player_id: string | null;
  is_keeper: boolean;
  player_pool: string | null;
  format_slug: string | null;
};

async function fetchSelections(admin: Client, draftIds: string[]): Promise<SelectionRow[]> {
  // (sleeper_draft_id, pick_no) is unique, so offset pages cannot overlap.
  const rows = await fetchAllRowsInChunks(
    "manager-pulse draft_selections",
    draftIds,
    (idChunk, from, to) =>
      admin
        .from("draft_selections")
        .select(
          "sleeper_draft_id, pick_no, round, roster_id, player_id, sleeper_player_id, is_keeper, player_pool, format_slug",
        )
        .in("sleeper_draft_id", idChunk)
        .order("sleeper_draft_id", { ascending: true })
        .order("pick_no", { ascending: true })
        .range(from, to),
    LARGE_TABLE_CHUNK,
  );
  return rows as SelectionRow[];
}

/* -------------------------------------------------------------------------- */
/* Phase 4: draft_market_adp                                                 */
/* -------------------------------------------------------------------------- */

/**
 * One room ADP, with how many picks of that player stand behind it. Not
 * drafts_sampled, which counts every draft in the group, taken there or not.
 */
type RoomAdp = { adp: number; picksSampled: number };

async function fetchMarketAdp(
  admin: Client,
  playerIds: string[],
  formatSlugs: string[],
  seasons: number[],
): Promise<Map<string, RoomAdp>> {
  // key: `${format_slug}|${player_pool}|${season}|${player_id}`
  const out = new Map<string, RoomAdp>();
  if (playerIds.length === 0 || formatSlugs.length === 0 || seasons.length === 0) return out;
  // Ordered by the full primary key, so offset pages cannot overlap.
  const rows = await fetchAllRowsInChunks("manager-pulse draft_market_adp", playerIds, (idChunk, from, to) =>
    admin
      .from("draft_market_adp")
      .select("player_id, adp, picks_sampled, format_slug, player_pool, season")
      .in("player_id", idChunk)
      .in("format_slug", formatSlugs)
      .in("season", seasons)
      .order("format_slug", { ascending: true })
      .order("player_pool", { ascending: true })
      .order("season", { ascending: true })
      .order("player_id", { ascending: true })
      .range(from, to),
  );
  for (const row of rows) {
    out.set(`${row.format_slug}|${row.player_pool}|${row.season}|${row.player_id}`, {
      adp: Number(row.adp),
      picksSampled: Number(row.picks_sampled) || 0,
    });
  }
  return out;
}

/** On The Clock's stored grades, by draft. A draft nobody opened there has no row. */
async function fetchStoredDraftGrades(admin: Client, draftIds: string[]): Promise<Map<string, Json>> {
  const out = new Map<string, Json>();
  if (draftIds.length === 0) return out;
  const rows = await fetchAllRowsInChunks("manager-pulse draft grades", draftIds, (idChunk, from, to) =>
    admin
      .from("on_the_clock_draft_snapshots")
      .select("sleeper_draft_id, grades")
      .in("sleeper_draft_id", idChunk)
      .order("sleeper_draft_id", { ascending: true })
      .range(from, to),
  );
  for (const row of rows) out.set(row.sleeper_draft_id, row.grades);
  return out;
}

/* -------------------------------------------------------------------------- */
/* Phase 5: draft_pick_observations                                          */
/* -------------------------------------------------------------------------- */

async function fetchPickObservations(admin: Client, draftIds: string[]): Promise<ManagerPickObservation[]> {
  const out: ManagerPickObservation[] = [];
  if (draftIds.length === 0) return out;
  const rows = await fetchAllRowsInChunksByKeyset(
    "manager-pulse draft_pick_observations",
    draftIds,
    (idChunk, after, limit) => {
      let q = admin
        .from("draft_pick_observations")
        .select("id, sleeper_draft_id, pick_no, first_seen_at, observation_gap_ms, was_autopick")
        .in("sleeper_draft_id", idChunk)
        .order("id", { ascending: true })
        .limit(limit);
      if (after !== null) q = q.gt("id", after);
      return q;
    },
    (row) => row.id,
  );
  for (const row of rows) {
    const ms = Date.parse(row.first_seen_at);
    if (!Number.isFinite(ms)) continue;
    out.push({
      sleeperDraftId: row.sleeper_draft_id,
      pickNo: Number(row.pick_no),
      firstSeenAtMs: ms,
      observationGapMs: row.observation_gap_ms ?? null,
      wasAutopick: row.was_autopick,
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Phase 6: transactions                                                     */
/* -------------------------------------------------------------------------- */

type TransactionRow = {
  league_id: string;
  sleeper_transaction_id: string;
  season: number | null;
  week: number | null;
  type: string;
  status: string | null;
  adds: Json;
  drops: Json;
  draft_picks: Json;
  roster_ids: Json;
  waiver_bid: string | null;
  created_at_sleeper: string | null;
};

async function fetchTransactions(admin: Client, leagueRowIds: string[]): Promise<TransactionRow[]> {
  const out: TransactionRow[] = [];
  const rows = await fetchAllRowsInChunks(
    "manager-pulse league_transactions",
    leagueRowIds,
    (idChunk, from, to) =>
      admin
        .from("league_transactions")
        .select(
          "id, league_id, sleeper_transaction_id, season, week, type, status, adds, drops, draft_picks, roster_ids, created_at_sleeper, waiver_bid:metadata->settings->>waiver_bid",
        )
        .in("league_id", idChunk)
        .eq("status", "complete")
        .order("league_id", { ascending: true })
        .order("sleeper_transaction_id", { ascending: true })
        .range(from, to),
    LARGE_TABLE_CHUNK,
  );
  out.push(...(rows as TransactionRow[]));
  return out;
}

function touchesRoster(row: TransactionRow, rosterId: number): boolean {
  const rosterIds = asNumberArray(row.roster_ids);
  if (rosterIds.includes(rosterId)) return true;
  const adds = rosterMap(row.adds);
  const drops = rosterMap(row.drops);
  return Object.values(adds).includes(rosterId) || Object.values(drops).includes(rosterId);
}

function mapMoveKind(type: string): ManagerMoveKind {
  if (type === "waiver" || type === "free_agent" || type === "trade" || type === "commissioner") return type;
  return "commissioner";
}

/* -------------------------------------------------------------------------- */
/* Phase 7: players                                                          */
/* -------------------------------------------------------------------------- */

type PlayerRow = {
  id: string;
  full_name: string | null;
  first_name: string;
  last_name: string;
  position: string;
  birth_date: string | null;
  external_ids: Json;
  draft_year: number | null;
  years_experience: number | null;
  rookie_year: string | null;
};

async function fetchPlayers(admin: Client, playerIds: string[]): Promise<Map<string, PlayerRow>> {
  const out = new Map<string, PlayerRow>();
  const rows = await fetchAllRowsInChunksByKeyset(
    "manager-pulse players",
    playerIds,
    (idChunk, after, limit) => {
      let q = admin
        .from("players")
        .select(
          "id, full_name, first_name, last_name, position, birth_date, external_ids, draft_year, years_experience, rookie_year:metadata->sleeper->metadata->>rookie_year",
        )
        .in("id", idChunk)
        .order("id", { ascending: true })
        .limit(limit);
      if (after !== null) q = q.gt("id", after);
      return q;
    },
    (row) => row.id,
  );
  for (const row of rows as PlayerRow[]) out.set(row.id, row);
  return out;
}

/** Map Sleeper player ids to our internal player ids, chunked and batched. */
async function mapSleeperPlayerIds(admin: Client, sleeperIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  // Players are numbered. A team defense's id is its team code, such as ATL.
  const usable = Array.from(
    new Set(sleeperIds.filter((id) => /^\d+$/.test(id) || isNflTeamCode(id))),
  );
  try {
    for (const idChunk of chunk(usable)) {
      if (idChunk.length === 0) continue;
      const ors = idChunk.map((id) => `external_ids->>sleeper.eq.${id}`).join(",");
      const { data, error } = await admin.from("players").select("id, external_ids").or(ors);
      if (error) throw new Error(`mapSleeperPlayerIds: ${error.message}`);
      for (const row of data ?? []) {
        const ext = row.external_ids as Record<string, unknown> | null;
        const sid = ext?.sleeper;
        if (typeof sid === "string" || typeof sid === "number") map.set(String(sid), row.id);
      }
    }
  } catch (err) {
    warn("mapSleeperPlayerIds", err);
    throw err;
  }
  return map;
}

/* -------------------------------------------------------------------------- */
/* Phase 8: market values                                                    */
/* -------------------------------------------------------------------------- */

/**
 * How commonly each of these players is on any stored team, 0 to 1.
 *
 * Read from `player_roster_exposure`, rebuilt by the nightly derived job
 * (migration 0258). A share of TEAMS, which is what favorites compare the
 * manager's own teams against. A missing row is NULL (we cannot say), not 0.
 */
async function fetchRosterExposure(
  admin: Client,
  sleeperIds: string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const ids = Array.from(new Set(sleeperIds.filter((id) => id.length > 0)));
  for (const idChunk of chunk(ids)) {
    const { data, error } = await admin
      .from("player_roster_exposure")
      .select("sleeper_player_id, roster_rate")
      .in("sleeper_player_id", idChunk);
    if (error) throw new Error(`manager-pulse roster exposure: ${error.message}`);
    for (const row of data ?? []) {
      const rate = row.roster_rate == null ? null : Number(row.roster_rate);
      if (rate != null && Number.isFinite(rate)) out.set(row.sleeper_player_id, rate);
    }
  }
  return out;
}

/**
 * The avoid candidates: players rostered in at least `minRate` of LEAGUES, for
 * the latest season up to `seasonTo` with enough leagues counted.
 *
 * Read from `player_roster_rates`. Not the exposure table above: a player sits
 * on one team per league, so a share of teams never passes about one in twelve.
 */
async function fetchWidelyRostered(
  admin: Client,
  seasonTo: number,
  minRate: number,
): Promise<{
  season: number | null;
  players: Array<{ sleeperId: string; playerId: string; rate: number }>;
}> {
  const { data: head, error: headError } = await admin
    .from("player_roster_rates")
    .select("season, leagues_total")
    .lte("season", seasonTo)
    .gte("leagues_total", MIN_RATE_LEAGUES)
    .order("season", { ascending: false })
    .order("sleeper_player_id", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (headError) throw new Error(`manager-pulse roster rates: ${headError.message}`);
  if (!head) return { season: null, players: [] };

  const rows = await fetchAllRows("manager-pulse widely rostered", (from, to) =>
    admin
      .from("player_roster_rates")
      .select("sleeper_player_id, player_id, leagues_rostered, leagues_total")
      .eq("season", head.season)
      .gte("leagues_rostered", Math.ceil(minRate * head.leagues_total))
      .order("sleeper_player_id", { ascending: true })
      .range(from, to),
  );
  const players = rows.flatMap((row) =>
    row.player_id && row.leagues_total > 0
      ? [
          {
            sleeperId: row.sleeper_player_id,
            playerId: row.player_id,
            rate: row.leagues_rostered / row.leagues_total,
          },
        ]
      : [],
  );
  return { season: head.season, players };
}

/**
 * A player's first NFL season, or null when we cannot say. The years of
 * experience fallback can only read late for a retired player, which counts
 * fewer seasons of opportunity, never more.
 */
function firstNflSeason(row: PlayerRow): number | null {
  const rookie = Number(row.rookie_year);
  if (Number.isInteger(rookie) && rookie > 1900) return rookie;
  if (row.draft_year) return row.draft_year;
  if (typeof row.years_experience === "number" && row.years_experience >= 0) {
    return Number(currentNflSeason()) - row.years_experience;
  }
  return null;
}

async function fetchMarketValues(
  admin: Client,
  playerIds: string[],
): Promise<{ dynasty: Map<string, number>; redraft: Map<string, number> }> {
  const dynasty = new Map<string, number>();
  const redraft = new Map<string, number>();
  if (playerIds.length === 0) return { dynasty, redraft };

  try {
    const [{ data: formatRows, error: formatErr }, { data: registryRows, error: registryErr }] =
      await Promise.all([
        admin
          .from("format_configs")
          .select("id, slug")
          .in("slug", [DYNASTY_MARKET_FORMAT_SLUG, REDRAFT_MARKET_FORMAT_SLUG]),
        admin
          .from("source_registry")
          .select(
            "slug, display_name, description, priority, is_default, data_type, supported_format_slugs, update_cadence",
          )
          .eq("is_active", true)
          .order("priority"),
      ]);
    if (formatErr) throw new Error(`fetchMarketValues formats: ${formatErr.message}`);
    if (registryErr) throw new Error(`fetchMarketValues registry: ${registryErr.message}`);

    const formatIdBySlug = new Map((formatRows ?? []).map((r) => [r.slug, r.id]));
    const registry = (registryRows ?? []) as SourceRegistryRow[];

    const dynastyFormatId = formatIdBySlug.get(DYNASTY_MARKET_FORMAT_SLUG) ?? null;
    const redraftFormatId = formatIdBySlug.get(REDRAFT_MARKET_FORMAT_SLUG) ?? null;

    const dynastySource = dynastyFormatId
      ? resolveSourceForFormat(registry, "player_value_history", DYNASTY_MARKET_FORMAT_SLUG, null).source
      : null;
    const redraftSource = redraftFormatId
      ? resolveSourceForFormat(registry, "player_value_history", REDRAFT_MARKET_FORMAT_SLUG, null).source
      : null;

    async function fill(formatId: string | null, source: string | null, target: Map<string, number>) {
      if (!formatId || !source) return;
      const rows = await fetchAllRowsInChunksByKeyset(
        "manager-pulse market values",
        playerIds,
        (idChunk, after, limit) => {
          let q = admin
            .from("player_value_trends")
            .select("id, player_id, current_value")
            .eq("format_config_id", formatId)
            .eq("source", source)
            .in("player_id", idChunk)
            .order("id", { ascending: true })
            .limit(limit);
          if (after !== null) q = q.gt("id", after);
          return q;
        },
        (row) => row.id,
      );
      for (const row of rows) target.set(row.player_id, Number(row.current_value));
    }

    await Promise.all([fill(dynastyFormatId, dynastySource, dynasty), fill(redraftFormatId, redraftSource, redraft)]);
  } catch (err) {
    warn("fetchMarketValues", err);
    throw err;
  }

  return { dynasty, redraft };
}

/* -------------------------------------------------------------------------- */
/* Phase 9: ledgers                                                          */
/* -------------------------------------------------------------------------- */

type LedgerRow = {
  league_id: string;
  season: number;
  sleeper_roster_id: number;
  weeks_graded: number;
  lineup_efficiency: number | null;
  waiver_moves: number;
  waiver_hits: number;
  waiver_faab_spent: number | null;
  waiver_points_started: number;
  waiver_points_on_roster: number;
  wins_left_on_bench: number;
  best_lineup_wins: number;
  best_lineup_losses: number;
  best_lineup_ties: number;
  efficiency_rank: number | null;
  scoring_rank: number | null;
};

async function fetchLedgerRows(admin: Client, leagueRowIds: string[]): Promise<LedgerRow[]> {
  const out: LedgerRow[] = [];
  if (leagueRowIds.length === 0) return out;
  const rows = await fetchAllRowsInChunksByKeyset(
    "manager-pulse ledger cache",
    leagueRowIds,
    (idChunk, after, limit) => {
      let q = admin
        .from("league_manager_ledger_cache")
        .select(
          "id, league_id, season, sleeper_roster_id, weeks_graded, lineup_efficiency, waiver_moves, waiver_hits, waiver_faab_spent, waiver_points_started, waiver_points_on_roster, wins_left_on_bench, best_lineup_wins, best_lineup_losses, best_lineup_ties, efficiency_rank, scoring_rank",
        )
        .in("league_id", idChunk)
        .order("id", { ascending: true })
        .limit(limit);
      if (after !== null) q = q.gt("id", after);
      return q;
    },
    (row) => row.id,
  );
  out.push(...(rows as LedgerRow[]));
  return out;
}

/* -------------------------------------------------------------------------- */
/* Phase 10: matchups, for weekly move shape                                 */
/* -------------------------------------------------------------------------- */

type MatchupRow = {
  league_id: string;
  sleeper_roster_id: number;
  week: number;
  is_final: boolean;
  starter_ids: Json;
};

async function fetchMatchupsForManager(
  admin: Client,
  /** The manager's own roster id in each league. */
  rosterIdByLeagueRowId: Map<string, number>,
): Promise<Map<string, MatchupRow[]>> {
  const out = new Map<string, MatchupRow[]>();
  const leagueRowIds = Array.from(rosterIdByLeagueRowId.keys());
  if (leagueRowIds.length === 0) return out;
  const rows = await fetchAllRowsInChunks(
    "manager-pulse league_matchups",
    leagueRowIds,
    (idChunk, from, to) =>
      admin
        .from("league_matchups")
        .select("id, league_id, sleeper_roster_id, week, is_final, starter_ids")
        .in("league_id", idChunk)
        // Every roster id this manager holds in the chunk. The caller still
        // matches the id to its own league, since roster 3 is theirs in one
        // league and somebody else's in the next.
        .in(
          "sleeper_roster_id",
          Array.from(new Set(idChunk.map((id) => rosterIdByLeagueRowId.get(id) as number))),
        )
        .order("league_id", { ascending: true })
        .order("week", { ascending: true })
        .order("sleeper_roster_id", { ascending: true })
        .range(from, to),
    LARGE_TABLE_CHUNK,
  );
  for (const row of rows as MatchupRow[]) {
    const list = out.get(row.league_id) ?? [];
    list.push(row);
    out.set(row.league_id, list);
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* The entry point                                                           */
/* -------------------------------------------------------------------------- */

export async function loadManagerPulseInput(
  admin: Client,
  params: {
    sleeperUserId: string;
    handle: string;
    avatarUrl: string | null;
    seasonFrom: number;
    seasonTo: number;
    settings: ManagerPulseSettings;
    /** The league-seasons the capture step decided this report covers. */
    leagueSeasons: Array<{
      sleeperLeagueId: string;
      season: number;
      category: ManagerLeagueCategory | null;
      leagueName: string | null;
    }>;
    leagueSeasonsSkipped: number;
  },
): Promise<ManagerPulseInput> {
  const empty: ManagerPulseInput = {
    sleeperUserId: params.sleeperUserId,
    handle: params.handle,
    avatarUrl: params.avatarUrl,
    window: { seasonFrom: params.seasonFrom, seasonTo: params.seasonTo },
    settings: params.settings,
    leagueSeasons: [],
    players: {},
    handles: {},
    drafts: [],
    picks: [],
    pickObservations: [],
    moves: [],
    trades: [],
    ledgers: [],
    weeklyMoves: [],
    avoidPool: [],
    avoidSeason: null,
    everRosteredSleeperIds: [],
    leagueSeasonsSkipped: params.leagueSeasonsSkipped,
  };

  try {
    const requestedSleeperLeagueIds = Array.from(
      new Set(params.leagueSeasons.map((l) => l.sleeperLeagueId)),
    );
    if (requestedSleeperLeagueIds.length === 0) return empty;

    // Phase 0 + 1: which leagues do we hold, and who owns which roster.
    const leagueRows = await fetchLeagueRows(admin, requestedSleeperLeagueIds);
    const leagueRowIds = Array.from(leagueRows.values()).map((r) => r.id);
    const rostersByLeagueRowId = await fetchRosters(admin, leagueRowIds);

    const { leagueSeasons, leagueRowIdToSeason } = buildLeagueSeasons(
      params.leagueSeasons,
      leagueRows,
      rostersByLeagueRowId,
      params.sleeperUserId,
    );
    if (leagueSeasons.length === 0) {
      return { ...empty, leagueSeasons: [] };
    }

    const keptLeagueRowIds = Array.from(leagueRowIdToSeason.keys());

    // Phase 2: league users, for handles and trade-grading side labels.
    const leagueUsersByLeagueRowId = await fetchLeagueUsers(admin, keptLeagueRowIds);

    // Phase 3: drafts, ledgers, transactions, matchups. Independent reads.
    const [draftRows, ledgerRows, transactionRows, matchupsByLeagueRowId] = await Promise.all([
      fetchDrafts(admin, keptLeagueRowIds),
      fetchLedgerRows(admin, keptLeagueRowIds),
      fetchTransactions(admin, keptLeagueRowIds),
      fetchMatchupsForManager(
        admin,
        new Map(
          Array.from(leagueRowIdToSeason).flatMap(([id, s]) =>
            s.rosterId === null ? [] : [[id, s.rosterId] as const],
          ),
        ),
      ),
    ]);

    const draftIds = draftRows.map((d) => d.sleeper_draft_id);
    const selectionRows = await fetchSelections(admin, draftIds);

    // Selections grouped by draft, for totalPicks and pool detection.
    const selectionsByDraft = new Map<string, SelectionRow[]>();
    for (const row of selectionRows) {
      const list = selectionsByDraft.get(row.sleeper_draft_id) ?? [];
      list.push(row);
      selectionsByDraft.set(row.sleeper_draft_id, list);
    }

    // ---------------------------------------------------------------------
    // Drafts
    // ---------------------------------------------------------------------
    const drafts: ManagerDraftFacts[] = [];
    for (const d of draftRows) {
      const season = leagueRowIdToSeason.get(d.league_id);
      if (!season) continue;
      const settings = (d.settings ?? {}) as Record<string, unknown>;
      const metadata = (d.metadata ?? {}) as { start_time?: unknown; last_picked?: unknown };
      const rounds = numberOrNull(settings.rounds);
      const teams = numberOrNull(settings.teams) ?? season.teamCount;
      const pickTimerSeconds = numberOrNull(settings.pick_timer);

      const startedAtMs = d.start_time
        ? Date.parse(d.start_time)
        : numberOrNull(metadata.start_time);
      const lastPickedAtMs = numberOrNull(metadata.last_picked);

      const selections = selectionsByDraft.get(d.sleeper_draft_id) ?? [];
      const totalPicks = selections.length;
      const capturedPool = selections.find((s) => s.player_pool)?.player_pool ?? null;

      // Whether this is a startup draft is a dynasty-only question. A
      // redraft/keeper draft is definitively not a startup. Within dynasty,
      // classifyDraftPool (lib/startup-draft.ts, shared with On The Clock and
      // the trade grader) needs a "dynasty"-prefixed formatSlug string to
      // gate on and, absent captured evidence, a real round count; we pass a
      // synthetic "dynasty" marker rather than the league's exact supported
      // format slug because the function only ever checks the "dynasty"
      // prefix, and a league whose exact scoring format FF Beacon does not
      // carry must not be misclassified as "cannot tell dynasty" as a result.
      const isDynastyLens = season.category === "dynasty" || season.category === "best-ball-dynasty";
      let isStartup: boolean | null = null;
      if (!isDynastyLens) {
        isStartup = false;
      } else if (capturedPool || (Number.isFinite(rounds) && (rounds ?? 0) > 0)) {
        isStartup =
          classifyDraftPool({ formatSlug: "dynasty", rounds: rounds ?? 0, capturedPool }) === "startup";
      }

      drafts.push({
        sleeperDraftId: d.sleeper_draft_id,
        sleeperLeagueId: season.sleeperLeagueId,
        season: season.season,
        category: season.category,
        draftType: d.type,
        rounds,
        teams,
        pickTimerSeconds,
        startedAtMs: Number.isFinite(startedAtMs) ? (startedAtMs as number) : null,
        lastPickedAtMs,
        totalPicks,
        isStartup,
        grade: null, // both filled below, once the picks and room ADP are loaded
        adpScore: null,
      });
    }

    // ---------------------------------------------------------------------
    // Picks (this manager's own selections only)
    // ---------------------------------------------------------------------
    const draftToLeagueRowId = new Map(draftRows.map((d) => [d.sleeper_draft_id, d.league_id]));
    const picks: ManagerDraftPick[] = [];
    const distinctFormatSlugs = new Set<string>();
    const distinctSeasons = new Set<number>();
    const pickPlayerIds = new Set<string>();

    // Everyone this manager is known to have had, by Sleeper id, for the avoid
    // list. Starts with the stored rosters, so a player held all along (never
    // drafted or claimed in the window) still counts.
    const everRostered = new Set<string>();
    /** League rows where something shows the manager had at least one player. */
    const leagueRowsWithPlayers = new Set<string>();
    /** The manager's stored roster in each league-season, by Sleeper id. */
    const storedRosterBySeason: Array<{ season: ManagerLeagueSeason; sleeperIds: string[] }> = [];
    for (const [leagueRowId, season] of leagueRowIdToSeason) {
      const roster = (rostersByLeagueRowId.get(leagueRowId) ?? []).find(
        (r) => r.sleeper_roster_id === season.rosterId,
      );
      if (!roster) continue;
      const held = new Set<string>();
      for (const ids of [roster.player_ids, roster.reserve_ids, roster.taxi_ids]) {
        for (const sid of asStringArray(ids)) {
          everRostered.add(sid);
          if (sid === "" || sid === "0") continue;
          leagueRowsWithPlayers.add(leagueRowId);
          held.add(sid);
        }
      }
      storedRosterBySeason.push({ season, sleeperIds: Array.from(held) });
    }

    for (const row of selectionRows) {
      const leagueRowId = draftToLeagueRowId.get(row.sleeper_draft_id);
      const season = leagueRowId ? leagueRowIdToSeason.get(leagueRowId) : undefined;
      if (!season) continue;
      if (row.roster_id !== season.rosterId) continue; // Only this manager's own picks.

      const formatSlug =
        row.format_slug ??
        (() => {
          const leagueRow = leagueRows.get(season.sleeperLeagueId);
          if (!leagueRow) return null;
          const raw = leagueRow.metadata as unknown as SleeperLeague;
          return mapToFormatSlug(deriveLeagueFormat(raw));
        })();

      if (formatSlug) distinctFormatSlugs.add(formatSlug);
      distinctSeasons.add(season.season);
      if (row.player_id) pickPlayerIds.add(row.player_id);
      if (row.sleeper_player_id) everRostered.add(row.sleeper_player_id);
      if (row.player_id || row.sleeper_player_id) leagueRowsWithPlayers.add(season.leagueId!);

      picks.push({
        sleeperDraftId: row.sleeper_draft_id,
        sleeperLeagueId: season.sleeperLeagueId,
        season: season.season,
        category: season.category,
        pickNo: Number(row.pick_no),
        round: row.round,
        playerId: row.player_id,
        sleeperPlayerId: row.sleeper_player_id,
        isKeeper: Boolean(row.is_keeper),
        // marketAdp filled below, once distinct format slugs/seasons are known.
        marketAdp: null,
        wasRookie: null, // filled below once players are loaded
      });
    }

    // ---------------------------------------------------------------------
    // Transactions: moves and trades, per league-season
    // ---------------------------------------------------------------------
    const transactionsByLeagueRowId = new Map<string, TransactionRow[]>();
    for (const row of transactionRows) {
      const list = transactionsByLeagueRowId.get(row.league_id) ?? [];
      list.push(row);
      transactionsByLeagueRowId.set(row.league_id, list);
    }

    // Collect every Sleeper player id referenced in adds/drops across every
    // transaction that touches this manager, across every league-season, so
    // the mapping query runs once for the whole report.
    // The stored rosters are mapped with them, for the count of league-seasons
    // a player was rostered in.
    const sleeperIdsToMap = new Set<string>(storedRosterBySeason.flatMap((r) => r.sleeperIds));
    const relevantTransactionsByLeagueRowId = new Map<string, TransactionRow[]>();
    for (const [leagueRowId, rows] of transactionsByLeagueRowId) {
      const season = leagueRowIdToSeason.get(leagueRowId);
      if (!season || season.rosterId === null) continue;
      const relevant = rows.filter((r) => touchesRoster(r, season.rosterId as number));
      if (relevant.length === 0) continue;
      relevantTransactionsByLeagueRowId.set(leagueRowId, relevant);
      for (const row of relevant) {
        for (const [sid, rid] of [
          ...Object.entries(rosterMap(row.adds)),
          ...Object.entries(rosterMap(row.drops)),
        ]) {
          sleeperIdsToMap.add(sid);
          if (rid !== season.rosterId) continue;
          everRostered.add(sid);
          leagueRowsWithPlayers.add(leagueRowId);
        }
      }
    }

    for (const [leagueRowId, season] of leagueRowIdToSeason) {
      season.hasPlayers = leagueRowsWithPlayers.has(leagueRowId);
    }

    const sleeperToPlayerId = await mapSleeperPlayerIds(admin, Array.from(sleeperIdsToMap));
    const rosteredPlayers: ManagerRosteredPlayers[] = storedRosterBySeason.map(
      ({ season, sleeperIds }) => ({
        sleeperLeagueId: season.sleeperLeagueId,
        season: season.season,
        playerIds: sleeperIds.flatMap((sid) => sleeperToPlayerId.get(sid) ?? []),
      }),
    );

    const moves: ManagerMove[] = [];
    const trades: ManagerTrade[] = [];
    const handles: Record<string, string> = {};
    let unmappedMoveCount = 0;

    /**
     * Grading runs a few leagues at a time, not one after another.
     *
     * `analyzeLeagueTrades` is a dozen or so queries per league-season, and it
     * deliberately resolves format and values once per league, so it cannot be
     * collapsed into a single call. Run strictly in series across 40 league-
     * seasons that is a few hundred sequential round trips: several seconds of
     * pure latency on the critical path of a page whose whole design goal is to
     * paint quickly. A few at a time keeps concurrency well inside what the
     * connection pool absorbs while cutting most of that wall clock.
     *
     * Each task returns its OWN arrays, concatenated afterwards in the original
     * league order. Pushing into shared arrays from concurrent tasks would be
     * safe in a single-threaded runtime, but the output order would then depend
     * on which query happened to finish first, and a report that reorders
     * itself between two identical runs is a report nobody can diff.
     */
    type LeagueGradeResult = {
      moves: ManagerMove[];
      trades: ManagerTrade[];
      handles: Record<string, string>;
      unmapped: number;
    };
    const noLeagueResult: LeagueGradeResult = { moves: [], trades: [], handles: {}, unmapped: 0 };

    /** League-seasons whose trades could not be read or graded this time. */
    let tradeLoadFailures = 0;

    const gradedByLeague = await mapLimit(
      Array.from(relevantTransactionsByLeagueRowId),
      TRADE_GRADE_CONCURRENCY,
      async ([leagueRowId, relevant]): Promise<LeagueGradeResult> => {
        const localMoves: ManagerMove[] = [];
        const localTrades: ManagerTrade[] = [];
        const localHandles: Record<string, string> = {};
        let localUnmapped = 0;
        /** This league's work so far, for the early returns below. */
        const done = (): LeagueGradeResult => ({
          moves: localMoves,
          trades: localTrades,
          handles: localHandles,
          unmapped: localUnmapped,
        });
        const season = leagueRowIdToSeason.get(leagueRowId);
        if (!season || season.rosterId === null) return noLeagueResult;
        const rosterId = season.rosterId;

        // Build moves (every kind, including trades, for the raw activity log).
        for (const row of relevant) {
          const adds = rosterMap(row.adds);
          const drops = rosterMap(row.drops);
          const added: string[] = [];
          const dropped: string[] = [];
          for (const [sid, rid] of Object.entries(adds)) {
            if (rid !== rosterId) continue;
            const pid = sleeperToPlayerId.get(sid);
            if (pid) added.push(pid);
            else localUnmapped += 1;
          }
          for (const [sid, rid] of Object.entries(drops)) {
            if (rid !== rosterId) continue;
            const pid = sleeperToPlayerId.get(sid);
            if (pid) dropped.push(pid);
            else localUnmapped += 1;
          }
          const faabSpent =
            row.type === "waiver" && row.waiver_bid != null ? numberOrNull(row.waiver_bid) : null;

          localMoves.push({
            sleeperTransactionId: row.sleeper_transaction_id,
            sleeperLeagueId: season.sleeperLeagueId,
            season: row.season ?? season.season,
            week: row.week,
            category: season.category,
            kind: mapMoveKind(row.type),
            createdAtMs: row.created_at_sleeper ? Date.parse(row.created_at_sleeper) : null,
            addedPlayerIds: added,
            droppedPlayerIds: dropped,
            faabSpent,
            faabBudget: season.faabBudget,
          });
        }

        // Grade this league-season's trades through Signal Check, ONE CALL.
        const tradeRows = relevant.filter((r) => r.type === "trade");
        if (tradeRows.length === 0) return done();

        const leagueRow = leagueRows.get(season.sleeperLeagueId);
        if (!leagueRow) return done();
        const sleeperLeague = leagueRow.metadata as unknown as SleeperLeague;
        const usersMap = leagueUsersByLeagueRowId.get(leagueRowId) ?? new Map<string, string>();
        const rostersHere = rostersByLeagueRowId.get(leagueRowId) ?? [];
        const ownerByRoster = new Map(rostersHere.map((r) => [r.sleeper_roster_id, r]));
        const rosterLabels: Record<number, string> = {};
        for (const r of rostersHere) {
          const owner = r.owner_user_id ? usersMap.get(r.owner_user_id) : null;
          rosterLabels[r.sleeper_roster_id] = owner ?? `Roster ${r.sleeper_roster_id}`;
        }

        // A failed read is not "no value": this league's trades are left out
        // and counted, so the report says so and is rebuilt soon. One league
        // must not sink the whole run.
        let analysis: Awaited<ReturnType<typeof analyzeLeagueTrades>>;
        try {
          analysis = await analyzeLeagueTrades(admin, {
            sleeperLeague,
            leagueRowId,
            rosterLabels,
            throwOnReadError: true,
            trades: tradeRows.map<LeagueTradeInput>((r) => ({
              sleeperTransactionId: r.sleeper_transaction_id,
              adds: rosterMap(r.adds),
              draftPicks: normalizePicks(r.draft_picks),
              createdAtSleeper: r.created_at_sleeper,
            })),
          });
        } catch (err) {
          warn(`trade grading for league ${season.sleeperLeagueId}`, err);
          tradeLoadFailures += 1;
          return done();
        }

        for (const row of tradeRows) {
          const adds = rosterMap(row.adds);
          const drops = rosterMap(row.drops);
          const normalizedPicks = normalizePicks(row.draft_picks);
          const order = tradeRosterOrder(adds, normalizedPicks);
          const managerSide: SideKey | null =
            order.length === 2 ? (order[0] === rosterId ? "a" : order[1] === rosterId ? "b" : null) : null;

          // Given up is what left this roster, whoever took it, so a trade of
          // three or more teams counts both sides.
          const incomingPlayerIds: string[] = [];
          const outgoingPlayerIds: string[] = [];
          for (const [sid, rid] of Object.entries(adds)) {
            const pid = sleeperToPlayerId.get(sid);
            if (!pid) continue;
            if (rid === rosterId) incomingPlayerIds.push(pid);
          }
          for (const [sid, rid] of Object.entries(drops)) {
            const pid = sleeperToPlayerId.get(sid);
            if (pid && rid === rosterId) outgoingPlayerIds.push(pid);
          }
          // The round on each side, for the pick-flow chart. A pick whose
          // round Sleeper did not publish is still counted below; it just
          // contributes no round, rather than being guessed at as a first.
          const pickRound = (p: TradedPickEntry): number | null => {
            const round = Number(p.round);
            return Number.isFinite(round) && round > 0 ? Math.trunc(round) : null;
          };
          const incomingPickRounds = normalizedPicks
            .filter((p) => Number(p.owner_id) === rosterId)
            .map(pickRound)
            .filter((r): r is number => r !== null);
          const outgoingPickRounds = normalizedPicks
            .filter((p) => Number(p.previous_owner_id) === rosterId)
            .map(pickRound)
            .filter((r): r is number => r !== null);

          const incomingPickCount = normalizedPicks.filter((p) => Number(p.owner_id) === rosterId).length;
          const outgoingPickCount = normalizedPicks.filter(
            (p) => Number(p.previous_owner_id) === rosterId,
          ).length;

          // Every other team in the trade is a partner, named where we can.
          const otherRosterIds = new Set<number>([
            ...asNumberArray(row.roster_ids),
            ...Object.values(adds),
            ...Object.values(drops),
            ...normalizedPicks
              .flatMap((p) => [p.owner_id, p.previous_owner_id])
              .filter((id) => id !== null && id !== undefined)
              .map(Number),
          ]);
          otherRosterIds.delete(rosterId);
          const counterpartyUserIds = Array.from(
            new Set(
              Array.from(otherRosterIds).flatMap((id) => ownerByRoster.get(id)?.owner_user_id ?? []),
            ),
          );
          for (const userId of counterpartyUserIds) {
            const name = usersMap.get(userId);
            if (name) localHandles[userId] = name;
          }

          const graded = managerSide ? analysis?.results.get(row.sleeper_transaction_id) : undefined;
          let marginPct: number | null = null;
          let verdictLabel: string | null = null;
          let valueIn: number | null = null;
          let valueOut: number | null = null;
          let hasUnpricedPick = false;

          // A trade with no verdict (one side only defensive players, which no
          // value source prices, plan R-19) stays ungraded: marginPct null.
          // Bucketing it as a clear win or loss on zeros was the defect.
          if (graded && managerSide && graded.view.graded !== false) {
            const view = graded.view;
            const otherSide: SideKey = managerSide === "a" ? "b" : "a";
            marginPct =
              view.winnerSide === null ? 0 : view.winnerSide === managerSide ? view.marginPct : -view.marginPct;
            verdictLabel = view.verdictLabel;
            const mySide = view.sides.find((s) => s.side === managerSide) ?? null;
            const theirSide = view.sides.find((s) => s.side === otherSide) ?? null;
            valueIn = mySide?.total ?? null;
            valueOut = theirSide?.total ?? null;

            // Precise check: any PICK-kind asset priced with no value, on either
            // side. Broader flags (hasBlendedPicks / hasEstimatedPicks) mean the
            // pick was priced but only approximately, which is not "unpriced";
            // only a true noValue pick asset earns the flag.
            for (const side of ["a", "b"] as SideKey[]) {
              const meta = graded.assetMeta[side] ?? [];
              const assets = view.sides.find((s) => s.side === side)?.assets ?? [];
              for (let i = 0; i < meta.length; i += 1) {
                if (meta[i]?.kind === "pick" && assets[i]?.noValue) hasUnpricedPick = true;
              }
            }
          }

          localTrades.push({
            sleeperTransactionId: row.sleeper_transaction_id,
            sleeperLeagueId: season.sleeperLeagueId,
            season: row.season ?? season.season,
            week: row.week,
            category: season.category,
            createdAtMs: row.created_at_sleeper ? Date.parse(row.created_at_sleeper) : null,
            counterpartyUserIds,
            incomingPlayerIds,
            outgoingPlayerIds,
            incomingPickCount,
            outgoingPickCount,
            incomingPickRounds,
            outgoingPickRounds,
            marginPct,
            verdictLabel,
            valueIn,
            valueOut,
            hasUnpricedPick,
          });
        }
        return done();
      },
    );

    for (const result of gradedByLeague) {
      moves.push(...result.moves);
      trades.push(...result.trades);
      Object.assign(handles, result.handles);
      unmappedMoveCount += result.unmapped;
    }


    // ---------------------------------------------------------------------
    // Players: union of ids referenced by picks, moves, and trades.
    // ---------------------------------------------------------------------
    const playerIdSet = new Set<string>(pickPlayerIds);
    for (const pid of sleeperToPlayerId.values()) playerIdSet.add(pid);
    const playerIds = Array.from(playerIdSet);

    const playerRows = await fetchPlayers(admin, playerIds);
    const { dynasty: dynastyValues, redraft: redraftValues } = await fetchMarketValues(admin, playerIds);

    // Sleeper ids first, because player_roster_exposure is keyed by the id
    // Sleeper puts inside rosters.player_ids, not by our own player id.
    const sleeperIdByPlayer = new Map<string, string>();
    for (const [id, row] of playerRows) {
      const ext = (row.external_ids ?? {}) as Record<string, unknown>;
      const sid =
        typeof ext.sleeper === "string" || typeof ext.sleeper === "number"
          ? String(ext.sleeper)
          : null;
      if (sid) sleeperIdByPlayer.set(id, sid);
    }
    const rosterExposure = await fetchRosterExposure(
      admin,
      Array.from(sleeperIdByPlayer.values()),
    );

    // Avoid candidates, from the whole site rather than from this manager's
    // own players, minus anyone they are known to have had.
    const widely = await fetchWidelyRostered(
      admin,
      params.seasonTo,
      params.settings.samples.minAvoidRosterRate,
    );
    const unseen = widely.players.filter((w) => !everRostered.has(w.sleeperId));
    const candidateRows = await fetchPlayers(
      admin,
      unseen.map((w) => w.playerId),
    );
    const avoidPool: ManagerAvoidCandidate[] = [];
    for (const { playerId, sleeperId, rate } of unseen) {
      const row = candidateRows.get(playerId);
      if (!row) continue;
      avoidPool.push({
        playerId,
        sleeperId,
        name: row.full_name ?? `${row.first_name} ${row.last_name}`.trim(),
        position: readManagerPosition(row.position),
        age: ageFromBirthDate(row.birth_date),
        marketValue: { dynasty: null, redraft: null },
        leagueWideRosterRate: rate,
        firstNflSeason: firstNflSeason(row),
      });
    }

    const players: Record<string, ManagerPlayerFacts> = {};
    for (const [id, row] of playerRows) {
      const ext = (row.external_ids ?? {}) as Record<string, unknown>;
      const sleeperId = typeof ext.sleeper === "string" || typeof ext.sleeper === "number" ? String(ext.sleeper) : null;
      players[id] = {
        playerId: id,
        sleeperId,
        name: row.full_name ?? `${row.first_name} ${row.last_name}`.trim(),
        position: readManagerPosition(row.position),
        age: ageFromBirthDate(row.birth_date),
        marketValue: {
          dynasty: dynastyValues.get(id) ?? null,
          redraft: redraftValues.get(id) ?? null,
        },
        // From the pre-calculated player_roster_exposure table. Null when he
        // has no row, which is "we cannot say how common he is".
        leagueWideRosterRate:
          sleeperId != null ? (rosterExposure.get(sleeperId) ?? null) : null,
      };
    }

    // Backfill wasRookie now that players are loaded.
    for (const pick of picks) {
      if (!pick.playerId) continue;
      const player = playerRows.get(pick.playerId);
      pick.wasRookie = player && player.draft_year != null ? player.draft_year === pick.season : null;
    }

    // Finished drafts this manager picked in. Each gets On The Clock's stored
    // grade if it has one, and an ADP score either way.
    const pickedDraftIds = new Set(picks.map((p) => p.sleeperDraftId));
    const completeDraftIds = new Set(
      draftRows.filter((d) => d.status === "complete").map((d) => d.sleeper_draft_id),
    );
    const finishedDrafts = drafts.filter(
      (d) => pickedDraftIds.has(d.sleeperDraftId) && completeDraftIds.has(d.sleeperDraftId),
    );
    const storedGrades = await fetchStoredDraftGrades(
      admin,
      finishedDrafts.map((d) => d.sleeperDraftId),
    );
    const roomsToScore: ManagerDraftFacts[] = [];
    const seasonByLeague = new Map(
      leagueSeasons.map((s) => [`${s.sleeperLeagueId}|${s.season}`, s]),
    );
    const seasonOf = (draft: ManagerDraftFacts) =>
      seasonByLeague.get(`${draft.sleeperLeagueId}|${draft.season}`);
    for (const draft of finishedDrafts) {
      const rosterId = seasonOf(draft)?.rosterId ?? null;
      if (rosterId === null) continue;
      draft.grade = storedGradeFor(storedGrades.get(draft.sleeperDraftId), rosterId);
      if (isAdpEligibleDraftType(draft.draftType)) roomsToScore.push(draft);
    }

    // Backfill marketAdp now that distinct format slugs/seasons are known. The
    // rooms to score need the ADP of everyone taken in them.
    const adpPlayerIds = new Set(pickPlayerIds);
    for (const draft of roomsToScore) {
      for (const row of selectionsByDraft.get(draft.sleeperDraftId) ?? []) {
        if (row.player_id) adpPlayerIds.add(row.player_id);
        if (row.format_slug) distinctFormatSlugs.add(row.format_slug);
      }
    }
    const marketAdpMap = await fetchMarketAdp(
      admin,
      Array.from(adpPlayerIds),
      Array.from(distinctFormatSlugs),
      Array.from(distinctSeasons),
    );
    for (const draft of roomsToScore) {
      const season = seasonOf(draft);
      if (!season || season.rosterId === null) continue;
      const selections = selectionsByDraft.get(draft.sleeperDraftId) ?? [];
      const room = selections.map((row) => {
        const market = marketAdpMap.get(
          `${row.format_slug}|${row.player_pool}|${draft.season}|${row.player_id}`,
        );
        return {
          rosterId: row.roster_id,
          pickNo: Number(row.pick_no),
          isKeeper: Boolean(row.is_keeper),
          playerPool: row.player_pool,
          adp: market && market.picksSampled >= MIN_PICKS_FOR_ROOM_ADP ? market.adp : null,
        };
      });
      draft.adpScore = adpScoreFromRoom(
        room,
        {
          draftType: draft.draftType,
          teams: draft.teams,
          formatSlug: selections.find((row) => row.format_slug)?.format_slug ?? null,
          rosterPositions: season.rosterPositions,
          bestBall: season.category.startsWith("best-ball"),
        },
        season.rosterId,
      );
    }
    const selectionByDraftAndPick = new Map(
      selectionRows.map((s) => [`${s.sleeper_draft_id}|${s.pick_no}`, s]),
    );
    for (const pick of picks) {
      if (!pick.playerId) continue;
      const row = selectionByDraftAndPick.get(`${pick.sleeperDraftId}|${pick.pickNo}`);
      const formatSlug = row?.format_slug;
      const pool = row?.player_pool;
      if (!formatSlug || !pool) continue;
      const key = `${formatSlug}|${pool}|${pick.season}|${pick.playerId}`;
      pick.marketAdp = marketAdpMap.get(key)?.adp ?? null;
    }

    // ---------------------------------------------------------------------
    // Ledgers
    // ---------------------------------------------------------------------
    const ledgers: ManagerLedgerFacts[] = [];
    for (const row of ledgerRows) {
      const season = leagueRowIdToSeason.get(row.league_id);
      if (!season || season.rosterId !== row.sleeper_roster_id) continue;
      ledgers.push({
        sleeperLeagueId: season.sleeperLeagueId,
        season: season.season,
        category: season.category,
        weeksGraded: Number(row.weeks_graded) || 0,
        lineupEfficiency: row.lineup_efficiency,
        waiverMoves: row.waiver_moves,
        waiverHits: row.waiver_hits,
        waiverFaabSpent: row.waiver_faab_spent,
        waiverPointsStarted: row.waiver_points_started,
        waiverPointsOnRoster: row.waiver_points_on_roster,
        winsLeftOnBench: row.wins_left_on_bench,
        bestLineupWins: row.best_lineup_wins,
        bestLineupLosses: row.best_lineup_losses,
        bestLineupTies: row.best_lineup_ties,
        efficiencyRank: row.efficiency_rank,
        scoringRank: row.scoring_rank,
      });
    }

    // ---------------------------------------------------------------------
    // Weekly moves
    // ---------------------------------------------------------------------
    const weeklyMoves: ManagerWeeklyMoves[] = [];
    for (const season of leagueSeasons) {
      if (season.rosterId === null || !season.leagueId) continue;
      const movesByWeek: Record<number, number> = {};
      for (const move of moves) {
        if (move.sleeperLeagueId !== season.sleeperLeagueId || move.season !== season.season) continue;
        if (move.week === null) continue;
        movesByWeek[move.week] = (movesByWeek[move.week] ?? 0) + 1;
      }

      const matchupRows = matchupsByLeagueRowId.get(season.leagueId) ?? [];
      const managerRows = matchupRows.filter((r) => r.sleeper_roster_id === season.rosterId);
      let lastWeekPlayed: number | null = null;
      let weeksWithIncompleteLineup = 0;
      for (const row of managerRows) {
        if (row.is_final && (lastWeekPlayed === null || row.week > lastWeekPlayed)) {
          lastWeekPlayed = row.week;
        }
        // An empty spot in a week still to be played is not a decision yet.
        if (row.is_final && asStringArray(row.starter_ids).includes("0")) weeksWithIncompleteLineup += 1;
      }

      weeklyMoves.push({
        sleeperLeagueId: season.sleeperLeagueId,
        season: season.season,
        category: season.category,
        isComplete: season.isComplete,
        movesByWeek,
        lastWeekPlayed,
        weeksWithIncompleteLineup,
      });
    }

    if (unmappedMoveCount > 0) {
      console.warn(
        `[manager-pulse/load] ${unmappedMoveCount} added/dropped player ids for ${params.handle} could not be mapped to a player and were dropped from the moves log`,
      );
    }

    return {
      sleeperUserId: params.sleeperUserId,
      handle: params.handle,
      avatarUrl: params.avatarUrl,
      window: { seasonFrom: params.seasonFrom, seasonTo: params.seasonTo },
      settings: params.settings,
      leagueSeasons,
      players,
      avoidPool,
      avoidSeason: widely.season,
      everRosteredSleeperIds: Array.from(everRostered),
      rosteredPlayers,
      handles,
      drafts,
      picks,
      pickObservations: await fetchPickObservations(admin, draftIds),
      moves,
      trades,
      ledgers,
      weeklyMoves,
      leagueSeasonsSkipped: params.leagueSeasonsSkipped,
      leagueSeasonsTradesFailed: tradeLoadFailures,
    };
  } catch (err) {
    // A report built from partial rows would be cached as complete. Throw so
    // the caller closes the run as an error (finalize) or keeps the previous
    // live report (live-report).
    warn("loadManagerPulseInput", err);
    throw err;
  }
}
