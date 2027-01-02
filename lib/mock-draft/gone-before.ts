/**
 * Who is likely drafted before a team picks again (design spec 3, 3A.1).
 *
 * Owns the next turn of a team, the picks other teams make before it, and the estimate
 * for each player left. It goes by things anyone in the room can see: his place among the
 * players left by FF Beacon rank and by average draft position, how many picks come first,
 * how full the teams making them are at his position, whether he is listed out, and that teams
 * wait on quarterbacks and tight ends. It never reads the modes or weights of the computer
 * teams. The limits are measured on simulated drafts (scripts/mock-draft-reads-sim.ts). Pure.
 */

import { isOutNow } from "./availability";
import { nextPickNoForSeat, seatForRoomPick, totalPicks } from "./order";
import { orderPool } from "./orderings";
import type { RosterPosition } from "./roster-shape";
import type { DraftOrderType, PoolEntry, RoomPick } from "./types";

export type GoneLevel = "likely" | "maybe" | "safe";

export const GONE_WORDS: Record<GoneLevel, string> = {
  likely: "Likely gone",
  maybe: "Could go",
  safe: "Should be there",
};

export const GONE_EXPLAINER =
  "Likely gone, could go and should be there are our estimate for your next pick, from rank, ADP and what the teams before you still need. Players do go early. No words means he is further down the list.";

/** With fewer picks than this to wait, the wait says enough and no one is marked. */
export const MIN_BETWEEN = 3;

/**
 * A player's score is his place among the players left over the picks that come first, with
 * steps added for what holds teams back. Under 1 he goes inside those picks.
 */
export interface GoneRule {
  /** Under this score a player is likely gone, and so on. From `safe` up he has no mark. */
  likely: number;
  maybe: number;
  safe: number;
  /** The share of his place that comes from average draft position. */
  adpShare: number;
  /** Added for each player the teams in between hold, on average, past one short of their need. */
  full: number;
  /** Added for a player listed out. */
  out: number;
  /** Added for a quarterback or tight end, whom most teams put off. */
  waits: number;
}
export const GONE_RULE: GoneRule = {
  likely: 1,
  maybe: 2.5,
  safe: 3,
  adpShare: 0.3,
  full: 0.4,
  out: 1,
  waits: 0.3,
};
/** Teams this far past their need hold back no more than this. */
const MOST_FULL = 4;

export interface NextTurn {
  /** The pick this is about: the one after this one when the team is on the clock. */
  pickNo: number;
  onClock: boolean;
  /** The seat of each pick other teams make first, in order. */
  seats: number[];
}

/** Null when the team has no pick to wait for. */
export function nextTurnOf({
  seat,
  picks,
  teams,
  rounds,
  draftOrder,
}: {
  seat: number;
  picks: readonly RoomPick[];
  teams: number;
  rounds: number;
  draftOrder: DraftOrderType;
}): NextTurn | null {
  const made = new Set(picks.map((pick) => pick.pickNo));
  let current = 1;
  while (made.has(current)) current += 1;
  if (current > totalPicks(teams, rounds)) return null;
  const onClock = seatForRoomPick(current, teams, draftOrder) === seat;
  const from = onClock ? current + 1 : current;
  const pickNo = nextPickNoForSeat(seat, from, teams, rounds, draftOrder, made);
  if (pickNo === null) return null;
  const seats: number[] = [];
  for (let at = from; at < pickNo; at += 1) if (!made.has(at)) seats.push(seatForRoomPick(at, teams, draftOrder));
  return { pickNo, onClock, seats };
}

/**
 * The whole pool by FF Beacon rank with each rookie pick at its place, whatever order the
 * reader lists it in. It never changes during a draft, so work it out once.
 */
export function rankedPool(entries: readonly PoolEntry[], teams: number): PoolEntry[] {
  return orderPool(entries, { id: "values", formatSlug: null }, { teams }).rows.map((row) => row.entry);
}

/**
 * The mark for each player left, by entry id, best rank first. A player far enough down
 * has none, and neither do kickers, defenses and rookie picks.
 */
export function goneBefore({
  ranked,
  picks,
  seats,
  need,
  rule = GONE_RULE,
}: {
  /** From rankedPool. */
  ranked: readonly PoolEntry[];
  picks: readonly RoomPick[];
  /** From nextTurnOf. */
  seats: readonly number[];
  /** Starters one team needs at each position (starterNeed). */
  need: Record<RosterPosition, number>;
  rule?: GoneRule;
}): ReadonlyMap<string, GoneLevel> {
  const marks = new Map<string, GoneLevel>();
  const wait = seats.length;
  if (wait < MIN_BETWEEN) return marks;

  const taken = new Set<string>();
  const held = new Map<string, number>();
  let rookiePicksTaken = 0;
  for (const pick of picks) {
    if (pick.kind === "rookie_pick") {
      rookiePicksTaken += 1;
      continue;
    }
    taken.add(pick.entryId);
    const key = `${pick.seat}:${pick.position}`;
    held.set(key, (held.get(key) ?? 0) + 1);
  }
  const teamsFirst = [...new Set(seats)];
  const fullness = new Map<string, number>();
  const fullAt = (position: string) => {
    let step = fullness.get(position);
    if (step === undefined) {
      const over = teamsFirst.reduce(
        (sum, seat) => sum + (held.get(`${seat}:${position}`) ?? 0) - (need[position as RosterPosition] ?? 0),
        0,
      );
      step = rule.full * Math.min(MOST_FULL, Math.max(0, over / teamsFirst.length + 1));
      fullness.set(position, step);
    }
    return step;
  };

  // No one past this can score low enough for a mark.
  const reach = Math.ceil(wait * rule.safe);
  const left = ranked.filter((entry) => {
    if (entry.kind === "player") return !taken.has(entry.entryId);
    if (rookiePicksTaken === 0) return true;
    rookiePicksTaken -= 1;
    return false;
  });
  const byAdp = left
    .flatMap((entry) => (entry.kind === "player" && entry.adp !== null ? [{ id: entry.entryId, adp: entry.adp }] : []))
    .sort((a, b) => a.adp - b.adp);
  const adpPlace = new Map(byAdp.slice(0, reach).map(({ id }, index) => [id, index + 1]));
  const adpShare = byAdp.length > 0 ? rule.adpShare : 0;

  left.slice(0, reach).forEach((entry, index) => {
    if (entry.kind !== "player" || entry.position === "K" || entry.position === "DEF") return;
    const place = (1 - adpShare) * (index + 1) + adpShare * (adpPlace.get(entry.entryId) ?? reach);
    const putOff = entry.position === "QB" || entry.position === "TE" ? rule.waits : 0;
    const score = place / wait + fullAt(entry.position) + (isOutNow(entry) ? rule.out : 0) + putOff;
    if (score >= rule.safe) return;
    marks.set(entry.entryId, score < rule.likely ? "likely" : score < rule.maybe ? "maybe" : "safe");
  });
  return marks;
}
