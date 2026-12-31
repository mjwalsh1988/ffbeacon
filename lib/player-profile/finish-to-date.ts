/**
 * Whether a season's positional finish is still only a rank to date.
 *
 * A season is complete once its last regular-season week is over, which the
 * season clock (lib/start-sit/clock.ts) shows as a current week past the last
 * one. The calendar year says nothing about it.
 */

import { REGULAR_SEASON_WEEKS } from "@/lib/nfl-week";
import type { SeasonClock } from "@/lib/start-sit/clock";

type Clock = Pick<SeasonClock, "season" | "currentWeek">;

export function markFinishesToDate<T extends { season: number }>(
  finishes: T[],
  clock: Clock,
): Array<T & { toDate?: boolean }> {
  return finishes.map((f) =>
    clock.season !== null && f.season >= clock.season && clock.currentWeek <= REGULAR_SEASON_WEEKS
      ? { ...f, toDate: true }
      : f,
  );
}
