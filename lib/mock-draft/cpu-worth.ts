/**
 * What an entry is worth to one computer team.
 *
 * Owns every adjustment to an entry's stored value: age and rookie picks by mode,
 * injuries, falling past its price, the team's own opinion, waiting on a position, having enough
 * at the position and too many from one NFL team. All of them multiply, and the numbers come
 * from the mode's profile. An entry with no stored value stays null, never zero. Pure.
 */

import { availabilityShare, injuryClass, isOutNow } from "./availability";
import type { CpuModeProfile } from "./cpu-modes";
import { ROSTER_POSITIONS, type RosterPosition } from "./roster-shape";
import { textRandom } from "./seed";
import type { PlayerEntry, PoolEntry } from "./types";

export function storedValue(entry: PoolEntry): number | null {
  return entry.kind === "player" ? entry.value : entry.estimatedValue;
}

/** The stored value with the mode's age and rookie pick numbers applied. */
export function modeValue(entry: PoolEntry, { age, rookiePicks }: CpuModeProfile): number | null {
  const value = storedValue(entry);
  if (value === null) return null;
  if (entry.kind === "rookie_pick") return value * rookiePicks.factor;
  const aged = entry.ageDecimal !== null && entry.ageDecimal >= (entry.position === "RB" ? age.fromRb : age.from);
  return aged ? value * age.factor : value;
}

/** Picks past his price before a fall starts to count, and picks until it counts in full. */
const FALL_STARTS = 4;
const FALL_FULL = 12;

/** How long after his rank and his ADP he is still here. The later of the two is his price. */
export function picksPastPrice(entry: PlayerEntry, pickNo: number): number {
  return pickNo - Math.max(entry.overallRank, entry.adp ?? 0);
}

/**
 * A healthy player still here well after his rank and his ADP is a bargain. The later
 * of the two is his price, so a gap between our rank and ADP is not a fall by itself.
 * pickNo leaves out rookie picks, because rank and ADP count players only.
 */
export function fallFactor(entry: PoolEntry, pickNo: number, bonus: number): number {
  if (bonus === 0 || entry.kind !== "player" || isOutNow(entry) || injuryClass(entry) === "unknown") return 1;
  const past = picksPastPrice(entry, pickNo);
  return 1 + bonus * Math.min(1, Math.max(0, (past - FALL_STARTS) / FALL_FULL));
}

/** However strong the opinion and the lean together, no pick may look silly. */
const OWN_MIND_MIN = 0.75;
const OWN_MIND_MAX = 1.25;

/** This team's own opinion of one player. */
export function tasteFactor(roomId: string, seat: number, entryId: string, spread: number): number {
  if (spread === 0) return 1;
  const random = textRandom(`${roomId}:taste:${seat}:${entryId}`);
  return 1 + spread * 1.15 * (random() + random() + random() - 1.5);
}

/**
 * How much this team likes each position: one roll for each, less their average, so a lean
 * toward one is a lean away from the others. Half a point is a strong lean.
 */
export function positionLeans(roomId: string, seat: number): Record<RosterPosition, number> {
  const random = textRandom(`${roomId}:lean:${seat}`);
  const rolls = ROSTER_POSITIONS.map(() => random());
  const average = rolls.reduce((sum, roll) => sum + roll, 0) / rolls.length;
  return Object.fromEntries(ROSTER_POSITIONS.map((position, i) => [position, rolls[i] - average])) as Record<RosterPosition, number>;
}

/** What that lean does to a player's worth. */
export function positionLeanFactor(roomId: string, seat: number, entry: PoolEntry, spread: number): number {
  if (spread === 0 || entry.kind !== "player" || !(ROSTER_POSITIONS as readonly string[]).includes(entry.position)) return 1;
  return 1 + 2 * spread * positionLeans(roomId, seat)[entry.position as RosterPosition];
}

/**
 * The team's own mind: its opinion of the player and its lean, held close to 1. It comes
 * from the room, the team and the player alone, so it is the same all draft long, two
 * teams on one mode do not want the same names, and an undo does not change it. No
 * opinion lifts a player with a long injury.
 */
export function ownMindFactor(
  roomId: string,
  seat: number,
  entry: PoolEntry,
  { taste, positionLean }: Pick<CpuModeProfile, "taste" | "positionLean">,
): number {
  const factor =
    tasteFactor(roomId, seat, entry.entryId, taste) * positionLeanFactor(roomId, seat, entry, positionLean);
  const most = injuryClass(entry) === "severe" ? 1 : OWN_MIND_MAX;
  return Math.min(most, Math.max(OWN_MIND_MIN, factor));
}

export interface WorthContext {
  roomId: string;
  seat: number;
  profile: CpuModeProfile;
  /** The pick on the clock, rookie picks left out. */
  playerPickNo: number;
  /** Players at or past the target at this position, counting this one. 0 when there is room. */
  overTarget(entry: PoolEntry): number;
  /** Would only back up a quarterback or tight end while a starting spot is open. */
  isEarlyBackup(entry: PoolEntry): boolean;
  /** Counting this one, players past the second at his position from his NFL team. */
  pastTwoFromTeam(entry: PoolEntry): number;
  /** Bench quarterback or tight end picks in a row this would extend. 0 when it extends none. */
  benchRun(entry: PoolEntry): number;
  /** The share of a quarterback's or tight end's worth left while the team waits on one (patience.ts). */
  patience(entry: PoolEntry): number;
  /** False when this mode wants more from a falling player than he gives. */
  wantsFaller(entry: PoolEntry): boolean;
}

/** The worth used for the value signal, the value override and the draw. */
export function teamWorth(entry: PoolEntry, context: WorthContext): number | null {
  const { profile, roomId, seat, playerPickNo } = context;
  const value = modeValue(entry, profile);
  if (value === null) return null;
  return (
    value *
    availabilityShare(entry, profile) *
    fallFactor(entry, playerPickNo, context.wantsFaller(entry) ? profile.fallBonus : 0) *
    ownMindFactor(roomId, seat, entry, profile) *
    context.patience(entry) *
    profile.roster.surplusFactor ** context.overTarget(entry) *
    (context.isEarlyBackup(entry) ? profile.roster.backupFactor : 1) *
    profile.roster.sameTeamFactor ** context.pastTwoFromTeam(entry) *
    profile.roster.benchRunFactor ** context.benchRun(entry)
  );
}
