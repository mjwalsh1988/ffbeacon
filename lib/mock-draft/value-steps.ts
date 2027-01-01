/**
 * Where value falls sharply at a position (design spec 3, P3).
 *
 * Owns which neighbors in a position's value order have a big drop between them. The
 * pool's own tiers cannot say it: one tier holds dozens of players, so nobody would see
 * a line in the first ten rounds. It uses the whole pool and never who is left, so a room
 * works it out once and a drop stays where it was. Pure and safe in the browser.
 */

import type { LineupSlots, PoolEntry } from "./types";

/** A drop is at least this share of the higher player's value. */
const SMALLEST_DROP = 0.08;
/** The most drops at one position. */
const MOST_DROPS = 6;
/** Players are looked at up to this many times the spots the league starts. */
const DEPTH = 1.5;
/** Players on each side of a drop, so one player alone is never a group. */
const SMALLEST_GROUP = 2;

const POSITIONS = ["QB", "RB", "WR", "TE"] as const;
type StepPosition = (typeof POSITIONS)[number];

/** Spots a position can start in, every flex it fits included. */
function spotsFor(position: StepPosition, lineup: LineupSlots): number {
  const flex = position === "QB" ? 0 : lineup.FLEX;
  return lineup[position] + flex + lineup.SUPER_FLEX;
}

/** The entry ids a big drop comes right after. */
export function valueSteps(pool: readonly PoolEntry[], teams: number, lineup: LineupSlots): ReadonlySet<string> {
  const steps = new Set<string>();
  for (const position of POSITIONS) {
    const players = pool
      .flatMap((entry) =>
        entry.kind === "player" && entry.position === position && entry.value
          ? [{ id: entry.entryId, value: entry.value, rank: entry.overallRank }]
          : [],
      )
      .sort((a, b) => b.value - a.value || a.rank - b.rank)
      .slice(0, Math.ceil(teams * spotsFor(position, lineup) * DEPTH));
    const drops = players
      .slice(0, -1)
      .map(({ id, value }, index) => ({ id, index, share: (value - players[index + 1].value) / value }))
      .filter(({ share }) => share >= SMALLEST_DROP)
      .sort((a, b) => b.share - a.share || a.index - b.index);
    // The largest first, each only where it leaves two or more players on both sides.
    const taken: number[] = [];
    for (const { id, index } of drops) {
      if (taken.length === MOST_DROPS) break;
      const edges = [-1, ...taken, players.length - 1];
      if (edges.some((edge) => Math.abs(edge - index) < SMALLEST_GROUP)) continue;
      taken.push(index);
      steps.add(id);
    }
  }
  return steps;
}

/** "Big drop after this. 3 left above it." */
export function dropWords(left: number): string {
  return `Big drop after this. ${left} left above it.`;
}

/** How much less the next best player left at his position is worth. Null with none, or no value. */
export function nextBestGap(entry: PoolEntry, left: readonly PoolEntry[]): number | null {
  if (entry.kind !== "player" || entry.value === null) return null;
  let next: number | null = null;
  for (const other of left) {
    if (other.kind !== "player" || other.entryId === entry.entryId || other.position !== entry.position) continue;
    if (other.value !== null && (next === null || other.value > next)) next = other.value;
  }
  return next === null ? null : entry.value - next;
}

/** The highest value among the players left, which every value bar is measured against. */
export function topValue(left: readonly PoolEntry[]): number {
  return left.reduce((most, entry) => (entry.kind === "player" ? Math.max(most, entry.value ?? 0) : most), 0);
}

/** Which side of its position's drops each player is on: 0 above the first, then 1, and so on. */
export function valueGroups(pool: readonly PoolEntry[], steps: ReadonlySet<string>): ReadonlyMap<string, number> {
  const groups = new Map<string, number>();
  const at = new Map<string, number>();
  const players = pool
    .flatMap((entry) => (entry.kind === "player" ? [entry] : []))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || a.overallRank - b.overallRank);
  for (const { entryId, position } of players) {
    const group = at.get(position) ?? 0;
    groups.set(entryId, group);
    if (steps.has(entryId)) at.set(position, group + 1);
  }
  return groups;
}

/**
 * Where a list of one position crosses a drop, as the players listed above it by the
 * index of the last of them. The list may be in another order, such as ADP, so a drop is
 * there only when everyone above it is on its upper side and everyone below is not.
 */
export function dropsInList(ids: readonly string[], groups: ReadonlyMap<string, number>): ReadonlyMap<number, number> {
  const found = new Map<number, number>();
  const group = ids.map((id) => groups.get(id) ?? 0);
  const lowestFrom = [...group];
  for (let i = group.length - 2; i >= 0; i -= 1) lowestFrom[i] = Math.min(group[i], lowestFrom[i + 1]);
  let highest = -1;
  for (let i = 0; i < group.length - 1; i += 1) {
    highest = Math.max(highest, group[i]);
    if (highest < lowestFrom[i + 1]) found.set(i, i + 1);
  }
  return found;
}
