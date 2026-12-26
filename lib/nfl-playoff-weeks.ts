/**
 * The two ways a playoff week is numbered, in one place.
 *
 * The site counts straight through the season, so the first playoff week is 19.
 * Sleeper's playoff stat rows restart at 1: player_stats rows with season_type
 * "post" carry the round, 1 (wild card) to 4 (Super Bowl). The odds sync stores
 * nfl_game_odds and nfl_game_lines playoff rows under the same round number.
 * ESPN's scoreboard gives the Pro Bowl its own week in some seasons (2024 and
 * 2025: the Super Bowl is its week 5) and not in others (2026: the Super Bowl
 * is its week 4 and week 5 is empty).
 *
 * Only stored reads translate. Slugs, titles, datasets, projections and the
 * manager ledger keep the site's own week number.
 */

import { REGULAR_SEASON_WEEKS } from "./nfl-week";

export const PLAYOFF_ROUNDS = 4;

const SUPER_BOWL_ROUND = 4;

/** The week number a stored odds or line row carries for a site week. */
export function storedWeek(seasonType: string, week: number): number {
  return seasonType === "post" && week > REGULAR_SEASON_WEEKS ? week - REGULAR_SEASON_WEEKS : week;
}

/**
 * The week numbers a player_stats row for a site week may carry. A playoff week
 * is read under both numberings, which cannot collide: rounds stop at 5 and the
 * site's playoff weeks start at 19.
 */
export function statWeeks(seasonType: string, week: number): number[] {
  const stored = storedWeek(seasonType, week);
  return stored === week ? [week] : [stored, week];
}

/** The site week a stored player_stats week number belongs to. */
export function siteWeek(seasonType: string, stored: number): number {
  return seasonType === "post" && stored <= REGULAR_SEASON_WEEKS ? stored + REGULAR_SEASON_WEEKS : stored;
}

/** The weeks to ask ESPN's scoreboard for, given a stored week number. */
export function espnScoreboardWeeks(seasonType: string, week: number): number[] {
  return seasonType === "post" && week === SUPER_BOWL_ROUND ? [4, 5] : [week];
}
