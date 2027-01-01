/** Test data for the draft card tests only: a four team draft, seen from team 2. */

import type { DraftGrade } from "@/lib/on-the-clock/draft-grade";
import { buildDraftCard, type DraftCardData, type DraftCardInput } from "./draft-card";
import type { RoomPick } from "./types";

export function cardPick(id: string, pickNo: number, over: Record<string, unknown> = {}): RoomPick {
  return {
    kind: "player",
    pickNo,
    round: Math.ceil(pickNo / 4),
    seat: 2,
    seq: pickNo,
    pickedAt: "2026-12-31T00:30:00Z",
    madeBy: "member",
    changed: false,
    entryId: `p:${id}`,
    playerId: id,
    name: `Player ${id}`,
    position: "RB",
    nflTeam: "BAL",
    overallRank: pickNo,
    value: 1000,
    ...over,
  } as RoomPick;
}

function rookie(pickNo: number, seat: number): RoomPick {
  const { pickedAt, madeBy, changed, round, seq } = cardPick("r", pickNo);
  return { kind: "rookie_pick", pickNo, round, seat, seq, pickedAt, madeBy, changed, entryId: "r:2027", classYear: 2027 };
}

export function cardInput(over: Partial<DraftCardInput> = {}): DraftCardInput {
  return {
    name: "Fourth and Long",
    seat: 2,
    teams: 4,
    rounds: 3,
    lineup: { QB: 1, RB: 0, WR: 1, TE: 1, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 },
    formatName: "Superflex, full PPR",
    valueSourceName: "FF Beacon",
    finishedAt: "2026-12-31T01:00:00Z",
    picks: [
      cardPick("p1", 1, { seat: 1, name: "Other Team Player" }),
      cardPick("p2", 2, { name: "Quarter Back", position: "QB", value: 7412 }),
      cardPick("p3", 5, { name: "Wide Out", position: "WR", nflTeam: "CAR", value: null }),
      rookie(4, 1),
      rookie(6, 2),
      cardPick("p4", 9, { name: "Second Passer", position: "QB", nflTeam: null, value: 300 }),
    ],
    grades: [
      { rosterId: 2, letter: "B+", score: 78, rank: 2 } as DraftGrade,
      { rosterId: 1, letter: "A", score: 90, rank: 1 } as DraftGrade,
    ],
    lineups: [{ seat: 2, points: 131.4, rank: 1 }] as unknown as DraftCardInput["lineups"],
    awards: [
      { id: "steal-of-draft", seat: 2, title: "The Steal of the Draft", category: "Best single pick", metric: "Wide Out at pick 5" },
      { id: "best-drafter", seat: 1, title: "Their Award", category: "Best drafter", metric: null },
    ],
    steals: [
      { seat: 2, pickNo: 5, playerId: "p3", playerName: "Wide Out", position: "WR", place: 121, rank: 44, gap: 77, big: true, surplus: 612 },
      { seat: 1, pickNo: 1, playerId: "p1", playerName: "Their Steal", position: "RB", place: 60, rank: 40, gap: 20, big: true, surplus: 900 },
    ],
    players: { p2: { slug: "quarter-back", sleeperId: "4046" } },
    ...over,
  };
}

export const cardData = (over: Partial<DraftCardInput> = {}): DraftCardData => buildDraftCard(cardInput(over));
