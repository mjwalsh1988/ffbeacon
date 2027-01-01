/**
 * The words for a player's 30 day value change and his range in real startup drafts
 * (design spec 3, part 3 items 3 and 4).
 *
 * Owns both sentences, which way the change points, the room's own pick numbers and the
 * scale of the range bar. The figures are frozen in the pool by pool-loader.ts. Pure and
 * safe in the browser.
 */

import type { RealDrafts, ValueTrend } from "./types";

/** Fewer drafts than this say nothing about where he goes. */
export const REAL_DRAFTS_MIN = 10;

export type TrendWay = "up" | "down" | "flat" | "unknown";

/** Undefined when the pool has no trends at all, which draws nothing. */
export function trendWords(trend: ValueTrend | null | undefined): { way: TrendWay; words: string } | null {
  if (trend === undefined) return null;
  if (trend === null) return { way: "unknown", words: "No 30 day value history" };
  const { change, flat } = trend;
  const size = Math.abs(change).toLocaleString("en-US");
  if (change === 0) return { way: "flat", words: "No change in 30 days" };
  if (flat) return { way: "flat", words: `About the same, ${change > 0 ? "up" : "down"} ${size} in 30 days` };
  return change > 0
    ? { way: "up", words: `Up ${size} in 30 days` }
    : { way: "down", words: `Down ${size} in 30 days` };
}

/** "Up 340", for a cell whose heading already says 30 days. */
export function trendShort(trend: ValueTrend | null): string {
  return trend === null ? "No history" : (trendWords(trend)?.words ?? "").replace(/ in 30 days$/, "");
}

/** The pool keeps picks as a 12 team draft. This is the same place in a room of `teams`. */
export function roomPicks([drafts, earliest, latest, middle, season]: RealDrafts, teams: number): RealDrafts {
  const at = (pick: number) => Math.round(((pick - 1) * teams) / 12 + 1);
  return [drafts, at(earliest), at(latest), at(middle), season];
}

/** Said once under the figures, which are from roomPicks. */
export const roomPicksNote = (teams: number) => `Pick numbers are set to this room's ${teams} teams.`;

/** "In 113 real startup drafts in 2026 he went from pick 18 to 41." */
export function realDraftsWords([drafts, earliest, latest, , season]: RealDrafts): string {
  const where = earliest === latest ? `at pick ${earliest} every time` : `from pick ${earliest} to ${latest}`;
  return `In ${drafts.toLocaleString("en-US")} real startup drafts in ${season} he went ${where}.`;
}

/** The short form for a narrow table cell. */
export function realDraftsShort([drafts, earliest, latest]: RealDrafts): string {
  const where = earliest === latest ? `Pick ${earliest}` : `Picks ${earliest} to ${latest}`;
  return `${where} in ${drafts.toLocaleString("en-US")} drafts`;
}

/** The bar ends on a multiple of this many rounds, so near players share a scale. */
const SCALE_ROUNDS = 5;

export interface RangeBar {
  /** The pick at the right end. The left end is pick 1. */
  end: number;
  /** All three from 0 to 100, along the bar. */
  left: number;
  width: number;
  middle: number;
  /** What the picture says that the sentence beside it does not. */
  middleWords: string;
}

/** Takes the picks from roomPicks, and the same room's team count. */
export function rangeBar([, earliest, latest, middle]: RealDrafts, teams: number): RangeBar {
  const step = teams * SCALE_ROUNDS;
  const end = Math.max(1, Math.ceil(latest / step)) * step;
  const at = (pick: number) => ((pick - 1) / (end - 1)) * 100;
  return {
    end,
    left: at(earliest),
    width: at(latest) - at(earliest),
    middle: at(middle),
    middleWords: `His middle pick is ${middle}, the narrow mark on the bar.`,
  };
}
