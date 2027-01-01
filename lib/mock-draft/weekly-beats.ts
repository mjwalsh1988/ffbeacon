/**
 * Each game of the stats season beside what a player was projected to score in it
 * (design spec 3, P7).
 *
 * Owns the small array a pool player carries for the line beside his beat rate: one item
 * for each week, points over or under his projection, "out" for a projected week he
 * missed, null for a week that is not graded. The grading rule is gradeProjectedWeek and
 * what counts as a missed week is settled-weeks.ts, so the line and the rate never
 * disagree about a game. Pure and safe in the browser.
 */

import { gradeProjectedWeek } from "@/lib/projection-week";

export type WeeklyBeat = number | "out" | null;

/** Players, by FF Beacon rank, who get a line. The rest are rarely drafted. */
export const WEEKLY_PLAYERS = 300;

export interface WeeklyRow {
  playerId: string;
  week: number;
  points: number | null;
}

/** His weeks, from week 1 to the last one graded. Left out of the map with none graded. */
export function weeklyBeats(
  projected: readonly WeeklyRow[],
  /** One row for each week he played, and one with gp 0 for each settled week he missed. */
  games: readonly (WeeklyRow & { gp: number })[],
): Map<string, WeeklyBeat[]> {
  const byWeek = new Map(games.map((game) => [`${game.playerId}|${game.week}`, game]));
  const out = new Map<string, WeeklyBeat[]>();
  for (const { playerId, week, points } of projected) {
    const graded = gradeProjectedWeek(points, byWeek.get(`${playerId}|${week}`));
    if (!graded || week < 1) continue;
    const weeks = out.get(playerId) ?? [];
    while (weeks.length < week) weeks.push(null);
    // Cut toward the side it is on, so a game that missed by a hair never reads as even.
    const diff = graded.actual - (points as number);
    weeks[week - 1] = graded.played ? signed(diff, graded.beat) : "out";
    out.set(playerId, weeks);
  }
  return out;
}

/** One decimal. Below zero only for a miss: 0 is a beat, as a tie is one. */
function signed(diff: number, beat: boolean): number {
  const rounded = Number(diff.toFixed(1));
  if (beat) return Math.max(0, rounded);
  return rounded < 0 ? rounded : -0.1;
}

/** True for a game he played and beat. */
export const beatIt = (week: WeeklyBeat): boolean => typeof week === "number" && week >= 0;

/** Games beaten and games graded. A missed game counts as graded. */
export function beatCount(weekly: readonly WeeklyBeat[]): { beat: number; graded: number } {
  return { beat: weekly.filter(beatIt).length, graded: weekly.filter((week) => week !== null).length };
}

/** "2026: beat his projection in 9 of 17 games." */
export function beatCountWords(season: number, weekly: readonly WeeklyBeat[]): string {
  const { beat, graded } = beatCount(weekly);
  return `${season}: beat his projection in ${beat} of ${graded} ${graded === 1 ? "game" : "games"}.`;
}
