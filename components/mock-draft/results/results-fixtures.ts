/** Test data for the MD-T059 tests only. */

import type { DraftGrade } from "@/lib/on-the-clock/draft-grade";
import { LINEUP } from "../draft/draft-fixtures";
import { pickOf, POOL, rookie, SEATS } from "../board/board-fixtures";
import type { FinishedResults } from "./results-view";

export function grade(rosterId: number, rank: number, over: Partial<DraftGrade> = {}): DraftGrade {
  return {
    rosterId,
    ownerName: `Owner ${rosterId}`,
    teamName: null,
    isYou: false,
    score: 90 - rank,
    letter: rank === 1 ? "A-" : rank === 2 ? "A" : "A+",
    rank,
    components: [
      { key: "market", label: "Value", score: 80.4, weight: 0.7, evidence: "Took value late." },
    ],
    omitted: [
      { key: "future", label: "Future assets", why: "No value yet." },
      { key: "trades", label: "Trades", why: "No trades in a mock." },
    ],
    review: `Review for team ${rosterId}.`,
    bestPick: { playerName: "Player 2", pickNo: 2, surplus: 5 },
    worstPick: null,
    biggestHole: null,
    ...over,
  };
}

export function results(over: Partial<FinishedResults> = {}): FinishedResults {
  return {
    finished: true,
    code: "ABC123",
    roomName: "Friday mock",
    rounds: 1,
    order: "snake",
    lineup: LINEUP,
    formatName: "Superflex, TE premium",
    sourceName: "FF Beacon",
    finishedAt: "2026-12-31T02:00:00Z",
    seats: SEATS,
    picks: [pickOf(1, 1, 1, { changed: true }), pickOf(2, 2, 2, { value: null }), rookie(3, 3)],
    entries: POOL,
    mySeat: 2,
    grades: [grade(1, 2), grade(2, 1), grade(3, 3)],
    lineups: null,
    awards: [],
    steals: [],
    share: null,
    playerSlugs: { "1": "player-one" },
    runAgainHref: "/mock-draft/new",
    pageUrl: "https://ffbeacon.com/mock-draft/ABC123/results",
    ...over,
  };
}
