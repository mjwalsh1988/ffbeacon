import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { buildTradeWriteup } = await import("./trade-writeup");
const { tradeTeamLines } = await import("./trade-commentary");
const { simulationGapSentence } = await import("@/lib/trade-impact/reasons");
type Input = Parameters<typeof buildTradeWriteup>[0];

function lineupRow(lineupDelta: number | null, over: object = {}): string {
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
      ...over,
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

describe("trade writeup, why there are no odds", () => {
  const playoffs =
    "The regular season is over and the playoffs are under way, so the odds are not modeled.";
  const write = (simulationCause: string, lineup = false) =>
    lineupRow(0, {
      gaps: { lineup, simulation: true, picks: false, simulationCause },
      caveats: [simulationGapSentence(simulationCause as never)],
    });

  it.each([
    ["playoffs", playoffs],
    ["playoffs-out", playoffs],
    ["season-over", "No games are left in this league, so the odds are not modeled."],
    ["not-started", "This league has no schedule yet, so the odds are not modeled yet."],
    [
      "no-projections",
      "Projections for the rest of the season are not loaded, so the odds are not modeled yet.",
    ],
  ])("says it once for %s", (cause, sentence) => {
    const text = write(cause);
    expect(text).toContain(sentence);
    expect(text).not.toContain(simulationGapSentence(cause as never));
  });

  it("says nothing about odds in a chopped league beyond the shared caveat", () => {
    expect(write("chopped")).not.toContain("odds are not modeled");
  });

  it("does not blame projections for lineup figures once nothing is left to play", () => {
    expect(write("season-over", true)).not.toContain("No weekly projections are out yet");
    expect(write("playoffs-out", true)).not.toContain("No weekly projections are out yet");
    expect(write("playoffs", true)).toContain("No weekly projections are out yet");
  });
});

describe("trade writeup in the playoffs or with none", () => {
  const starts = {
    received: [{ kind: "player", playerId: "p", name: "Runner", isInactive: false }],
    receivedStartWeeks: { p: 1 },
    departedStartWeeks: {},
  };
  const write = (simulationCause: string | undefined) => {
    return lineupRow(2, { gaps: { lineup: false, simulation: true, picks: false, simulationCause } });
  };

  it("drops the December closer once the regular season is over", () => {
    for (const cause of ["playoffs", "playoffs-out", "season-over", "late-season"]) {
      expect(write(cause)).not.toContain("December");
    }
  });

  it("states playoff weeks as a ceiling", () => {
    const lines = tradeTeamLines({ pick: (l: { text: string }[]) => l[0]?.text, snark: 1 } as never, {
      team: { ...starts, sent: [], valueDelta: 0, lineupDelta: 0 } as never,
      name: "A",
      weeksLeft: 2,
      weeksUnsure: true,
      isDynasty: false,
      noLineup: false,
      noOdds: true,
      grade: "fair" as never,
    });
    expect(lines.join(" ")).toContain("Runner makes A's best lineup in 1 of up to 2 weeks left.");
  });
});
