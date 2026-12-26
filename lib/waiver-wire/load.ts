/**
 * Every read the waiver board makes, and nothing else.
 *
 * The pure half of this feature is `opportunity.ts`, `reasons.ts`, `bid.ts` and
 * `weeks.ts`. This file fetches and assembles; it makes no modeling decision
 * of its own.
 *
 * NO SLEEPER REQUEST EVER. This is a public, indexable, unauthenticated page,
 * and an external fetch on its critical path is an outage waiting for a
 * Tuesday. Everything it needs is already stored by a sync that runs on its own
 * schedule: rankings, value trends, weekly projections, stats, and the roster
 * rates migration 0292 builds. "What week is it" comes from
 * `lib/start-sit/clock.ts`, which answers the same question from the same
 * tables without leaving the database.
 *
 * NO RAW PROJECTION COLUMN. Points come through
 * `lib/projections/read.ts loadAdjustedProjections`, which resolves the engine,
 * applies the matchup and reliability adjustments, and reports which source it
 * used. `lib/projections/raw-column-guard.test.ts` fails the suite if anything
 * here reaches for `projected_pts_*` directly, and it is right to.
 *
 * WHO CAN PLAY. For the live week and later, a player is on the board and the
 * most-claimed list only with a projection above zero for that week. That leaves
 * out anyone suspended, out, on reserve, on a bye or without a team, whatever
 * his status says, and each week is judged by its own projections. A past week
 * hides nobody and carries no injury status, because a status is today's.
 *
 * A PAST WEEK shows the board saved before its games (./saved-boards.ts) when
 * there is one. Without one it is rebuilt, and the rankings, values and roster
 * rates on it are today's, which the page says.
 *
 * THE READ IS FOUR WAVES AND THE SHAPE IS DELIBERATE:
 *
 *   1. The clock, the format row, the source registry and the settings, all
 *      independent of each other.
 *   2. The ranked universe and the season's roster rates, then, for the live
 *      week and later, the week's projections for that universe. These decide
 *      WHO is on the board, and nothing downstream can start without them.
 *   3. The shortlist's recent stat lines, and for a past week the projections
 *      for the shortlist plus the depth needed to find replacement level.
 *   4. Assembly, which is arithmetic.
 *
 * CACHING. The whole board is memoized per (season, week, format, source,
 * projection engine, settings fingerprint). It is identical for every visitor
 * on that key and the data behind it moves at most nightly, so the
 * Tuesday-morning crowd shares one computation. The projection engine is
 * resolved outside the cached function and carried in its key for the same
 * reason every other surface does: a flip that took an hour to show up would
 * be worse than no flip. The week's schedule is read outside it too and is in the
 * key, so a board built while the schedule was unreadable is not served once it
 * can be read again.
 */

import "server-only";
import { unstable_cache } from "next/cache";
import { createAdminClient, createCachedReadClient } from "@/lib/supabase/server";
import { fetchAllRows, fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import { CACHE_TAGS, CACHE_TTL } from "@/lib/cache-tags";
import { resolveSeasonClock } from "@/lib/start-sit/clock";
import { MIN_COMPLETE_SLATE_TEAMS } from "@/lib/start-sit/load";
import { loadAdjustedProjections } from "@/lib/projections/read";
import { resolveProjectionSourceForWindow } from "@/lib/projections/source";
import { loadPowerPulseSettings, type PowerPulseSettings } from "@/lib/power-pulse/settings";
import { fingerprint } from "@/lib/league-activity/diff";
import { projectionSourceDisplay } from "@/lib/projections/source-constants";
import { closestScoringBase, scoringSettingsForFormat } from "@/lib/league-scoring";
import { loadRankedUniverseCached, type RankedUniverseEntry } from "@/lib/faab/player-list";
import { replacementRankFor } from "@/lib/faab/manual";
import type { FaabSettings } from "@/lib/faab/types";
import { loadPriorCellsCached } from "@/lib/faab/priors-read";
import { claimWindowFor, loadClaimMarketCached, loadClaimMarketFresh } from "./claim-market";
import { buildOpportunity, opportunitySwing, type StatLine } from "./opportunity";
import { resolveOpponent, type WeekSlate } from "./opponent";
import { boardScore, buildReason } from "./reasons";
import { loadWeekSlateCached } from "./slate";
import { readSavedBoard } from "./saved-boards";
import {
  AVAILABILITY_CEILING_PCT,
  STANDARD_LEAGUE,
  boardBid,
  marketNameFor,
  priorLeagueKind,
  replacementPoints,
} from "./bid";
import {
  BOARD_POSITIONS,
  type BoardEmptyReason,
  type BoardPosition,
  type BoardRow,
  type ClaimMarket,
  type HotClaim,
  type RosterRate,
  type WaiverBoard,
} from "./types";

/**
 * How many candidates we take the trouble to price.
 *
 * The ranked universe is up to 2,000 players and most of them are rostered
 * everywhere or have no NFL job. Reading stat lines and values for all of them
 * would be paying for answers nobody reads. 160 is comfortably past the depth any
 * board displays.
 */
const CANDIDATE_LIMIT = 160;

/**
 * How deep the position curve goes.
 *
 * Replacement level for a running back in a twelve-team league sits around the
 * 34th best, so the curve has to see at least that far at every position. The
 * top 320 overall covers it several times over at every position Sleeper
 * projects, and it is the same set for every board so it costs one read.
 */
const CURVE_DEPTH = 320;

/** The most-claimed list: how long, and how many auctions before a name is on it. */
const HOT_CLAIM_LIMIT = 10;
const HOT_CLAIM_MIN_AUCTIONS = 5;

/** How many weeks of stat lines the opportunity read looks back over. */
const OPPORTUNITY_LOOKBACK = 6;

type FormatRow = {
  id: string;
  slug: string;
  display_name: string;
  scoring_type: string | null;
  te_premium_bonus: number | null;
  league_type: string | null;
  is_superflex: boolean | null;
};

type RosterRateRow = {
  sleeper_player_id: string;
  player_id: string | null;
  leagues_rostered: number;
  leagues_total: number;
  dynasty_rostered: number;
  dynasty_total: number;
  redraft_rostered: number;
  redraft_total: number;
  computed_at: string;
  /** Absent until migration 0409 is applied; null means no age limit. */
  window_days?: number | null;
};

function pct(part: number, whole: number): number | null {
  if (!Number.isFinite(whole) || whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 10;
}

function toRosterRate(row: RosterRateRow): RosterRate {
  return {
    rostered: row.leagues_rostered,
    total: row.leagues_total,
    pct: pct(row.leagues_rostered, row.leagues_total),
    dynastyRostered: row.dynasty_rostered,
    dynastyTotal: row.dynasty_total,
    dynastyPct: pct(row.dynasty_rostered, row.dynasty_total),
    redraftRostered: row.redraft_rostered,
    redraftTotal: row.redraft_total,
    redraftPct: pct(row.redraft_rostered, row.redraft_total),
  };
}

function isBoardPosition(value: string): value is BoardPosition {
  return (BOARD_POSITIONS as readonly string[]).includes(value);
}

/**
 * Is he projected to score this week? Judged on the one decimal the board
 * prints, so nobody is recommended beside a "0.0".
 */
function projectedToScore(points: number | undefined): boolean {
  return points !== undefined && Math.round(points * 10) > 0;
}

function numeric(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Every roster-rate row for a season, paged. About 2,400 rows in practice.
 * A failed page throws, so no board is built or cached on it: a missing row
 * reads as "rostered nowhere". An empty answer means the rates have not been
 * built, which is the "no roster rates" board.
 */
async function loadRosterRates(
  supabase: ReturnType<typeof createCachedReadClient>,
  season: number,
): Promise<RosterRateRow[]> {
  const rows = await fetchAllRows("waiver board roster rates", (from, to) =>
    supabase
      .from("player_roster_rates")
      // Every column, so the read works before and after window_days exists.
      .select("*")
      .eq("season", season)
      // (season, sleeper_player_id) is the primary key.
      .order("sleeper_player_id", { ascending: true })
      .range(from, to),
  );
  return rows as unknown as RosterRateRow[];
}

/**
 * The stat lines behind the opportunity column, for one set of players.
 *
 * `scoringBase` picks which stored points column is read, so a PPR board and a
 * standard board quote the points that league would actually have scored. The
 * same routing `lib/start-sit` uses, for the same reason.
 */
async function loadStatLines(
  supabase: ReturnType<typeof createCachedReadClient>,
  params: {
    playerIds: string[];
    season: number;
    fromWeek: number;
    toWeek: number;
    scoringBase: "pts_ppr" | "pts_half_ppr" | "pts_std";
  },
): Promise<Map<string, StatLine[]>> {
  const byPlayer = new Map<string, StatLine[]>();
  if (params.playerIds.length === 0 || params.toWeek < params.fromWeek) return byPlayer;

  const columns = `player_id, week, rec_tgt, rush_att, off_snp, tm_off_snp, gp, ${params.scoringBase}`;

  // Chunked and paged. A failed chunk throws: a player without his stat lines
  // would read as one who has not played.
  const rows = (await fetchAllRowsInChunks("waiver board stat lines", params.playerIds, (chunk, from, to) =>
    supabase
      .from("player_stats")
      .select(columns)
      .eq("season", params.season)
      .eq("season_type", "regular")
      .gte("week", params.fromWeek)
      .lte("week", params.toWeek)
      .in("player_id", chunk)
      .order("id", { ascending: true })
      .range(from, to),
  )) as unknown as Record<string, unknown>[];

  for (const raw of rows) {
    const playerId = String(raw.player_id);
    const line: StatLine = {
      week: Number(raw.week),
      targets: numeric(raw.rec_tgt),
      carries: numeric(raw.rush_att),
      offSnaps: numeric(raw.off_snp),
      teamOffSnaps: numeric(raw.tm_off_snp),
      points: numeric(raw[params.scoringBase]),
      gamesPlayed: numeric(raw.gp),
    };
    const list = byPlayer.get(playerId);
    if (list) list.push(line);
    else byPlayer.set(playerId, [line]);
  }

  return byPlayer;
}

function emptyBoard(
  season: number,
  week: number,
  currentWeek: number,
  reason: BoardEmptyReason,
  assumptions: WaiverBoard["assumptions"],
): WaiverBoard {
  return {
    season,
    week,
    currentWeek,
    rows: [],
    hotClaims: [],
    assumptions,
    rosterRatesComputedAt: null,
    rosterRatesWindowDays: null,
    emptyReason: reason,
  };
}

/**
 * The board a page renders when it cannot build one at all: no format, no
 * source with rankings for it, or a read that failed. Shared by the hub and the
 * weekly pages so the two cannot describe the gap differently.
 */
export function unavailableBoard(params: {
  season: number | null;
  week: number;
  currentWeek: number;
  formatName: string | null;
  sourceName: string;
  reason?: BoardEmptyReason;
}): WaiverBoard {
  const reason = params.reason ?? "no-rankings";
  return emptyBoard(params.season ?? 0, params.week, params.currentWeek, reason, {
    teams: STANDARD_LEAGUE.teams,
    offensiveStarters: STANDARD_LEAGUE.offensiveStarters,
    marketName: "fantasy",
    claimWeeks: null,
    claimAuctions: 0,
    formatName: params.formatName ?? "your format",
    sourceName: params.sourceName,
    projectionSourceName: projectionSourceDisplay(null),
    availabilityCeilingPct: AVAILABILITY_CEILING_PCT,
  });
}

export type LoadBoardParams = {
  week: number;
  /** The reader's resolved format, already through the preference chain. */
  format: FormatRow;
  /** The reader's resolved rankings/value source slug and its display name. */
  sourceSlug: string;
  sourceName: string;
  settings: FaabSettings;
};

/**
 * Carries a board out of the cached function without it being stored. The bids
 * fall back to a broader price when the market cells or the claim market cannot
 * be read, which is worth showing once and not for an hour.
 */
class UncacheableBoard extends Error {
  constructor(readonly board: WaiverBoard) {
    super("waiver board built without its market reads");
  }
}

async function loadWaiverBoardUncached(
  params: LoadBoardParams,
  slate: WeekSlate | null,
  pulseSettings: PowerPulseSettings,
  readClaimMarket: typeof loadClaimMarketCached = loadClaimMarketCached,
  /** Set by the save, which has already resolved the engine strictly. */
  resolvedSource?: string,
): Promise<WaiverBoard> {
  const supabase = createCachedReadClient();
  const { week, format, sourceSlug, sourceName, settings } = params;

  const scoringSettings = scoringSettingsForFormat({
    scoring_type: format.scoring_type ?? "ppr",
    te_premium_bonus: format.te_premium_bonus,
  });
  const scoringBase = closestScoringBase(scoringSettings);
  const leagueKind = priorLeagueKind(format.league_type);
  const superflex = format.is_superflex === true;

  const baseAssumptions: WaiverBoard["assumptions"] = {
    teams: STANDARD_LEAGUE.teams,
    offensiveStarters: STANDARD_LEAGUE.offensiveStarters,
    marketName: marketNameFor(leagueKind, superflex),
    claimWeeks: null,
    claimAuctions: 0,
    formatName: format.display_name,
    sourceName,
    projectionSourceName: projectionSourceDisplay(null),
    availabilityCeilingPct: AVAILABILITY_CEILING_PCT,
  };

  /* ---- Wave 1: where the season is. ---- */
  const clock = await resolveSeasonClock(supabase);
  if (clock.season == null) {
    return emptyBoard(0, week, 1, "no-season", baseAssumptions);
  }
  const season = clock.season;
  const currentWeek = clock.currentWeek;

  /* ---- Wave 2: who could be on the board at all. ---- */
  const claimWindow = claimWindowFor(week);
  const [universe, rateRows, cells, claims] = await Promise.all([
    loadRankedUniverseCached({ formatConfigId: format.id, source: sourceSlug }),
    loadRosterRates(supabase, season),
    loadPriorCellsCached(params.settings.priors.minCellSamples),
    readClaimMarket(season, claimWindow, leagueKind),
  ]);
  // The cells loader answers a failed read with no cells, and there is always at
  // least one otherwise. The claim market answers with null.
  const marketComplete = cells.length > 0 && claims !== null;
  const claimMarket = claims ?? new Map<string, ClaimMarket>();

  if (universe.length === 0) {
    return emptyBoard(season, week, currentWeek, "no-rankings", baseAssumptions);
  }
  if (rateRows.length === 0) {
    return emptyBoard(season, week, currentWeek, "no-roster-rates", baseAssumptions);
  }

  const ratesBySleeperId = new Map(rateRows.map((r) => [r.sleeper_player_id, r]));
  const rosterRatesComputedAt =
    rateRows.reduce<string | null>(
      (best, r) => (best == null || r.computed_at > best ? r.computed_at : best),
      null,
    ) ?? null;

  const projectable = universe.filter((p) => isBoardPosition(p.position));
  const projectionsFor = (players: readonly RankedUniverseEntry[]) => {
    const positionByPlayer = new Map(players.map((p) => [p.playerId, p.position]));
    return loadAdjustedProjections({
      supabase,
      playerIds: [...positionByPlayer.keys()],
      season,
      fromWeek: week,
      toWeek: week,
      scoringSettings,
      positionByPlayer,
      currentWeek,
      pulseSettings,
      projectionSource: resolvedSource,
    });
  };

  // An injury status is today's, so it says nothing about a week that has been
  // played: a past board is not filtered and prints no status words. From the
  // live week on, everyone is projected before the shortlist is cut, so the next
  // players fill the places. The most-claimed list draws on the same set. A
  // failed read throws, so no board is built or cached on it.
  const statusApplies = week >= currentWeek;
  const upcoming = statusApplies ? await projectionsFor(projectable) : null;
  const canPlay = (playerId: string): boolean =>
    upcoming === null ||
    projectedToScore(upcoming.byPlayer.get(playerId)?.byWeek.get(week)?.points);

  // The shortlist: ranked, at a position we can project, and not already gone.
  //
  // A player with NO roster-rate row is treated as available rather than
  // skipped. He is rostered in none of our leagues, which is the strongest
  // availability signal there is; the row is absent precisely because the
  // aggregate had nothing to count.
  const available = projectable.filter((p) => {
    if (!p.sleeperId) return false;
    const rate = ratesBySleeperId.get(p.sleeperId);
    if (!rate) return true;
    const share = pct(rate.leagues_rostered, rate.leagues_total);
    return share == null || share < AVAILABILITY_CEILING_PCT;
  });

  if (available.length === 0) {
    return emptyBoard(season, week, currentWeek, "no-rankings", {
      ...baseAssumptions,
      projectionSourceName: projectionSourceDisplay(null),
    });
  }

  const candidates = available.filter((p) => canPlay(p.playerId)).slice(0, CANDIDATE_LIMIT);

  // Players to list and not one of them projected: the week has not landed.
  if (upcoming && candidates.length === 0) {
    return emptyBoard(season, week, currentWeek, "no-projections", {
      ...baseAssumptions,
      projectionSourceName: projectionSourceDisplay(upcoming.source),
    });
  }

  /* ---- Wave 3: what they project for, and what they have been doing. ---- */
  // The curve set is the top of the board regardless of availability: finding
  // the last STARTABLE player at a position means looking at the players who
  // are started, nearly all of whom are rostered everywhere.
  const curveSet = projectable.slice(0, CURVE_DEPTH);

  const lookbackFrom = Math.max(1, week - OPPORTUNITY_LOOKBACK);
  const [projections, statLines] = await Promise.all([
    upcoming ?? projectionsFor([...curveSet, ...candidates]),
    loadStatLines(supabase, {
      playerIds: candidates.map((c) => c.playerId),
      season,
      fromWeek: lookbackFrom,
      toWeek: Math.max(lookbackFrom, week - 1),
      scoringBase,
    }),
  ]);

  let assumptions: WaiverBoard["assumptions"] = {
    ...baseAssumptions,
    projectionSourceName: projectionSourceDisplay(projections.source),
  };

  // The value read. One row per (player, format, source) rather than one per
  // nightly snapshot, which is what the pre-calc table is for.
  const valueById = new Map<string, number>();
  const candidateIds = candidates.map((c) => c.playerId);
  for (let i = 0; i < candidateIds.length; i += 200) {
    const { data, error } = await supabase
      .from("player_value_trends")
      .select("player_id, current_value")
      .eq("format_config_id", format.id)
      .eq("source", sourceSlug)
      .in("player_id", candidateIds.slice(i, i + 200));
    if (error) throw new Error(`waiver board values read failed: ${error.message}`);
    for (const row of data ?? []) {
      const v = numeric((row as { current_value: unknown }).current_value);
      if (v != null) valueById.set(String((row as { player_id: string }).player_id), v);
    }
  }

  /* ---- Wave 4: assembly. ---- */

  // Replacement level, one number per position, read off the curve set's own
  // projections for this week.
  const curveByPosition = new Map<BoardPosition, number[]>();
  for (const p of curveSet) {
    const summary = projections.byPlayer.get(p.playerId);
    const points = summary?.byWeek.get(week)?.points;
    if (typeof points !== "number") continue;
    const position = p.position as BoardPosition;
    const list = curveByPosition.get(position);
    if (list) list.push(points);
    else curveByPosition.set(position, [points]);
  }
  const replacementByPosition = new Map<BoardPosition, number | null>();
  for (const position of BOARD_POSITIONS) {
    const curve = (curveByPosition.get(position) ?? []).sort((a, b) => b - a);
    const rank = replacementRankFor(
      position,
      STANDARD_LEAGUE.teams,
      STANDARD_LEAGUE.offensiveStarters,
      settings.manualReplacement,
    );
    replacementByPosition.set(position, replacementPoints(curve, rank));
  }

  const isPast = week < currentWeek;
  const rows: BoardRow[] = [];

  for (const candidate of candidates) {
    const position = candidate.position as BoardPosition;
    const summary = projections.byPlayer.get(candidate.playerId);
    const adjusted = summary?.byWeek.get(week) ?? null;

    // A past week belongs to the team he was on then.
    const storedTeam = projections.storedTeams.get(candidate.playerId)?.get(week) ?? null;
    const opponent = resolveOpponent({
      team: isPast ? storedTeam : candidate.team,
      isPast,
      projectedOpponent: adjusted?.opponent ?? null,
      slate,
      minCompleteTeams: MIN_COMPLETE_SLATE_TEAMS,
    });

    const opportunity = buildOpportunity(
      statLines.get(candidate.playerId) ?? [],
      week,
    );

    const replacement = replacementByPosition.get(position) ?? null;
    const pointsAboveReplacement =
      adjusted && replacement != null
        ? Math.round((adjusted.points - replacement) * 10) / 10
        : null;

    const value = valueById.get(candidate.playerId) ?? null;
    const rateRow = candidate.sleeperId
      ? ratesBySleeperId.get(candidate.sleeperId)
      : undefined;
    const rosterRate = rateRow ? toRosterRate(rateRow) : null;
    const market = candidate.sleeperId ? (claimMarket.get(candidate.sleeperId) ?? null) : null;

    const row: BoardRow = {
      playerId: candidate.playerId,
      slug: candidate.slug,
      sleeperId: candidate.sleeperId,
      name: candidate.name,
      position,
      team: isPast ? (storedTeam ?? candidate.team) : candidate.team,
      injuryStatus: statusApplies ? candidate.injuryStatus : null,
      overallRank: candidate.overallRank,
      positionRank: candidate.positionRank,
      value,
      rosterRate,
      opportunity,
      projection: adjusted
        ? {
            points: Math.round(adjusted.points * 10) / 10,
            rawPoints: Math.round(adjusted.rawPoints * 10) / 10,
            beatRate: adjusted.beatRate,
          }
        : null,
      opponent,
      pointsAboveReplacement,
      market,
      bid: boardBid({
        position,
        leagueKind,
        superflex,
        week,
        pointsAboveReplacement,
        touchDelta: opportunity.touchDelta,
        rosterPct: rosterRate?.pct ?? null,
        market,
        cells,
        settings,
      }),
      reason: buildReason({
        position,
        opportunity,
        rosterRate,
        projectedPoints: adjusted ? Math.round(adjusted.points * 10) / 10 : null,
        pointsAboveReplacement,
        opponent,
        isPast,
      }),
      score: boardScore({
        position,
        pointsAboveReplacement,
        projectedPoints: adjusted?.points ?? null,
        opportunitySwing: opportunitySwing(opportunity),
        rosterPct: rosterRate?.pct ?? null,
      }),
    };

    rows.push(row);
  }

  rows.sort((a, b) => b.score - a.score || a.overallRank - b.overallRank);

  const claimAuctions = rows.reduce((sum, r) => sum + (r.market?.auctions ?? 0), 0);
  assumptions = {
    ...assumptions,
    claimWeeks: claimAuctions > 0 ? claimWindow : null,
    claimAuctions,
  };

  // What the room spent on, from the same auctions. Resolved against the
  // ranked universe so every name links to a profile we hold.
  const onBoard = new Set(rows.map((r) => r.playerId));
  const bySleeperId = new Map(
    universe.filter((p) => p.sleeperId).map((p) => [p.sleeperId as string, p]),
  );
  const hotClaims: HotClaim[] = [...claimMarket.entries()]
    .filter(([, m]) => m.auctions >= HOT_CLAIM_MIN_AUCTIONS)
    .sort((a, b) => b[1].auctions - a[1].auctions || b[1].p50 - a[1].p50)
    .flatMap(([sleeperId, m]) => {
      const p = bySleeperId.get(sleeperId);
      if (!p || !isBoardPosition(p.position) || !canPlay(p.playerId)) return [];
      const rate = ratesBySleeperId.get(sleeperId);
      return [
        {
          playerId: p.playerId,
          slug: p.slug,
          name: p.name,
          position: p.position,
          team: p.team,
          injuryStatus: statusApplies ? p.injuryStatus : null,
          sleeperId,
          market: m,
          rosterPct: rate ? pct(rate.leagues_rostered, rate.leagues_total) : null,
          onBoard: onBoard.has(p.playerId),
        },
      ];
    })
    .slice(0, HOT_CLAIM_LIMIT);

  // Everybody scored the "no evidence" floor. That is not a board, and
  // publishing it as one would put forty names under a heading promising
  // measured advice with nothing measured behind them.
  const anyEvidence = rows.some((r) => r.projection != null);
  if (!anyEvidence) {
    return emptyBoard(season, week, currentWeek, "no-projections", assumptions);
  }

  const board: WaiverBoard = {
    season,
    week,
    currentWeek,
    rows,
    hotClaims,
    assumptions,
    rosterRatesComputedAt,
    // One rebuild writes a season, so every row carries the same window.
    rosterRatesWindowDays: rateRows[0]?.window_days ?? null,
    emptyReason: null,
  };
  if (!marketComplete) throw new UncacheableBoard(board);
  return board;
}

/** What is resolved outside the cached function, because it is part of its key. */
async function loadBoardInputs(
  supabase: ReturnType<typeof createCachedReadClient>,
  season: number | null,
  week: number,
  settings?: PowerPulseSettings,
  strict?: boolean,
) {
  // The settings row is service role only, so the reader client cannot see it.
  const pulseSettings = settings ?? (await loadPowerPulseSettings(createAdminClient()));
  if (season == null) return { pulseSettings, projectionSource: "none", slate: null };
  const [projectionSource, slate] = await Promise.all([
    resolveProjectionSourceForWindow({
      supabase,
      season,
      fromWeek: week,
      toWeek: week,
      settings: pulseSettings.beaconProjections,
      strict,
    }),
    loadWeekSlateCached(season, week),
  ]);
  return { pulseSettings, projectionSource, slate };
}

/**
 * The board as it is now, built past the board cache, for the saved weekly
 * copy. Null when it is empty or was built without its market reads or the
 * week's schedule: none of those is a record worth keeping. The caller reads
 * the settings, so a failed settings read is not replaced by the defaults.
 */
export async function loadBoardToSave(
  params: LoadBoardParams,
  savedSettings: PowerPulseSettings,
): Promise<WaiverBoard | null> {
  const supabase = createCachedReadClient();
  const clock = await resolveSeasonClock(supabase);
  // Strict: a failed coverage count throws here rather than keeping a board
  // built on the fallback engine for good.
  const { pulseSettings, projectionSource, slate } = await loadBoardInputs(
    supabase,
    clock.season,
    params.week,
    savedSettings,
    true,
  );
  // A failed schedule read answers null. The live page recovers from it on the
  // next view; a saved copy never would.
  if (!slate || Object.keys(slate).length === 0) return null;
  try {
    const board = await loadWaiverBoardUncached(
      params,
      slate,
      pulseSettings,
      loadClaimMarketFresh,
      projectionSource,
    );
    return board.emptyReason ? null : board;
  } catch (error) {
    if (error instanceof UncacheableBoard) return null;
    throw error;
  }
}

/**
 * The board, memoized per (season, week, format, source, projection engine,
 * settings).
 *
 * The projection engine is resolved HERE, outside the cached function, and put
 * in the key (CLAUDE.md, Projection Engine Source: the source is part of every
 * cache key that outlives a flip). The resolve reads the same settings
 * document and the same one-week window `loadAdjustedProjections` resolves
 * inside, so the key names the engine the board is actually built on, and it
 * costs no query while the feature is off.
 *
 * The settings fingerprint covers both documents the board is computed from:
 * the FAAB settings (the replacement rule) and the Power Pulse settings (every
 * projection adjustment). Without it an admin's save would keep serving the old
 * board for up to an hour under the same key.
 */
export async function loadWaiverBoardCached(params: LoadBoardParams): Promise<WaiverBoard> {
  const supabase = createCachedReadClient();
  const clock = await resolveSeasonClock(supabase);
  let savedCopyUnread = false;
  if (clock.season != null && params.week < clock.currentWeek) {
    const saved = await readSavedBoard(
      supabase,
      {
        season: clock.season,
        week: params.week,
        formatConfigId: params.format.id,
        source: params.sourceSlug,
      },
      clock.currentWeek,
    );
    if (saved.board) return saved.board;
    savedCopyUnread = saved.failed;
  }
  // A rebuilt past week must not say there is no copy when the read failed.
  const marked = (board: WaiverBoard) =>
    savedCopyUnread ? { ...board, savedCopyUnread: true } : board;
  const { pulseSettings, projectionSource, slate } = await loadBoardInputs(
    supabase,
    clock.season,
    params.week,
  );

  const cached = unstable_cache(
    () => loadWaiverBoardUncached(params, slate, pulseSettings),
    [
      // The row shape is part of the key. v2 is the percentage bid and the claim
      // market (migration 0331); an old entry would render with fields missing.
      // v3 is the one-pool read (migration 0375): a v2 entry holds prices
      // blended across league kinds and must not be served for another hour.
      // v4 leaves out reserve players with no projection and adds injuryStatus.
      // v5 lists only players projected above zero from the live week on, and
      // moves the opponent from the projection to the row.
      // v6 adds rosterRatesWindowDays.
      "waiver-board-v6",
      String(clock.season ?? "none"),
      String(params.week),
      // A week that has just ended must not be served its live, filtered board.
      params.week >= clock.currentWeek ? "live" : "past",
      params.format.id,
      params.sourceSlug,
      projectionSource,
      slate ? fingerprint(slate) : "no-slate",
      fingerprint({ faab: params.settings, pulse: pulseSettings }),
    ],
    {
      revalidate: CACHE_TTL.hourly,
      tags: [CACHE_TAGS.playerValues, CACHE_TAGS.playerProjections],
    },
  );
  try {
    return marked(await cached());
  } catch (error) {
    if (error instanceof UncacheableBoard) return marked(error.board);
    throw error;
  }
}

/**
 * The board for a page that has more on it than the board: a failed read becomes
 * an empty board that says so, and nothing is cached.
 */
export async function loadWaiverBoardForPage(
  params: LoadBoardParams & { season: number | null; currentWeek: number },
): Promise<WaiverBoard> {
  const { season, currentWeek, ...board } = params;
  try {
    return await loadWaiverBoardCached(board);
  } catch (error) {
    console.error("[waiver-wire] board failed", error);
    return unavailableBoard({
      season,
      week: board.week,
      currentWeek,
      formatName: board.format.display_name,
      sourceName: board.sourceName,
      reason: "read-failed",
    });
  }
}
