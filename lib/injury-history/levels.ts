/**
 * The rules of injury history (mock draft plan 12.16). Pure: no database, no
 * clock. Owns which weeks count as a missed game, when a season counts as one
 * with missed time, the history level, and which seasons of stored statuses can
 * be trusted at all.
 *
 * Levels: 1 hurt now with no pattern, 2 missed time in repeatSeasons of the
 * last three seasons, 3 missed time in all three, or in at least two of them
 * with highRiskGames or more games missed in total. A season has missed time
 * from minGamesPerSeason games, so one long absence alone is no history level.
 * Levels 2 and 3 hold even when the player is healthy today. A player with
 * fewer than two seasons of data can only reach level 1.
 *
 * A week the player played is never a missed game, whatever its status says: a
 * player hurt during a game is often marked Out or IR for that same week.
 */

import type { InjuryLevel } from "@/lib/mock-draft/types";

export interface InjuryThresholds {
  /** Missed games in one season before it counts as a season with missed time. */
  minGamesPerSeason: number;
  /** Seasons with missed time, of the last three, for level 2. */
  repeatSeasons: number;
  /** Games missed in total for level 3, with missed time in at least two seasons. */
  highRiskGames: number;
}

export const DEFAULT_INJURY_THRESHOLDS: InjuryThresholds = {
  minGamesPerSeason: 2,
  repeatSeasons: 2,
  highRiskGames: 16,
};

export const HISTORY_SEASONS = 3;
const MIN_SEASONS_FOR_HISTORY = 2;
/** However many games, level 3 by total needs missed time in this many seasons. */
const HIGH_RISK_MIN_SEASONS = 2;

/** Statuses that mean a game was missed to injury. Sus, NA and DNR are not injuries. */
const MISSED_STATUSES: ReadonlySet<string> = new Set(["OUT", "IR", "PUP"]);
/** Statuses that mean the player is hurt at this moment. */
const HURT_STATUSES: ReadonlySet<string> = new Set([...MISSED_STATUSES, "QUESTIONABLE", "DOUBTFUL"]);

/**
 * Fewer played weeks than this and a season is too young to use: with one week
 * no status can change, so it can neither be judged nor take a place in the
 * window from a full season.
 */
export const MIN_SEASON_WEEKS = 3;

/**
 * A season counts only when its statuses move from week to week. A season that
 * was filled in after the fact carries each player's status from the day it was
 * filled in, on every week, which is not history. Below this many players with a
 * status, or below MIN_SEASON_WEEKS weeks, there is too little to judge and the
 * season is not called a snapshot.
 */
const SNAPSHOT_MIN_PLAYERS = 20;
const SNAPSHOT_MAX_VARYING_SHARE = 0.05;

function normalize(status: string | null | undefined): string {
  return (status ?? "").trim().toUpperCase();
}

export function isMissedGameStatus(status: string | null | undefined): boolean {
  return MISSED_STATUSES.has(normalize(status));
}

export function isHurtStatus(status: string | null | undefined): boolean {
  return HURT_STATUSES.has(normalize(status));
}

/** One played week for one player in one season. */
export interface WeekStatus {
  playerId: string;
  week: number;
  status: string | null;
  /** The player has a game played on record for this week. */
  played?: boolean;
}

export function playedWeekCount(rows: readonly WeekStatus[]): number {
  return new Set(rows.map((row) => row.week)).size;
}

export interface SeasonTally {
  gamesMissed: number;
  weeksWithData: number;
}

/** Games missed and weeks seen per player for one season. A week counts once. */
export function tallySeason(rows: readonly WeekStatus[]): Map<string, SeasonTally> {
  const weeks = new Map<string, Map<number, boolean>>();
  for (const row of rows) {
    let byWeek = weeks.get(row.playerId);
    if (!byWeek) weeks.set(row.playerId, (byWeek = new Map()));
    const missed = !row.played && isMissedGameStatus(row.status);
    byWeek.set(row.week, (byWeek.get(row.week) ?? false) || missed);
  }
  const out = new Map<string, SeasonTally>();
  for (const [playerId, byWeek] of weeks) {
    let gamesMissed = 0;
    for (const missed of byWeek.values()) if (missed) gamesMissed += 1;
    out.set(playerId, { gamesMissed, weeksWithData: byWeek.size });
  }
  return out;
}

export interface SeasonVariation {
  playersWithStatus: number;
  playersWhoseStatusChanged: number;
  snapshot: boolean;
}

/** Whether one season's statuses look like a single snapshot copied onto every week. */
export function seasonVariation(rows: readonly WeekStatus[]): SeasonVariation {
  const seen = new Map<string, Set<string>>();
  for (const row of rows) {
    let statuses = seen.get(row.playerId);
    if (!statuses) seen.set(row.playerId, (statuses = new Set()));
    statuses.add(normalize(row.status));
  }
  let playersWithStatus = 0;
  let playersWhoseStatusChanged = 0;
  for (const statuses of seen.values()) {
    if (statuses.size === 1 && statuses.has("")) continue;
    playersWithStatus += 1;
    if (statuses.size > 1) playersWhoseStatusChanged += 1;
  }
  const snapshot =
    playedWeekCount(rows) >= MIN_SEASON_WEEKS &&
    playersWithStatus >= SNAPSHOT_MIN_PLAYERS &&
    playersWhoseStatusChanged / playersWithStatus < SNAPSHOT_MAX_VARYING_SHARE;
  return { playersWithStatus, playersWhoseStatusChanged, snapshot };
}

export interface HistorySummary {
  /** 2 or 3 from history alone, null otherwise. Level 1 depends on today. */
  historyLevel: 2 | 3 | null;
  seasonsWithData: number;
  seasonsMissed: number;
  gamesMissedTotal: number;
  limitedHistory: boolean;
}

/** `seasons` holds one entry per season the player has data for, at most three. */
export function summarizeHistory(
  seasons: readonly SeasonTally[],
  thresholds: InjuryThresholds = DEFAULT_INJURY_THRESHOLDS,
): HistorySummary {
  const withData = seasons.filter((s) => s.weeksWithData > 0);
  const seasonsMissed = withData.filter((s) => s.gamesMissed >= thresholds.minGamesPerSeason).length;
  const gamesMissedTotal = withData.reduce((sum, s) => sum + s.gamesMissed, 0);
  const limitedHistory = withData.length < MIN_SEASONS_FOR_HISTORY;

  let historyLevel: 2 | 3 | null = null;
  if (!limitedHistory) {
    const heavy =
      seasonsMissed >= HIGH_RISK_MIN_SEASONS && gamesMissedTotal >= thresholds.highRiskGames;
    if (seasonsMissed >= HISTORY_SEASONS || heavy) {
      historyLevel = 3;
    } else if (seasonsMissed >= thresholds.repeatSeasons) {
      historyLevel = 2;
    }
  }
  return {
    historyLevel,
    seasonsWithData: withData.length,
    seasonsMissed,
    gamesMissedTotal,
    limitedHistory,
  };
}

/** The level a reader shows: history first, else "hurt now", else no flag. */
export function injuryLevel(
  historyLevel: number | null,
  currentStatus: string | null,
): InjuryLevel | null {
  if (historyLevel === 2 || historyLevel === 3) return historyLevel;
  return isHurtStatus(currentStatus) ? 1 : null;
}

/** The most each setting can mean: a season's games, the seasons after one, and three seasons' games. */
const MAX_THRESHOLDS: InjuryThresholds = {
  minGamesPerSeason: 18,
  repeatSeasons: 2,
  highRiskGames: 54,
};

/** Thresholds as an admin saved them; anything missing or unusable takes the default. */
export function parseInjuryThresholds(value: unknown): InjuryThresholds {
  const source = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const pick = (key: keyof InjuryThresholds) => {
    const n = source[key];
    const usable = typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_THRESHOLDS[key];
    return usable ? n : DEFAULT_INJURY_THRESHOLDS[key];
  };
  return {
    minGamesPerSeason: pick("minGamesPerSeason"),
    repeatSeasons: pick("repeatSeasons"),
    highRiskGames: pick("highRiskGames"),
  };
}
