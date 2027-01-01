/**
 * Pure assembly of a mock draft pool's player entries (plan sections 6.1, 12.13).
 *
 * Owns how loaded rows become PlayerEntry records: which season the drafter stats
 * describe, the tight end premium finish, and when a figure is shown as missing.
 * pool-loader.ts does the reads. No database here.
 */

import { buildSortName } from "@/lib/draft-tracker/order";
import type { RankedPlayer } from "@/lib/on-the-clock/board-types";
import { MIN_GRADED_WEEKS } from "@/lib/start-sit/reasons";
import {
  playerEntryId,
  type DrafterStats,
  type LineupSlots,
  type PlayerEntry,
  type ProductionFigures,
  type RealDrafts,
  type ValueTrend,
} from "./types";
import type { WeeklyBeat } from "./weekly-beats";

/** ADP at or above this means the market has none. */
const ADP_SENTINEL = 999;

/**
 * The season the drafter stats describe, from the start and sit season clock:
 * the current season once a week of it is behind us and has been graded,
 * otherwise the last completed one. A stalled stats sync must not mark every
 * veteran as "did not play".
 */
export function drafterStatsSeason(clock: {
  season: number | null;
  currentWeek: number;
  gradedSeason: number | null;
}): number | null {
  if (clock.season === null) return clock.gradedSeason;
  // Week 19 (season over) reads as this season too.
  const graded = clock.gradedSeason !== null && clock.gradedSeason >= clock.season;
  return clock.currentWeek > 1 && graded ? clock.season : clock.season - 1;
}

/** A row of the positional finishes cache, in the room's scoring. */
export interface FinishRow {
  playerId: string;
  season: number;
  position: string;
  finish: number;
  totalPoints: number;
}

/** One game a player appeared in. */
export interface GameRow {
  playerId: string;
  season: number;
  gp: number;
  rec: number;
  /** Points in the room's scoring. Null for a played game with none stored. */
  points?: number | null;
  week?: number;
}

interface SeasonLine {
  finish: number;
  totalPoints: number;
}

const seasonKey = (playerId: string, season: number) => `${playerId}|${season}`;

/** To the places the UI shows, so the frozen snapshot stays small. */
const round = (value: number, places: number) => Number(value.toFixed(places));

function sumBySeason(games: readonly GameRow[], field: "gp" | "rec"): Map<string, number> {
  const out = new Map<string, number>();
  for (const game of games) {
    const key = seasonKey(game.playerId, game.season);
    out.set(key, (out.get(key) ?? 0) + game[field]);
  }
  return out;
}

/**
 * Totals and finishes by player and season. With a tight end premium the tight
 * ends are re-scored with the bonus per catch and ranked again among themselves,
 * ties sharing a finish as the cache does.
 */
export function seasonLines(
  finishes: readonly FinishRow[],
  games: readonly GameRow[],
  tePremiumBonus: number,
): Map<string, SeasonLine> {
  const out = new Map<string, SeasonLine>();
  for (const row of finishes) {
    out.set(seasonKey(row.playerId, row.season), { finish: row.finish, totalPoints: row.totalPoints });
  }
  if (tePremiumBonus <= 0) return out;

  const catches = sumBySeason(games, "rec");
  const bySeason = new Map<number, { key: string; total: number }[]>();
  for (const row of finishes) {
    if (row.position !== "TE") continue;
    const key = seasonKey(row.playerId, row.season);
    const list = bySeason.get(row.season) ?? [];
    // Rounded, or two equal totals can differ in the last floating point digit.
    list.push({ key, total: round(row.totalPoints + tePremiumBonus * (catches.get(key) ?? 0), 2) });
    bySeason.set(row.season, list);
  }
  for (const list of bySeason.values()) {
    list.sort((a, b) => b.total - a.total);
    let finish = 1;
    list.forEach((entry, index) => {
      if (index > 0 && entry.total < list[index - 1].total) finish = index + 1;
      out.set(entry.key, { finish, totalPoints: entry.total });
    });
  }
  return out;
}

export interface AccuracyFigure {
  beatRate: number | null;
  weeksPlayed: number;
}

export interface PlayerName {
  firstName: string | null;
  lastName: string | null;
}

export interface PoolRows {
  /** The FF Beacon board with ADP already attached. */
  board: readonly RankedPlayer[];
  names: ReadonlyMap<string, PlayerName>;
  production: ReadonlyMap<string, ProductionFigures>;
  finishes: readonly FinishRow[];
  /** Games with gp above 0 in the stats season. */
  games: readonly GameRow[];
  accuracy: ReadonlyMap<string, AccuracyFigure>;
  /** By player id, from weekly-beats.ts. Left out when it was not read. */
  weekly?: ReadonlyMap<string, WeeklyBeat[]>;
  /** By player id. Left out when it was not read, which is not the same as no history. */
  trends?: ReadonlyMap<string, ValueTrend> | null;
  realDrafts?: ReadonlyMap<string, RealDrafts>;
  /** True when that read failed. */
  trendsUnread?: boolean;
  realDraftsUnread?: boolean;
  statsSeason: number | null;
  tePremiumBonus: number;
}

/** Kickers and defenses are loaded only when the lineup has a spot for them. */
export function draftablePlayers(
  board: readonly RankedPlayer[],
  lineup: LineupSlots,
): RankedPlayer[] {
  return board.filter((p) => !((p.position === "K" || p.position === "DEF") && lineup[p.position] === 0));
}

export function buildPlayerEntries(rows: PoolRows): PlayerEntry[] {
  const lines = seasonLines(rows.finishes, rows.games, rows.tePremiumBonus);
  const gamesPlayed = sumBySeason(rows.games, "gp");
  const season = rows.statsSeason;

  const statsFor = (player: RankedPlayer): DrafterStats => {
    const id = player.playerId;
    const accuracy = rows.accuracy.get(id);
    const games = season === null ? 0 : (gamesPlayed.get(seasonKey(id, season)) ?? 0);
    const line = season === null || games === 0 ? undefined : lines.get(seasonKey(id, season));
    const graded =
      accuracy && accuracy.weeksPlayed >= MIN_GRADED_WEEKS && accuracy.beatRate !== null
        ? { beatRate: round(accuracy.beatRate, 2), gradedWeeks: accuracy.weeksPlayed }
        : { beatRate: null };
    return {
      season,
      positionFinish: line?.finish ?? null,
      totalPoints: line ? round(line.totalPoints, 1) : null,
      pointsPerGame: line ? round(line.totalPoints / games, 1) : null,
      // Two places is the whole percent shown.
      ...graded,
      // No line for a season with no games, which has no figures beside it.
      ...(games > 0 && rows.weekly?.has(id) ? { weekly: rows.weekly.get(id) } : {}),
      missingReason: season === null || games > 0 ? null : player.isRookie ? "rookie" : "did_not_play",
    };
  };

  return rows.board.map((player) => {
    const name = rows.names.get(player.playerId);
    const realDrafts = rows.realDrafts?.get(player.playerId);
    return {
      kind: "player",
      entryId: playerEntryId(player.playerId),
      playerId: player.playerId,
      sleeperId: player.sleeperId,
      name: player.name,
      sortName: buildSortName(name?.firstName ?? null, name?.lastName ?? null, player.name),
      position: player.position,
      nflTeam: player.team,
      // Cut, not rounded: the age is shown rounded down.
      ageDecimal:
        typeof player.ageDecimal === "number" ? Math.floor(player.ageDecimal * 100) / 100 : null,
      isRookie: player.isRookie,
      // The board reports a player with no stored value as 0.
      value: player.value > 0 ? player.value : null,
      overallRank: player.overallRank,
      positionRank: player.positionRank,
      tier: player.tier,
      adp: typeof player.adp === "number" && player.adp < ADP_SENTINEL ? player.adp : null,
      production: rows.production.get(player.playerId) ?? null,
      stats: statsFor(player),
      ...(rows.trends ? { trend30: rows.trends.get(player.playerId) ?? null } : {}),
      ...(realDrafts ? { realDrafts } : {}),
      ...(rows.trendsUnread ? { trendUnread: true as const } : {}),
      ...(rows.realDraftsUnread ? { realDraftsUnread: true as const } : {}),
    };
  });
}
