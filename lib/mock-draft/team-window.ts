/**
 * Whether a team is built to win now or later (design spec 3, part 3 item 5).
 *
 * Owns a team's age with each player counted by his value, the same for the room, and
 * where the gap between them puts the needle. The cut points are measured on simulated
 * drafts (scripts/mock-draft-reads-sim.ts). Pure.
 */

import { numberRookiePicks } from "./rookie-picks";
import { poolEntryKey, type PoolEntry, type RoomPick } from "./types";

/** A rookie pick becomes a player about this old. */
export const ROOKIE_PICK_AGE = 22;
/** Below this many players and picks with a value, one of them moves the needle too far. */
export const MIN_COUNTED = 5;

/** The age of each team by seat, with every player and rookie pick counted by value. */
export function teamAges(
  entries: readonly PoolEntry[],
  picks: readonly RoomPick[],
  teams: number,
): ReadonlyMap<number, { age: number; counted: number }> {
  const byKey = new Map(entries.map((entry) => [poolEntryKey(entry), entry]));
  const numbers = numberRookiePicks(picks, teams);
  const sums = new Map<number, { years: number; value: number; counted: number }>();
  for (const pick of picks) {
    const number = numbers.get(pick.pickNo);
    const key = pick.kind === "player" ? pick.entryId : number && `${pick.entryId}:${number.round}:${number.slot}`;
    const entry = key ? byKey.get(key) : undefined;
    const age = !entry ? null : entry.kind === "player" ? entry.ageDecimal : ROOKIE_PICK_AGE;
    const value = !entry ? null : entry.kind === "player" ? entry.value : entry.estimatedValue;
    if (age === null || !value) continue;
    const sum = sums.get(pick.seat) ?? { years: 0, value: 0, counted: 0 };
    sums.set(pick.seat, { years: sum.years + age * value, value: sum.value + value, counted: sum.counted + 1 });
  }
  return new Map([...sums].map(([seat, { years, value, counted }]) => [seat, { age: years / value, counted }]));
}

/** This many years older or younger than the room is a plan, and less is not. */
export const WINDOW_CUT = 1;
/** The needle is at the end of the scale this many years from the room. */
const WINDOW_REACH = 3;
/** Before this many picks a team's age still moves a lot. */
export const SETTLED_PICKS = 8;

export type WindowLean = "now" | "even" | "later";

export const WINDOW_WORDS: Record<WindowLean, string> = {
  now: "Leaning win now",
  even: "In between",
  later: "Leaning build",
};

export interface TeamWindow {
  lean: WindowLean;
  /** One decimal, as shown. */
  age: string;
  roomAge: string;
  /** Where the needle is, from 0 at win now to 1 at build. */
  at: number;
  /** True while a few more picks can still swing it. */
  early: boolean;
}

/** Null until the team has enough players, or with no other team to compare with. */
export function teamWindow(ages: ReturnType<typeof teamAges>, seat: number): TeamWindow | null {
  const mine = ages.get(seat);
  if (!mine || mine.counted < MIN_COUNTED || ages.size < 2) return null;
  const room = [...ages.values()].reduce((sum, { age }) => sum + age, 0) / ages.size;
  const gap = mine.age - room;
  return {
    lean: gap >= WINDOW_CUT ? "now" : gap <= -WINDOW_CUT ? "later" : "even",
    age: mine.age.toFixed(1),
    roomAge: room.toFixed(1),
    at: 0.5 - Math.min(1, Math.max(-1, gap / WINDOW_REACH)) / 2,
    early: mine.counted < SETTLED_PICKS,
  };
}
