/**
 * The steal and reach marks a room draws on its picks (design spec 3, P6).
 *
 * Owns only the small shape the board, the list, the log and the pick moment share, and
 * how it is made: from judgePicks in pick-value.ts while the room has its pool, or from
 * the stored steals once the draft is saved. What a steal is stays in pick-value.ts.
 * Pure and safe in the browser.
 */

import { placesPast, type PickJudgment, type PickKind } from "./pick-value";

export interface PickMark {
  kind: PickKind;
  /** Places between his rank and the pick, as printed. Below 0 for a reach. */
  places: number;
}

/** By pick number. A pick near its price is not in it. */
export type PickMarks = ReadonlyMap<number, PickMark>;

export function marksOf(judged: ReadonlyMap<number, PickJudgment>): PickMarks {
  const marks = new Map<number, PickMark>();
  for (const [pickNo, found] of judged) {
    if (found.kind) marks.set(pickNo, { kind: found.kind, places: placesPast(found) });
  }
  return marks;
}

/** The marks of a saved draft. Reaches are not stored, so there are none. */
export function marksOfSteals(
  steals: readonly { pickNo: number; place: number; rank: number; big: boolean }[],
): PickMarks {
  return new Map(
    steals.map((steal) => [steal.pickNo, { kind: steal.big ? "big_steal" : "steal", places: placesPast(steal) }]),
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "5 steals, 3 reaches so far." A saved draft counts its steals alone. */
export function markCountWords(marks: PickMarks, { finished = false, stored = false } = {}): string {
  const reaches = [...marks.values()].filter((mark) => mark.kind === "reach").length;
  const steals = count(marks.size - reaches, "steal", "steals");
  const words = stored ? steals : `${steals}, ${count(reaches, "reach", "reaches")}`;
  return finished ? `${words}.` : `${words} so far.`;
}
