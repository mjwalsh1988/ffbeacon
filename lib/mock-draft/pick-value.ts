/**
 * What makes a pick a steal or a reach (design spec 3, part 0).
 *
 * Owns the one rule every steal and reach on the site uses: the live room, the stored
 * results, the results page and the share card. It counts places, not value. A pick is
 * measured twice, by FF Beacon rank and by Sleeper ADP, and both have to agree, so a
 * player who is an oddity of one list is not called a steal. With no ADP, which is so
 * for every draft already finished, rank alone decides.
 *
 * Rookie picks are left out of every count, because player ranks do not count them
 * either. So are kickers and defenses: teams take them last whatever their rank says,
 * and every one of them ranks below where a draft ends, so counting them would hand each
 * later player places he did not fall.
 *
 * The bar grows through a draft, so steals are put in order by how far past it they are
 * (compareSteals), never by places alone: late bench players would win every time.
 * `gap` is what a pick is judged by. What is printed is the plain number of places
 * between the rank and the pick (placesPast), because those two stand beside it. Wherever
 * steals are listed, the measure they are in order by is printed too (timesMark), or a
 * steal with fewer places would look wrong over one with more.
 *
 * Pure and safe in the browser.
 */

import type { PlayerRoomPick, PoolEntry, RoomPick } from "./types";

export type PickKind = "steal" | "big_steal" | "reach";

export interface PickJudgment {
  /** Players drafted before this pick, plus one. Rookie picks, kickers and defenses do not count. */
  place: number;
  /** FF Beacon rank when the draft started. */
  rank: number;
  /** Places between the two. Above 0 he lasted past his rank, below 0 he went early. */
  rankGap: number;
  /** The places both measures agree on, with the same sign. 0 when they disagree. */
  gap: number;
  /** Null for a pick near its price. */
  kind: PickKind | null;
}

const MIN_BAR = 5;
const BAR_PERCENT = 15;

/** The places a pick has to be off by at this point of a draft. */
export function pickBar(place: number): number {
  // Whole numbers first, so 140 gives 21 and not a hair over it.
  return Math.max(MIN_BAR, Math.ceil((place * BAR_PERCENT) / 100));
}

/** True for a position that has steals and reaches. */
export function isJudged(position: string): boolean {
  return position !== "K" && position !== "DEF";
}

export function judgePick(pick: {
  place: number;
  overallRank: number;
  /** His place in the pool by ADP. Null with no ADP. */
  adpPlace: number | null;
}): PickJudgment {
  const { place, overallRank, adpPlace } = pick;
  const rankGap = place - overallRank;
  const adpGap = adpPlace === null ? rankGap : place - adpPlace;
  const gap =
    rankGap > 0 && adpGap > 0 ? Math.min(rankGap, adpGap) : rankGap < 0 && adpGap < 0 ? Math.max(rankGap, adpGap) : 0;
  const bar = pickBar(place);
  const kind = gap >= bar * 2 ? "big_steal" : gap >= bar ? "steal" : gap <= -bar ? "reach" : null;
  return { place, rank: overallRank, rankGap, gap, kind };
}

/** Judged by gap, and put in order by it. */
interface Measured {
  place: number;
  gap: number;
}

/** How far past the bar a gap is. 1 is just a steal, 2 a big one. */
function strength({ place, gap }: Measured): number {
  return gap / pickBar(place);
}

/** The better pick first: furthest past the bar, then more places. */
function compareMeasured(a: Measured, b: Measured): number {
  return strength(b) - strength(a) || b.gap - a.gap;
}

/** What steals are in order by, to one decimal: 2.4 is 2.4 times the places a steal needs there. */
export function timesMark(steal: Measured): number {
  return Math.round(strength(steal) * 10) / 10;
}

/** "2.4 times the steal mark". Pass timesMark. STEAL_ORDER_WORDS says what the mark is. */
export function markWords(times: number): string {
  return `${times.toFixed(1)} times the steal mark`;
}

/** The order of steals everywhere, best first. */
export function compareSteals(a: Measured & { pickNo: number }, b: Measured & { pickNo: number }): number {
  return compareMeasured(a, b) || a.pickNo - b.pickNo;
}

/** The places a steal is printed with: always the rank and the place beside it, taken apart. */
export function placesPast({ place, rank }: { place: number; rank: number }): number {
  return place - rank;
}

/**
 * Each player's place in the pool by ADP, by player id. Players with no ADP, kickers and
 * defenses are left out.
 */
export function adpPlaces(pool: readonly PoolEntry[]): Map<string, number> {
  const priced = pool.flatMap((entry) =>
    entry.kind === "player" && isJudged(entry.position) && entry.adp !== null && entry.adp > 0
      ? [{ id: entry.playerId, adp: entry.adp, rank: entry.overallRank }]
      : [],
  );
  priced.sort((a, b) => a.adp - b.adp || a.rank - b.rank);
  return new Map(priced.map(({ id }, index) => [id, index + 1]));
}

/**
 * Every player pick in a room, by pick number. Kickers, defenses and rookie picks are not
 * in it. Leave adp out once the pool is gone.
 */
export function judgePicks(
  picks: readonly RoomPick[],
  adp: ReadonlyMap<string, number> = new Map(),
): Map<number, PickJudgment> {
  const judged = new Map<number, PickJudgment>();
  const players = picks
    .flatMap((pick) => (pick.kind === "player" && isJudged(pick.position) ? [pick] : []))
    .sort((a, b) => a.pickNo - b.pickNo);
  players.forEach((pick, index) => {
    judged.set(
      pick.pickNo,
      judgePick({ place: index + 1, overallRank: pick.overallRank, adpPlace: adp.get(pick.playerId) ?? null }),
    );
  });
  return judged;
}

/** "1 place" or "77 places" */
export function placesWords(count: number): string {
  return `${count} ${count === 1 ? "place" : "places"}`;
}

/** "23 places after his rank", "9 places before his rank" or "right at his rank". */
export function rankGapWords(rankGap: number): string {
  if (rankGap === 0) return "right at his rank";
  return `${placesWords(Math.abs(rankGap))} ${rankGap > 0 ? "after" : "before"} his rank`;
}

/** "Steal, 77 places". Pass placesPast, never the gap. */
export function stealWords(places: number, big = false): string {
  return `${big ? "Big steal" : "Steal"}, ${placesWords(places)}`;
}

/** What a steal is, said the same way wherever steals are listed. */
export const STEAL_RULE_WORDS =
  "A steal is a player who lasted well past his rank, and past his usual spot by Sleeper ADP when there is one. That means 5 places or more early in a draft, and more as the draft goes on. Kickers, defenses and rookie picks are not counted.";

/** What puts steals in order, for under the rule. */
export const STEAL_ORDER_WORDS =
  "The places a steal needs at that point of the draft are the steal mark. The best steal is the one that passed its mark the most times over, so 20 places early can beat 30 places late. When there is ADP, the smaller of the places past his rank and past his usual spot is counted.";

/** One pick of a team with what it was judged by. */
export interface TeamPick {
  playerId: string;
  place: number;
  gap: number;
  pick: PlayerRoomPick;
  found: PickJudgment;
}

/** A team's best three picks from the saved picks and the stored steals, for every place that names one. */
export function teamBestPicks(
  picks: readonly RoomPick[],
  steals: readonly { seat: number; playerId: string }[] | null,
  seat: number,
): TeamPick[] {
  const judged = judgePicks(picks);
  const measured = picks.flatMap((pick) => {
    const found = pick.kind === "player" && pick.seat === seat ? judged.get(pick.pickNo) : undefined;
    return pick.kind === "player" && found ? [{ playerId: pick.playerId, place: found.place, gap: found.rankGap, pick, found }] : [];
  });
  return bestPicks(measured, (steals ?? []).filter((steal) => steal.seat === seat));
}

const BEST_SHOWN = 3;

/**
 * A team's best three picks: its steals in the order given, then the picks that did best
 * against the same bar. A pick with no gap was not measured and is left out.
 */
export function bestPicks<T extends { playerId: string | null; place: number | null; gap: number | null }>(
  measured: readonly T[],
  steals: readonly { playerId: string }[],
): T[] {
  const order = new Map(steals.map((steal, index) => [steal.playerId, index]));
  return measured
    .flatMap((row) =>
      row.place === null || row.gap === null
        ? []
        : [{ row, place: row.place, gap: row.gap, steal: order.get(row.playerId ?? "") ?? steals.length }],
    )
    .sort((a, b) => a.steal - b.steal || compareMeasured(a, b))
    .slice(0, BEST_SHOWN)
    .map(({ row }) => row);
}
