/** A bid priced for an account the reader looked up never calls that team "your team". */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_FAAB_SETTINGS } from "@/lib/faab/default-settings";
import { buildLadder } from "@/lib/faab/ladder";
import { buildMarket } from "@/lib/faab/market";
import { buildReasons } from "@/lib/faab/reasons";
import type { LeagueFaabReport, MarginalValue } from "@/lib/faab/types";

vi.mock("@/lib/analytics", () => ({ trackEvent: () => {}, currentSection: () => "faab" }));
const { BidResult, viewFromLeagueReport } = await import("./bid-result");

const marginal: MarginalValue = {
  weeksConsidered: 8,
  weeksStarting: 6,
  pointsPerWeek: 3,
  pointsPerStartedWeek: 4,
  netPointsPerWeek: 3,
  expectedWinsAdded: 0.4,
  playoffOddsBefore: 45,
  playoffOddsAfter: 45.1,
  titleOddsBefore: 8,
  titleOddsAfter: 11,
  weeks: [{ week: 9, opponent: "DET", opponentMultiplier: 1, startsForYou: false, pointsAdded: 0 }] as never,
  dropCost: { playerId: "d", name: "Test Bench", pointsPerWeek: 0 } as never,
  dropOptions: ["a", "b"].map((id) => ({
    playerId: id,
    name: id,
    position: "RB",
    team: null,
    pointsPerWeek: 0,
    injuryStatus: null,
    note: "",
  })),
  dropNote: null,
  isBenchOnly: false,
};

function page(ownTeam: boolean, rivalBudget: number, chopped = false): string {
  const market = buildMarket({
    ownTeam,
    yourBudget: 50,
    rivalBudgets: [rivalBudget, rivalBudget],
    interestedRivals: 2,
    rivalsChecked: 5,
    rivalsOut: 0,
    rivalsUnsure: false,
    comparable: null,
    currentWeek: 3,
    lastRegularWeek: 14,
    leagueTotalBudget: 100,
    settings: DEFAULT_FAAB_SETTINGS.market,
  });
  const ladder = buildLadder({
    ownTeam,
    marginal,
    playerSignals: [],
    marketSignals: market.signals,
    market: market.read,
    remainingBudget: 50,
    totalBudget: 100,
    minBid: 0,
    needLevel: "medium",
    mode: "league",
    settings: DEFAULT_FAAB_SETTINGS,
    confidence: "high",
    goal: "value",
    // Dear enough that he costs more than he is worth here.
    winChanceAt: (d) => Math.min(1, d / 400),
    rivalTop: { p50: 40, p75: 60, p90: 80 },
    noRivalShare: 0,
    scarcityShare: 1,
  });
  const odds = { pChoppedThisWeek: 0.2, pWin: 0.1, expectedWeeksAlive: 4 };
  const report = {
    ownTeam,
    league: { name: "Home", currentWeek: 3 },
    player: { name: "Test Back", sleeperId: null },
    market: market.read,
    ladder: ladder.ladder,
    headline: ladder.headline,
    explanation: ladder.explanation,
    notices: ladder.notices,
    signals: market.signals,
    confidence: "high",
    leagueKind: "standard",
    goalDefault: "value",
    isDumpCandidate: false,
    marginal,
    availability: "rostered",
    rosteredBy: "Rival",
    reasons: buildReasons(
      {
        ownTeam,
        interestedRivals: null,
        netPointsPerWeek: 3,
        playoffOddsBefore: 45,
        playoffOddsAfter: 45.1,
        heat: 1.8,
        heatSamples: 40,
        richestRivalBudget: rivalBudget,
        yourBudget: 50,
        aliveCount: 6,
        moneyLeftInLeague: 200,
        yourShareOfMoney: 0.25,
      },
      9,
    ),
    rivals: [],
    rivalsNotInterested: 3,
    injuredStarters: [],
    positionalWar: null,
    chopped: chopped
      ? {
          aliveCount: 6,
          startCount: 12,
          currentWeek: 3,
          finalWeek: 12,
          finalWeekVerified: true,
          before: odds,
          after: odds,
          dangerRank: 2,
          moneyLeftInLeague: 200,
          yourShareOfMoney: 0.25,
          yourMoneyRank: 2,
          pace: { holdPct: 50, targetHoldPct: 40, status: "ahead" },
          substitutes: 0,
          releaseCutoffWeek: null,
        }
      : null,
    heat: { value: 1.8, samples: 40 },
    priorsFallback: null,
  } as unknown as LeagueFaabReport;
  return renderToStaticMarkup(
    <BidResult view={viewFromLeagueReport(report)} goal="value" onGoalChange={() => {}} onAnnounce={() => {}} />,
  );
}

describe("a bid for a looked-up team", () => {
  it.each([
    ["richer rivals", 90],
    ["level rivals", 50],
    ["poorer rivals", 10],
  ])("says this team, never your, with %s", (_label, rivals) => {
    const html = page(false, rivals, true);
    expect(html).not.toMatch(/\byour\b/i);
    expect(html).not.toMatch(/\byou (hold|have|are ranked|last|win)\b/i);
    expect(html).toContain("This league pays 1.8 times");
    expect(html).toContain("This team&#x27;s playoff odds stay at 45% either way.");
    expect(html).toContain("Who this team could drop");
    expect(html).toContain("Weeks this team lasts");
  });

  it("keeps your for the reader's own team", () => {
    const html = page(true, 90, true);
    expect(html).not.toMatch(/\bthis team\b/i);
    expect(html).toContain("Your league pays 1.8 times");
    expect(html).toContain("Your playoff odds stay at 45% either way.");
    expect(html).toContain("Who you could drop");
  });
});
