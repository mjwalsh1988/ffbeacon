/**
 * Runs on one position in a mock draft room (design spec 3, P11).
 *
 * Owns when a run is on and when it has just started. What a run is comes from detectRun
 * in the On The Clock alerts: five of the last eight picks. A run starts once, and the
 * same position can start another only after it has fallen under three of the last eight,
 * so a run that flickers is said one time. It is worked out from the picks alone, which
 * makes it the same in every browser. Pure.
 */

import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import { detectRun } from "@/lib/on-the-clock/draft-alerts";
import { positionNoun } from "@/lib/site";
import type { RoomPick } from "./types";

const WINDOW = 8;
const THRESHOLD = 5;
/** A run is over when its position has fewer than this many of the last eight. */
const OVER_UNDER = 3;

export interface PositionRun {
  position: DraftPosition;
  count: number;
}

type Shaped = Parameters<typeof detectRun>[0][number];

/** A rookie pick has no position, and still takes a place among the last eight. */
const shaped = (pick: RoomPick) =>
  ({ pickNo: pick.pickNo, position: pick.kind === "player" ? pick.position : null }) as Shaped;

const inOrder = (picks: readonly RoomPick[]) => [...picks].sort((a, b) => a.pickNo - b.pickNo);

/** The position with five or more of the last eight picks. */
export function currentRun(picks: readonly RoomPick[]): PositionRun | null {
  const found = detectRun(picks.map(shaped), { window: WINDOW, threshold: THRESHOLD });
  if (!found?.position) return null;
  const last = inOrder(picks).slice(-WINDOW);
  return {
    position: found.position,
    count: last.filter((pick) => pick.kind === "player" && pick.position === found.position).length,
  };
}

/** "Run on receivers: 5 of the last 8." */
export function runWords({ position, count }: PositionRun): string {
  return `Run on ${positionNoun(position, "plural", "short")}: ${count} of the last ${WINDOW}.`;
}

/** The run the newest pick started, or null. */
export function runJustStarted(picks: readonly RoomPick[]): PositionRun | null {
  const made = inOrder(picks);
  const now = currentRun(made);
  if (!now) return null;
  // Back through the picks to when this position last fell under the line. Any earlier
  // pick since then with the run already on means it was said before.
  for (let end = made.length - 1; end > 0; end -= 1) {
    const last = made.slice(Math.max(0, end - WINDOW), end);
    const count = last.filter((pick) => pick.kind === "player" && pick.position === now.position).length;
    if (count < OVER_UNDER) return now;
    if (currentRun(last)?.position === now.position) return null;
  }
  return now;
}

/** The last picks, oldest first, for the strip of tags. */
export function recentPicks(picks: readonly RoomPick[], count: number): RoomPick[] {
  return inOrder(picks).slice(-count);
}
