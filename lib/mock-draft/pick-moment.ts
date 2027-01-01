/**
 * What is said and shown right after a pick (design spec 3, P1 and P2).
 *
 * Owns which pick gets a moment, how big it is, and the facts about a steal, so the panel
 * on screen and the spoken line never differ. What a steal is stays in pick-value.ts.
 * Nothing here waits for anything: it is worked out from picks the room already holds.
 * Pure and safe in the browser.
 */

import { ordinal } from "@/lib/league-team-status";
import { positionNoun } from "@/lib/site";
import { adpPlaces, type PickJudgment } from "./pick-value";
import type { PlayerEntry, PoolEntry, RoomPick, Seat } from "./types";

const MOST_FACTS = 3;

/** "Nice pick" or "Robbery". Null for a pick that is not a steal. */
export function stealTitle(found: PickJudgment | undefined): string | null {
  if (found?.kind === "big_steal") return "Robbery";
  return found?.kind === "steal" ? "Nice pick" : null;
}

/**
 * "Ranked 44th. 120 ranked players went before him." The count leaves out rookie picks,
 * kickers and defenses, so it can differ from the pick number beside it, and says so.
 */
export const rankWords = ({ rank, place }: PickJudgment) =>
  `Ranked ${ordinal(rank)}. ${place - 1} ranked ${place === 2 ? "player" : "players"} went before him.`;

/** The first three facts there are about a steal. */
export function stealFacts(
  pick: RoomPick,
  found: PickJudgment,
  picks: readonly RoomPick[],
  /** Null once the pool is gone. */
  entry: PlayerEntry | null,
  adpPlace: number | null,
): string[] {
  if (pick.kind !== "player") return [];
  const facts = [rankWords(found)];
  if (adpPlace !== null) facts.push(`Usually goes about ${ordinal(adpPlace)}.`);
  if (entry?.positionRank != null) {
    const taken = picks.filter((p) => p.kind === "player" && p.position === pick.position && p.pickNo <= pick.pickNo).length;
    facts.push(`${pick.position}${entry.positionRank}, and the ${ordinal(taken)} ${positionNoun(pick.position)} taken.`);
  }
  const stats = entry?.stats;
  if (stats && stats.season !== null && stats.positionFinish !== null && stats.pointsPerGame !== null) {
    facts.push(
      `Finished ${pick.position}${stats.positionFinish} in ${stats.season}, ${stats.pointsPerGame.toFixed(1)} a game.`,
    );
  }
  return facts.slice(0, MOST_FACTS);
}

/** Whether the reader chose a pick on their own team, for themselves or as the owner. */
export const choseIt = (pick: RoomPick, mySeat: number | null, isOwner: boolean) =>
  mySeat !== null && pick.seat === mySeat && (pick.madeBy === "member" || (pick.madeBy === "owner" && isOwner));

/** Whether someone else chose this pick by hand, and not a computer or a clock that ran out. */
export const chosenByPerson = (pick: RoomPick, seats: readonly Seat[]) =>
  (pick.madeBy === "member" || pick.madeBy === "owner") &&
  seats.some((seat) => seat.seat === pick.seat && seat.occupant === "member" && !seat.autopick);

export interface PickMoment {
  seq: number;
  pick: RoomPick;
  mine: boolean;
  /** True for the large panel: a steal the reader chose. */
  panel: boolean;
  /** "Nice pick", "Robbery" or null. */
  title: string | null;
}

/**
 * The moment for the picks that came in since `afterSeq`. The reader's own newest pick
 * goes first. With none, a steal by another person, but not while the reader is on the
 * clock. A computer's steal is only marked on the board, as an Instant room makes several
 * picks a second. A pick the owner changed is not news.
 */
export function momentFor({
  picks,
  afterSeq,
  mySeat,
  isOwner,
  myTurn,
  seats,
  judged,
}: {
  picks: readonly RoomPick[];
  afterSeq: number;
  mySeat: number | null;
  isOwner: boolean;
  myTurn: boolean;
  seats: readonly Seat[];
  judged: ReadonlyMap<number, PickJudgment>;
}): PickMoment | null {
  const fresh = picks.filter((pick) => pick.seq > afterSeq && !pick.changed).sort((a, b) => b.seq - a.seq);
  const own = fresh.find((pick) => pick.seat === mySeat);
  if (own) {
    const title = stealTitle(judged.get(own.pickNo));
    return {
      seq: own.seq,
      pick: own,
      mine: true,
      // Back on the clock at a turn of the snake, nothing may lie over the list.
      panel: title !== null && !myTurn && choseIt(own, mySeat, isOwner),
      title,
    };
  }
  if (myTurn) return null;
  for (const pick of fresh) {
    const title = stealTitle(judged.get(pick.pickNo));
    if (title && chosenByPerson(pick, seats)) return { seq: pick.seq, pick, mine: false, panel: false, title };
  }
  return null;
}

const KICKERS: Record<RoomPick["madeBy"], string> = {
  member: "You drafted",
  computer: "Autopick drafted",
  timer: "Time ran out, drafted for you",
  owner: "The room owner drafted",
};

/** The small line over the name. */
export function momentKicker({ pick, mine }: PickMoment, teamName: string, isOwner: boolean): string {
  if (!mine) return `${teamName} drafted`;
  return pick.madeBy === "owner" && isOwner ? KICKERS.member : KICKERS[pick.madeBy];
}

/** "Your WR1. Pick 1.10." */
export function ownPickWords(pick: RoomPick, picks: readonly RoomPick[], pickLabel: string): string {
  const at = `Pick ${pickLabel}.`;
  if (pick.kind !== "player") return at;
  const held = picks.filter(
    (p) => p.kind === "player" && p.seat === pick.seat && p.position === pick.position && p.pickNo <= pick.pickNo,
  ).length;
  return `Your ${pick.position}${held}. ${at}`;
}

/** Each player's place by ADP, or null while there is no pool to read it from. */
export const adpPlacesOf = (entries: readonly PoolEntry[]): ReadonlyMap<string, number> | null =>
  entries.length === 0 ? null : adpPlaces(entries);
