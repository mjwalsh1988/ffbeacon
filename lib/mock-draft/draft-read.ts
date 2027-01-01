/**
 * What the room tells one drafter beyond the list: who is likely gone before their next
 * pick, how thin each position runs, and what that means for their queue (design spec 3, 3A).
 *
 * Owns putting gone-before.ts and starter-need.ts together for a room, for the screen and
 * for the spoken lines, so both always say the same. Also owns the wording about a queued
 * player who is at risk or taken. Pure.
 */

import { goneBefore, nextTurnOf, type GoneLevel, type NextTurn } from "./gone-before";
import { pickLabel } from "./order";
import type { RosterPosition } from "./roster-shape";
import { positionSupply, requiredStarters, starterNeed, startsTwoQuarterbacks, type PositionSupply } from "./starter-need";
import type { DraftOrderType, LineupSlots, PlayerEntry, PoolEntry, RoomPick } from "./types";

export interface ReadRoom {
  entries: readonly PoolEntry[];
  /** From rankedPool. */
  ranked: readonly PoolEntry[];
  picks: readonly RoomPick[];
  teams: number;
  rounds: number;
  draftOrder: DraftOrderType;
  lineup: LineupSlots;
  isSuperflex: boolean;
}

/** The reader's next turn and the mark of each player left. */
export function goneRead(room: ReadRoom, seat: number): { turn: NextTurn | null; marks: ReadonlyMap<string, GoneLevel> } {
  const turn = nextTurnOf({ ...room, seat });
  if (!turn) return { turn, marks: new Map() };
  const need = starterNeed(room.lineup, startsTwoQuarterbacks(room.isSuperflex, room.lineup));
  return { turn, marks: goneBefore({ ranked: room.ranked, picks: room.picks, seats: turn.seats, need }) };
}

const required = ({ lineup, isSuperflex }: ReadRoom) =>
  requiredStarters(lineup, startsTwoQuarterbacks(isSuperflex, lineup));

export function supplyRead(room: ReadRoom): PositionSupply[] {
  const { entries, picks, teams } = room;
  const taken = new Set(picks.map((pick) => pick.entryId));
  // Rookie picks never count here, so the shared id of a class does no harm.
  const board = entries.filter((entry) => !taken.has(entry.entryId));
  return positionSupply({ pool: entries, board, picks, teams, need: required(room) });
}

/** The positions where a team still has a required starting spot open. */
export function openPositions(room: ReadRoom, seat: number): ReadonlySet<RosterPosition> {
  const need = required(room);
  const held = (position: RosterPosition) =>
    room.picks.filter((pick) => pick.seat === seat && pick.kind === "player" && pick.position === position).length;
  return new Set((Object.keys(need) as RosterPosition[]).filter((position) => held(position) < need[position]));
}

/** The queued players who are likely gone, in queue order. */
export function queueAtRisk(
  entries: readonly PoolEntry[],
  queue: readonly string[],
  marks: ReadonlyMap<string, GoneLevel>,
): PlayerEntry[] {
  const risky = new Set(queue.filter((id) => marks.get(id) === "likely"));
  if (risky.size === 0) return [];
  const found = new Map(entries.flatMap((entry) => (entry.kind === "player" && risky.has(entry.entryId) ? [[entry.entryId, entry] as const] : [])));
  return queue.flatMap((id) => found.get(id) ?? []);
}

/** "A", "A and B", or "A, B and 2 more". */
export function nameList(names: readonly string[], most = 2): string {
  const more = names.length - most;
  if (more > 0) return `${names.slice(0, most).join(", ")} and ${more} more`;
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export const riskLine = (names: readonly string[]) => `${nameList(names)} may not last to your next pick.`;

/** Picks of queued players by other teams. A queued rookie pick moves on to the next one, so it is never taken. */
export function takenFromQueue(
  picks: readonly RoomPick[],
  queue: ReadonlySet<string>,
  mySeat: number | null,
): (RoomPick & { kind: "player" })[] {
  if (mySeat === null || queue.size === 0) return [];
  return picks.filter(
    (pick): pick is RoomPick & { kind: "player" } =>
      pick.kind === "player" && pick.seat !== mySeat && queue.has(pick.entryId),
  );
}

/** "Taken by Team 4 at 2.07" */
export const takenLine = (teamName: string, pickNo: number, teams: number) =>
  `Taken by ${teamName} at ${pickLabel(pickNo, teams).short.slice(1)}`;

/** "Taken from your queue: A, B and C." For several at once, which would be a pile of lines. */
export const lostLine = (names: readonly string[]) => {
  const list = nameList(names, 3);
  return `Taken from your queue: ${list}${list.endsWith(".") ? "" : "."}`;
};

/** True until every team has had a pick since this one. */
export const takenLately = (pickNo: number, currentPickNo: number | null, teams: number) =>
  currentPickNo !== null && currentPickNo - pickNo <= teams;
