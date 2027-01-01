/**
 * The "Read the room" summary (design spec 13.4).
 *
 * Owns the wording of the spoken summary: who is on the clock, the time left,
 * the last three picks, the reader's next pick and who may be gone by then. Pure.
 */

import { currentPickNo, pickedName, seatLabel, sentence } from "./announce-lines";
import { timeLeftWords } from "./clock-words";
import { nameList } from "./draft-read";
import { nextPickNoForSeat, picksUntilSeat, roundForPick, seatForRoomPick } from "./order";
import type { DraftOrderType, PickTimerSeconds, RoomPick, RoomStatus, Seat } from "./types";

export interface RoomSummaryInput {
  status: RoomStatus;
  /** Null for a watcher. */
  mySeat: number | null;
  /** Milliseconds left on the pick. Null when unknown or with no timer. */
  msLeft: number | null;
  pickTimerSeconds: PickTimerSeconds;
  teams: number;
  rounds: number;
  draftOrder: DraftOrderType;
  seats: readonly Seat[];
  picks: readonly RoomPick[];
  /** Names of players likely gone before the reader's next pick, best first. */
  likelyGone?: readonly string[];
}

const LAST_PICKS_HEADING = ["Last pick", "Last two picks", "Last three picks"];

function plural(amount: number, word: string): string {
  return `${amount} ${word}${amount === 1 ? "" : "s"}`;
}

export function roomSummaryText(input: RoomSummaryInput): string {
  const { status, mySeat, teams, rounds, draftOrder, seats, picks } = input;
  if (status === "lobby") return "The draft has not started.";
  if (status === "closed") return "The room is closed.";
  const current = currentPickNo(picks, teams, rounds);
  if (status === "complete" || current === null) return "The draft is finished.";

  const parts: string[] = [];
  const onClock = seatForRoomPick(current, teams, draftOrder);
  const who = onClock === mySeat ? "You are" : `${seatLabel(seats, onClock)} is`;
  parts.push(`${who} on the clock, pick ${current}, round ${roundForPick(current, teams)}.`);

  if (status === "paused") parts.push("The draft is paused.");
  else if (input.pickTimerSeconds === null) parts.push("No timer.");
  else if (input.msLeft === null) parts.push("The time left is not known.");
  else parts.push(input.msLeft > 0 ? timeLeftWords(input.msLeft) : "The time has run out.");

  const last = [...picks].sort((a, b) => b.pickNo - a.pickNo).slice(0, 3);
  if (last.length === 0) {
    parts.push("No picks yet.");
  } else {
    const lines = last.map((pick) =>
      sentence(`${pick.pickNo}, ${pickedName(pick, picks, teams)} to ${seatLabel(seats, pick.seat)}`),
    );
    parts.push(`${LAST_PICKS_HEADING[last.length - 1]}: ${lines.join(" ")}`);
  }

  if (mySeat === null) {
    parts.push("You are watching.");
    return parts.join(" ");
  }
  // On the reader's own turn, "next" is the pick after this one.
  const made = new Set(picks.map((pick) => pick.pickNo));
  if (onClock === mySeat) made.add(current);
  const next = nextPickNoForSeat(mySeat, current, teams, rounds, draftOrder, made);
  if (next === null) {
    parts.push("You have no picks left.");
  } else {
    const between = picksUntilSeat(mySeat, current, teams, rounds, draftOrder, made) ?? 0;
    const away = between + (onClock === mySeat ? 1 : 0);
    parts.push(`Your next pick is ${next}, in ${plural(away, "pick")}.`);
    const gone = input.likelyGone?.slice(0, 3) ?? [];
    if (gone.length > 0) parts.push(sentence(`Likely gone before your next pick: ${nameList(gone, 3)}`));
  }
  return parts.join(" ");
}
