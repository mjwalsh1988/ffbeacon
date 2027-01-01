/**
 * Pick order for a mock draft room.
 *
 * Owns the mapping from the room's draft order setting onto the one turn order
 * rule in lib/on-the-clock/draft-derive.ts, and everything that names a pick
 * (round, label, next turn, direction). The rule itself lives only there.
 */

import {
  isReversedRound,
  pickNoForSeat,
  seatForPick,
  type DraftShape,
} from "@/lib/on-the-clock/draft-derive";
import type { DraftOrderType } from "./types";

/** Third round reversal starts at this round. */
const REVERSAL_ROUND = 3;

export function draftShapeFor(order: DraftOrderType): DraftShape {
  if (order === "linear") return { type: "linear", reversalRound: 0 };
  return { type: "snake", reversalRound: order === "snake_3rr" ? REVERSAL_ROUND : 0 };
}

export function totalPicks(teams: number, rounds: number): number {
  return Math.max(0, teams) * Math.max(0, rounds);
}

/** 0 for a pick number or team count below 1. */
export function roundForPick(pickNo: number, teams: number): number {
  if (teams <= 0 || pickNo <= 0) return 0;
  return Math.ceil(pickNo / teams);
}

/** The seat (1 to teams) that owns an overall pick, or 0 when out of range. */
export function seatForRoomPick(pickNo: number, teams: number, order: DraftOrderType): number {
  return seatForPick(pickNo, teams, draftShapeFor(order));
}

export interface PickLabel {
  round: number;
  pickInRound: number;
  /** "R2.07" */
  short: string;
  /** "pick 19 overall" */
  overall: string;
}

export function pickLabel(pickNo: number, teams: number): PickLabel {
  const round = roundForPick(pickNo, teams);
  const pickInRound = round === 0 ? 0 : pickNo - (round - 1) * teams;
  return {
    round,
    pickInRound,
    short: `R${round}.${String(pickInRound).padStart(2, "0")}`,
    overall: `pick ${pickNo} overall`,
  };
}

/**
 * The seat's first pick at or after fromPickNo that is not already made, or null
 * when it has none left. Made picks can lie ahead of the current one: after the
 * owner removes pick 10 of 30, picks 11 to 30 are still made.
 */
export function nextPickNoForSeat(
  seat: number,
  fromPickNo: number,
  teams: number,
  rounds: number,
  order: DraftOrderType,
  madePickNos: ReadonlySet<number>,
): number | null {
  if (teams <= 0 || seat < 1 || seat > teams) return null;
  const shape = draftShapeFor(order);
  const from = Math.max(1, fromPickNo);
  for (let round = roundForPick(from, teams); round <= rounds; round += 1) {
    const pickNo = pickNoForSeat(round, seat, teams, shape);
    if (pickNo >= from && !madePickNos.has(pickNo)) return pickNo;
  }
  return null;
}

/**
 * How many picks other teams still have to make before the seat is up. 0 when
 * the seat is on the clock, null when it has no pick left.
 */
export function picksUntilSeat(
  seat: number,
  currentPickNo: number,
  teams: number,
  rounds: number,
  order: DraftOrderType,
  madePickNos: ReadonlySet<number>,
): number | null {
  const next = nextPickNoForSeat(seat, currentPickNo, teams, rounds, order, madePickNos);
  if (next === null) return null;
  let open = 0;
  for (let pickNo = Math.max(1, currentPickNo); pickNo < next; pickNo += 1) {
    if (!madePickNos.has(pickNo)) open += 1;
  }
  return open;
}

export interface RoundDirection {
  direction: "left_to_right" | "right_to_left";
  /** True for the one round where third round reversal repeats the direction. */
  thirdRoundReversal: boolean;
}

export function roundDirection(round: number, order: DraftOrderType): RoundDirection {
  return {
    direction: isReversedRound(round, draftShapeFor(order)) ? "right_to_left" : "left_to_right",
    thirdRoundReversal: order === "snake_3rr" && round === REVERSAL_ROUND,
  };
}
