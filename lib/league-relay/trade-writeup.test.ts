import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { buildTradeWriteup } = await import("./trade-writeup");
type Input = Parameters<typeof buildTradeWriteup>[0];

function lineupRow(lineupDelta: number | null): string {
  const team = {
    lineupBefore: 100,
    lineupAfter: 100,
    lineupDelta,
    valueDelta: 0,
    ageDelta: null,
    pickCountDelta: 0,
    pulseRank: null,
    projectedWinsBefore: null,
    projectedWinsAfter: null,
    playoffOddsBefore: null,
    playoffOddsAfter: null,
    titleOddsBefore: null,
    titleOddsAfter: null,
    weeksImproved: 0,
    weeksWorsened: 0,
    incomingStartWeeks: [],
    outgoingStartWeeks: [],
    incoming: [],
    outgoing: [],
    received: [],
    sent: [],
  };
  const writeup = buildTradeWriteup({
    league: { header: "League", season: 2026, teamCount: 12 },
    teamA: { name: "A" },
    teamB: { name: "B" },
    view: {
      sides: [
        { side: "a", assets: [{ name: "One" }] },
        { side: "b", assets: [{ name: "Two" }] },
      ],
      graded: false,
      isNeutral: true,
      winnerSide: null,
      marginPct: 0,
      formatDisplay: "PPR",
      confidenceLabel: null,
      tradeShapeLabel: null,
      partial: false,
    },
    assetMeta: { a: [], b: [] },
    impact: {
      a: team,
      b: team,
      gaps: { lineup: false, simulation: false, picks: false },
      caveats: [],
      weeksConsidered: 3,
      isDynasty: false,
    },
    week: 5,
    snark: 0,
    showNumbers: true,
    url: null,
    seedKey: "seed",
  } as unknown as Input);
  return JSON.stringify(writeup);
}

describe("trade writeup lineup row", () => {
  it("says No change for a zero change, never a signed zero", () => {
    const text = lineupRow(0);
    expect(text).toContain("Lineup/wk: 100.0 to 100.0 (No change)");
    expect(text).not.toContain("(0.0)");
  });

  it("keeps an unknown change in words", () => {
    expect(lineupRow(null)).toContain("Lineup/wk: 100.0 to 100.0 (No projection)");
  });
});
