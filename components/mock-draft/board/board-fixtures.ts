/** Test data: teams, picks and the board. Used by tests only. */

import type { PlayerEntry, RoomPick, Seat } from "@/lib/mock-draft/types";
import { player, rookiePick, taken } from "../draft/draft-fixtures";
import type { BoardProps } from "./board-table";

export function seat(n: number, over: Partial<Seat> = {}): Seat {
  return {
    seat: n,
    occupant: "computer",
    displayName: null,
    teamName: `Team ${n}`,
    badge: null,
    cpuPlan: "rebuild",
    resolvedCpuPlan: null,
    autopick: false,
    lastSeenAt: null,
    ...over,
  };
}

export const member = (n: number, name: string, over: Partial<Seat> = {}) =>
  seat(n, { occupant: "member", displayName: name, teamName: `${name}'s team`, cpuPlan: null, ...over });

export const SEATS = [member(1, "Jo"), member(2, "Sam"), seat(3)];

export const POOL: PlayerEntry[] = [1, 2, 3, 4, 5].map((n) => player(n));

export function pickOf(n: number, pickNo: number, seatNo: number, over: Partial<RoomPick> = {}): RoomPick {
  return { ...taken(player(n), pickNo, seatNo), ...over } as RoomPick;
}

export const rookie = (pickNo: number, seatNo: number): RoomPick => taken(rookiePick(1), pickNo, seatNo);

/** Three teams, snake: picks 1 to 3 made, pick 4 (seat 3) on the clock. */
export function boardProps(over: Partial<BoardProps> = {}): BoardProps {
  return {
    seats: SEATS,
    rounds: 4,
    order: "snake",
    picks: [pickOf(1, 1, 1), pickOf(2, 2, 2), rookie(3, 3)],
    entries: POOL,
    mySeat: 1,
    onClockPickNo: 4,
    latestPickNo: 3,
    ...over,
  };
}
