/**
 * Small pure helpers for the Board and Teams views (MD-T055, MD-T056): what a
 * seat is called, the pool player behind a saved pick, and the pick words and
 * focus ring the board, the list and the rosters share.
 */

import { nextPickNoForSeat, pickLabel, roundDirection } from "@/lib/mock-draft/order";
import { rookiePickNumber } from "@/lib/mock-draft/stat-words";
import { numberRookiePicks, rookiePickLabel } from "@/lib/mock-draft/rookie-picks";
import type {
  CpuPlan,
  DraftOrderType,
  PlayerEntry,
  PoolEntry,
  RoomPick,
  Seat,
} from "@/lib/mock-draft/types";

/** Drawn inside the element's own fill, so it shows on violet and on paper. */
export const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-focus";

export const THIRD_ROUND_REVERSAL_HELP = "3RR on. Round 3 runs the same way as round 2.";

/** "right to left", with ", third round reversal" for that one round. */
export function roundDirectionWords(round: number, order: DraftOrderType): string {
  const { direction, thirdRoundReversal } = roundDirection(round, order);
  const way = direction === "right_to_left" ? "right to left" : "left to right";
  return `${way}${thirdRoundReversal ? ", third round reversal" : ""}`;
}

/** "2.06" */
export function shortPickNumber(pickNo: number, teams: number): string {
  const { round, pickInRound } = pickLabel(pickNo, teams);
  return `${round}.${String(pickInRound).padStart(2, "0")}`;
}

/** The reader's next pick after the one on the clock. Null with none. */
export function yourNextPickNo(
  mySeat: number | null,
  onClockPickNo: number | null,
  teams: number,
  rounds: number,
  order: DraftOrderType,
  madePickNos: ReadonlySet<number>,
): number | null {
  if (mySeat === null || onClockPickNo === null) return null;
  return nextPickNoForSeat(mySeat, onClockPickNo + 1, teams, rounds, order, madePickNos);
}

/** "2027 1.01" for each made rookie pick, by overall pick number. */
export function rookieLabels(picks: readonly RoomPick[], teams: number): Map<number, string> {
  const numbers = numberRookiePicks(picks, teams);
  return new Map(
    picks.flatMap((pick) => {
      const number = numbers.get(pick.pickNo);
      return pick.kind === "rookie_pick" && number
        ? [[pick.pickNo, rookiePickLabel(pick.classYear, number)] as const]
        : [];
    }),
  );
}

/** The person's name, or the computer team's name. */
export function seatLabel(seat: Seat | undefined, seatNo: number): string {
  const person = seat?.occupant === "member" ? seat.displayName : null;
  return person ?? seat?.teamName ?? `Team ${seatNo}`;
}

/** The mode to show for a computer team. Null for a person. */
export function seatPlan(seat: Seat): CpuPlan | null {
  return seat.occupant === "computer" ? (seat.resolvedCpuPlan ?? seat.cpuPlan) : null;
}

/** Pool players by entry id. A finished room has no pool, so this may be empty. */
export function playersById(entries: readonly PoolEntry[]): Map<string, PlayerEntry> {
  return new Map(
    entries.flatMap((entry) => (entry.kind === "player" ? [[entry.entryId, entry] as const] : [])),
  );
}

/** "1.01" for each made rookie pick, by overall pick number. */
export function rookieNumbers(picks: readonly RoomPick[], teams: number): Map<number, string> {
  return new Map(
    Array.from(numberRookiePicks(picks, teams), ([pickNo, number]) => [
      pickNo,
      rookiePickNumber(number),
    ]),
  );
}
