/**
 * When the Matchups page says something in place of numbers. Pure.
 */

import type { ScheduleBoard } from "./types";

/**
 * A finished regular season has nothing left to project, so missing
 * projections are expected there and are not "still calculating".
 */
export function showNoProjectionsNotice(
  board: Pick<ScheduleBoard, "projectionsUnavailable" | "sosState">,
): boolean {
  return board.projectionsUnavailable && board.sosState !== "season-over";
}

/**
 * Why a team has no opponent. `playoffs` is a playoff week of a league with a
 * bracket (never a chopped league), where an unpaired team has a bye or is out.
 * The matchup page and both of its share pictures say it in these words.
 */
export function unpairedReason(playoffs: boolean): string {
  return playoffs
    ? "This team has a bye or is out of the bracket this week."
    : "Sleeper paired this roster with nobody this week.";
}

/**
 * With nothing ranked ahead and no final score behind, the schedule table
 * would be a column of "No games" for every team.
 */
export function scheduleTableIsEmpty(
  sosState: ScheduleBoard["sosState"],
  rows: ReadonlyArray<{ playedRank: number | null }>,
): boolean {
  return sosState !== "ready" && rows.every((row) => row.playedRank === null);
}
