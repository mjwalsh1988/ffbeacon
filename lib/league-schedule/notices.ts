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
 * With nothing ranked ahead and no final score behind, the schedule table
 * would be a column of "No games" for every team.
 */
export function scheduleTableIsEmpty(
  sosState: ScheduleBoard["sosState"],
  rows: ReadonlyArray<{ playedRank: number | null }>,
): boolean {
  return sosState !== "ready" && rows.every((row) => row.playedRank === null);
}
