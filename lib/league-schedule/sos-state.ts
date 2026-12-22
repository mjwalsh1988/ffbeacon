/**
 * Why the schedule board can or cannot rank the games left. Pure.
 */

import type { SosState } from "./types";

export function resolveSosState(input: {
  teams: ReadonlyArray<{ sosPoints: number | null }>;
  currentWeek: number;
  playoffWeekStart: number;
  chopped: boolean;
  /** The last week a matchup can be stored for. */
  lastWeek: number;
  noScheduleYet: boolean;
  missingWeeks: ReadonlyArray<number>;
}): SosState {
  const { currentWeek, playoffWeekStart, chopped } = input;
  // Tested before "ready": rows from an older model hold a figure built on a
  // bracket game, and that is no schedule left to rank.
  if ((!chopped && currentWeek >= playoffWeekStart) || currentWeek > input.lastWeek) {
    return "season-over";
  }
  if (input.teams.some((team) => team.sosPoints !== null)) return "ready";
  // A chopped league plays past the playoff start, so every week counts there.
  const unpublished = input.missingWeeks.some(
    (week) => week >= currentWeek && (chopped || week < playoffWeekStart),
  );
  return input.noScheduleYet || unpublished ? "no-schedule" : "not-scored";
}
