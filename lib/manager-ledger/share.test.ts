import { describe, expect, it } from "vitest";
import type { LedgerView, LedgerViewTeam } from "@/lib/league-manager-ledger-data";
import { ledgerWords } from "@/components/manager-ledger/format";
import { buildLedgerShareCard, describeLedger, LEDGER_SHARE_ROWS } from "./share";

const HEAD_TO_HEAD = ledgerWords({ bestBall: false, chopped: false, medianGame: false });
const BEST_BALL = ledgerWords({ bestBall: true, chopped: false, medianGame: false });

function team(n: number, over: Partial<LedgerViewTeam> = {}): LedgerViewTeam {
  return {
    sleeperRosterId: n,
    teamName: `Team ${n}`,
    ownerLabel: `@owner${n}`,
    ownerAvatarId: null,
    weeksGraded: 6,
    officialPoints: 700 - n * 10,
    setPoints: 700 - n * 10,
    optimalPoints: 760,
    pointsLeft: 10 * n,
    pointsLeftPerWeek: (10 * n) / 6,
    efficiency: 0.96 - n * 0.02,
    actualRecord: { wins: 6 - (n % 4), losses: n % 4, ties: 0 },
    bestLineupRecord: { wins: 6, losses: 0, ties: 0 },
    winsLeftOnBench: n % 2,
    weeksWithUngradedSlots: 0,
    waiverMoves: 2,
    waiverHits: 1,
    waiverFaabSpent: null,
    waiverPointsStarted: 12.5 * n,
    waiverPointsPerDollar: null,
    tradeCount: n === 1 ? 0 : 1,
    tradePointsIn: 20,
    tradePointsOut: 12,
    tradeNet: 8,
    tradeAnyPicks: false,
    draftPicks: 0,
    draftPoints: 0,
    draftAboveBaseline: 0,
    efficiencyRank: n,
    waiverRank: n,
    tradeRank: n,
    draftRank: null,
    // Points rank runs the other way, so the two orders are distinguishable.
    scoringRank: 7 - n,
    weeks: [],
    moves: { waivers: [], trades: [], draftBest: [], draftWorst: [] },
    ...over,
  };
}

function view(teams: LedgerViewTeam[], gradedWeeks = [1, 2, 3, 4, 5, 6]): LedgerView {
  return {
    season: 2026,
    gradedWeeks,
    gradableSlots: [],
    ungradableSlots: [],
    generatedAt: "2026-10-20T12:00:00Z",
    teams,
  };
}

const SIX = [1, 2, 3, 4, 5, 6].map((n) => team(n));

describe("buildLedgerShareCard", () => {
  it("returns null with no teams or no finished week", () => {
    expect(buildLedgerShareCard(view([]), HEAD_TO_HEAD)).toBeNull();
    expect(buildLedgerShareCard(view(SIX, []), HEAD_TO_HEAD)).toBeNull();
  });

  it("opens with the page's league-wide figures and lists the leaderboard in efficiency order", () => {
    const card = buildLedgerShareCard(view(SIX), HEAD_TO_HEAD);
    expect(card?.scope).toBe("6 finished weeks of 2026");
    expect(card?.teamCount).toBe(6);
    expect(card?.tiles).toEqual([
      { label: "Wins left behind", value: "3" },
      { label: "Points left behind", value: "210.0" },
      { label: "Average started", value: "89%" },
    ]);
    expect(card?.rows).toHaveLength(LEDGER_SHARE_ROWS);
    expect(card?.rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(card?.rows[0]).toMatchObject({
      teamName: "Team 1",
      owner: "@owner1",
      figureLabel: "Started",
      figure: "94%",
      detail: "10.0 points left behind, record 5-1, 6th of 6 on points",
    });
  });

  it("says a missing figure in words and never prints a zero for it", () => {
    const unranked = [1, 2].map((n) =>
      team(n, { efficiency: null, efficiencyRank: null, scoringRank: null }),
    );
    const card = buildLedgerShareCard(view(unranked, [1]), HEAD_TO_HEAD);
    expect(card?.scope).toBe("1 finished week of 2026");
    expect(card?.tiles[2]).toEqual({ label: "Average started", value: "Not ranked yet" });
    expect(card?.rows[0].rank).toBeNull();
    expect(card?.rows[0].figure).toBe("Not measured");
    expect(card?.rows[0].detail).toContain("unranked on points");
  });

  it("follows points rank and drops the lineup figures in best ball", () => {
    const card = buildLedgerShareCard(view(SIX), BEST_BALL);
    expect(card?.orderedBy).toBe("Ordered by points scored");
    expect(card?.tiles).toEqual([
      { label: "Finished weeks", value: "6" },
      { label: "Teams", value: "6" },
    ]);
    // scoringRank is 7 - n, so Team 6 leads.
    expect(card?.rows.map((r) => r.teamName)).toEqual(["Team 6", "Team 5", "Team 4", "Team 3", "Team 2"]);
    expect(card?.rows[0]).toMatchObject({
      rank: 1,
      figureLabel: "Waiver points",
      figure: "75.0",
      detail: "record 4-2, trade net 8.0",
    });
  });

  it("uses the chopped wording for the hero figure", () => {
    const chopped = ledgerWords({ bestBall: false, chopped: true, medianGame: false });
    const card = buildLedgerShareCard(view(SIX), chopped);
    expect(card?.tiles[0].label).toBe("Cuts left behind");
    expect(card?.rows[0].detail).toContain("weeks survived 5-1");
  });
});

describe("describeLedger", () => {
  it("reads the card back as a sentence", () => {
    const two = [team(1), team(2)];
    expect(describeLedger(view(two), HEAD_TO_HEAD, "Test League")).toBe(
      "Manager decisions for Test League, 6 finished weeks of 2026. League totals: Wins left behind: 1, Points left behind: 30.0, Average started: 93%. Ordered by the share of their own points each manager started, top 2 of 2: 1. Team 1 (@owner1), started 94%, 10.0 points left behind, record 5-1, 6th of 2 on points; 2. Team 2 (@owner2), started 92%, 20.0 points left behind, record 4-2, 5th of 2 on points.",
    );
  });

  it("says so when nothing is graded", () => {
    expect(describeLedger(view([]), HEAD_TO_HEAD, "Test League")).toBe(
      "Manager decisions for Test League: no finished weeks have been graded yet.",
    );
  });
});
