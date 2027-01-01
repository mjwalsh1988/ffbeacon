/**
 * Rookie picks in a mock draft (plan sections 6.3 and 9.3).
 *
 * Owns which rookie class is next, what number each rookie pick has, and what
 * each exact slot is estimated to be worth. A pick
 * row stores only the class year; the number comes from ordering the room's
 * rookie picks by seq, so every change, removal or rollback renumbers the rest.
 *
 * The class is the calendar year until May 1
 * Eastern time (the NFL draft has happened by then), then the year after. This
 * is deliberately not currentNflSeason(), which rolls over on March 1.
 */

import { SITE_TIME_ZONE } from "@/lib/datetime";
import { positionFromDraftSlot } from "@/lib/league-pick-position";
import { rookiePickEntryId, type PoolEntry, type RookiePickEntry, type RoomPick } from "./types";

/** First month (1-based) in which the next year's class is the next one. */
export const ROOKIE_CLASS_CUTOVER_MONTH = 5;

const EASTERN_YEAR_MONTH = new Intl.DateTimeFormat("en-US", {
  timeZone: SITE_TIME_ZONE,
  year: "numeric",
  month: "numeric",
});

/**
 * The next rookie class year. A whole-number override (the admin setting) from
 * 2000 to 2100 wins; anything else is ignored.
 */
export function nextRookieClassYear(now: Date, override?: number | null): number {
  if (typeof override === "number" && Number.isInteger(override) && override >= 2000 && override <= 2100) {
    return override;
  }
  const parts = EASTERN_YEAR_MONTH.formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  return month >= ROOKIE_CLASS_CUTOVER_MONTH ? year + 1 : year;
}

export interface RookiePickNumber {
  round: number;
  /** Position within the rookie round, 1 to the team count. */
  slot: number;
}

/** The number of the rookie pick taken after `taken` others. */
function numberAfter(taken: number, teams: number): RookiePickNumber {
  return { round: Math.floor(taken / teams) + 1, slot: (taken % teams) + 1 };
}

/** "2027 1.01" */
export function rookiePickLabel(classYear: number, { round, slot }: RookiePickNumber): string {
  return `${classYear} ${round}.${String(slot).padStart(2, "0")}`;
}

export function countRookiePicks(picks: readonly RoomPick[]): number {
  return picks.filter((pick) => pick.kind === "rookie_pick").length;
}

/** Each made rookie pick's number, by pickNo. Pass every pick in the room. */
export function numberRookiePicks(picks: readonly RoomPick[], teams: number): Map<number, RookiePickNumber> {
  const taken = picks.filter((pick) => pick.kind === "rookie_pick").sort((a, b) => a.seq - b.seq);
  return new Map(taken.map((pick, index) => [pick.pickNo, numberAfter(index, teams)]));
}

/** Every rookie pick of the class in order, for the pool snapshot. */
export function buildRookiePickEntries(
  classYear: number,
  teams: number,
  rookieRounds: number,
  /** Null when there is no market value for that pick. */
  estimatedValueFor: (number: RookiePickNumber) => number | null,
): RookiePickEntry[] {
  return Array.from({ length: teams * rookieRounds }, (_, index) => {
    const number = numberAfter(index, teams);
    return {
      kind: "rookie_pick",
      entryId: rookiePickEntryId(classYear),
      classYear,
      ...number,
      estimatedValue: estimatedValueFor(number),
    };
  });
}

/**
 * The rookie picks still on offer, in order, once `taken` have been made. Only
 * the first can be drafted.
 */
export function remainingRookiePicks(
  entries: readonly PoolEntry[],
  taken: number,
  teams: number,
): RookiePickEntry[] {
  return entries
    .filter((entry) => entry.kind === "rookie_pick")
    .filter((entry) => (entry.round - 1) * teams + entry.slot > taken)
    .sort((a, b) => a.round - b.round || a.slot - b.slot);
}

/** One stored market value: a third of one rookie round. */
export interface RookieBucketValue {
  round: number;
  bucket: "early" | "mid" | "late";
  value: number;
}

/**
 * Averages neighbors that are out of order (a later third worth more than an
 * earlier one) until none are, weighted by the slots each covers. Without this
 * one low early value would pull every later pick down with it.
 */
function smooth(points: readonly { x: number; y: number; count: number }[]) {
  const blocks: { y: number; count: number; xs: number[] }[] = [];
  for (const { x, y, count } of points) {
    const block = { y, count, xs: [x] };
    let before = blocks.at(-1);
    while (before && before.y < block.y) {
      block.y = (before.y * before.count + block.y * block.count) / (before.count + block.count);
      block.count += before.count;
      block.xs.unshift(...before.xs);
      blocks.pop();
      before = blocks.at(-1);
    }
    blocks.push(block);
  }
  return blocks.flatMap((block) => block.xs.map((x) => ({ x, y: block.y })));
}

/**
 * An estimated value for every exact rookie slot (plan 6.3).
 *
 * Stored values cover a third of a round each, so each sits at the middle of its
 * third and the slots between two middles are read off a straight line, across
 * the round boundary too. Slots before the first middle or after the last carry
 * on along the nearest line. Values are whole numbers, strictly lower at each
 * later pick. A slot whose own third has no stored value is null, never zero.
 */
export function estimateRookiePickValues(
  buckets: readonly RookieBucketValue[],
  teams: number,
  rookieRounds: number,
): (number: RookiePickNumber) => number | null {
  const total = teams * rookieRounds;
  const slots = Array.from({ length: total }, (_, index) => {
    const { round, slot } = numberAfter(index, teams);
    const bucket = positionFromDraftSlot(slot, teams);
    const stored = buckets.find((b) => b.round === round && b.bucket === bucket);
    return { index, key: `${round}|${bucket}`, value: stored ? stored.value : null };
  });

  // One point per stored third: its mean position and its value.
  const thirds = new Map<string, { sum: number; count: number; value: number }>();
  for (const { index, key, value } of slots) {
    if (value === null) continue;
    const third = thirds.get(key) ?? { sum: 0, count: 0, value };
    third.sum += index;
    third.count += 1;
    thirds.set(key, third);
  }
  const points = smooth([...thirds.values()].map((t) => ({ x: t.sum / t.count, y: t.value, count: t.count })));

  const lineAt = (x: number): number => {
    if (points.length === 1) return points[0].y;
    const next = points.findIndex((point) => point.x >= x);
    const right = next === -1 ? points.length - 1 : Math.max(1, next);
    const a = points[right - 1];
    const b = points[right];
    return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  };

  let previous = Number.POSITIVE_INFINITY;
  const values = slots.map(({ index, value }) => {
    if (value === null) return null;
    // At least one for each pick still to come, so later ones can stay lower.
    const estimate = Math.min(Math.max(Math.round(lineAt(index)), total - index), previous - 1);
    previous = estimate;
    return estimate;
  });

  return ({ round, slot }) => values[(round - 1) * teams + slot - 1] ?? null;
}
