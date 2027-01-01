/**
 * The words for the figures a drafter reads (design spec 0.5).
 *
 * Owns the one wording of a finish, points per game, beat rate, total points,
 * ADP, rookie pick rank and age, and what each says when it is null. A null is
 * always words, never zero. Pure and safe in the browser.
 */

import { ordinal } from "@/lib/league-team-status";
import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import { MIN_GRADED_WEEKS } from "@/lib/start-sit/reasons";

import type { DrafterStats, RookiePickEntry } from "./types";

export const NOT_AVAILABLE = "Not available";
export const NO_MARKET_VALUE = "No market value";

/** Used under every list that shows these figures. */
export const STAT_EXPLAINER =
  "PPG is points per game. Beat rate is how often he scored at least what he was projected to score.";

/** A real figure (shown large, with its suffix) or the whole phrase for a null. */
export type StatValue = { figure: string } | { words: string };

export function finishStat(stats: DrafterStats | null, position: DraftPosition): StatValue {
  if (stats?.missingReason === "rookie") return { words: "Rookie, no games yet" };
  if (stats?.missingReason === "did_not_play") {
    return { words: stats.season === null ? NOT_AVAILABLE : `Did not play in ${stats.season}` };
  }
  if (!stats || stats.positionFinish === null) return { words: NOT_AVAILABLE };
  return { figure: `${position}${stats.positionFinish}` };
}

/** The finish in the wide table's narrow column, where the full phrase does not fit. */
export function finishCellText(stats: DrafterStats | null, position: DraftPosition): string {
  if (stats?.missingReason === "rookie") return "Rookie";
  if (stats?.missingReason === "did_not_play" && stats.season !== null) return `Missed ${stats.season}`;
  return statText(finishStat(stats, position));
}

export function pointsPerGameStat(stats: DrafterStats | null): StatValue {
  if (!stats) return { words: NOT_AVAILABLE };
  return stats.pointsPerGame === null ? { words: "No games" } : { figure: stats.pointsPerGame.toFixed(1) };
}

export function beatRateStat(stats: DrafterStats | null): StatValue {
  if (!stats) return { words: NOT_AVAILABLE };
  return stats.beatRate === null
    ? { words: "Not enough games yet" }
    : { figure: `${Math.round(stats.beatRate * 100)}%` };
}

/** What a tight cell shows where there is no beat rate. */
export const NA = "N/A";

/** Why there is no beat rate, said with an "N/A". Null when there is a figure. */
export function beatRateNote(stats: DrafterStats | null): string | null {
  if (!stats) return "Stats are not available for this player, so there is no beat rate.";
  if (stats.beatRate !== null) return null;
  if (stats.missingReason === "rookie") return "This rookie has no games yet, so there is no beat rate.";
  if (stats.missingReason === "did_not_play" && stats.season !== null) {
    return `He did not play in ${stats.season} and has fewer than ${MIN_GRADED_WEEKS} games with a projection, so there is no beat rate.`;
  }
  return `He has fewer than ${MIN_GRADED_WEEKS} games with a projection, so there is no beat rate yet.`;
}

export function totalPointsStat(stats: DrafterStats | null): StatValue {
  if (!stats) return { words: NOT_AVAILABLE };
  return stats.totalPoints === null ? { words: "No games" } : { figure: stats.totalPoints.toFixed(1) };
}

export function adpStat(adp: number | null): StatValue {
  return adp === null ? { words: "No ADP" } : { figure: adp.toFixed(1) };
}

export function statText(value: StatValue): string {
  return "figure" in value ? value.figure : value.words;
}

/** One part of the stacked stats line under a player's name. */
export type StackedPart = { figure: string; suffix: string; note?: string } | { words: string };

export function stackedStats(stats: DrafterStats | null, position: DraftPosition): StackedPart[] {
  if (!stats) return [{ words: "Stats not available" }];
  const parts: StackedPart[] = [];
  const finish = finishStat(stats, position);
  const suffix = stats.season === null ? " finish" : ` in ${stats.season}`;
  // On a line of several figures, "Not available" alone does not say what.
  if ("figure" in finish) parts.push({ figure: finish.figure, suffix });
  else parts.push(finish.words === NOT_AVAILABLE ? { words: "Finish not available" } : finish);
  // A rookie or a missed season has said why once. No points per game part.
  if (stats.missingReason === null) {
    const ppg = pointsPerGameStat(stats);
    parts.push("figure" in ppg ? { figure: ppg.figure, suffix: " PPG" } : ppg);
  }
  const beat = beatRateStat(stats);
  const note = beatRateNote(stats);
  parts.push(
    "figure" in beat && note === null
      ? { figure: beat.figure, suffix: " beat rate" }
      : { figure: NA, suffix: " beat rate", note: note ?? "" },
  );
  return parts;
}

/** "Ranks about 36th overall", from a PoolViewRow's approxPlace. */
export function rookieRankWords(approxPlace: number | null): string {
  return approxPlace === null ? NO_MARKET_VALUE : `Ranks about ${ordinal(approxPlace)} overall`;
}

/** "1.01". */
export function rookiePickNumber(entry: Pick<RookiePickEntry, "round" | "slot">): string {
  return `${entry.round}.${String(entry.slot).padStart(2, "0")}`;
}

/** "2027 Rookie Pick 1.01". */
export function rookiePickName(entry: Pick<RookiePickEntry, "classYear" | "round" | "slot">): string {
  return `${entry.classYear} Rookie Pick ${rookiePickNumber(entry)}`;
}

/** "age 29", rounded down. Null when the age is unknown, so it is left out. */
export function ageWords(ageDecimal: number | null): string | null {
  return ageDecimal === null ? null : `age ${Math.floor(ageDecimal)}`;
}
