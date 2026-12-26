import { describe, it, expect } from "vitest";
import { computeDraftGrades } from "./draft-grade";
import type { DraftPulseTeam } from "./draft-pulse";
import type { TeamRollup } from "./rosters";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "./default-settings";

const SETTINGS = DEFAULT_ON_THE_CLOCK_SETTINGS.grades;
const SLOT_COUNT = 10;

function rollup(rosterId: number): TeamRollup {
  return {
    rosterId,
    ownerName: `owner-${rosterId}`,
    teamName: null,
    isYou: false,
    players: {} as TeamRollup["players"],
    positionTotals: {} as TeamRollup["positionTotals"],
    playersValue: 0,
    playerCount: 15,
    futurePicks: [],
    futurePicksValue: 0,
    totalValue: 0,
    rank: rosterId,
  } as unknown as TeamRollup;
}

function pulse(
  rosterId: number,
  points: number,
  filled: number,
  waiverPointsShare = 0,
): DraftPulseTeam {
  return {
    rosterId,
    meanStartingPoints: points,
    sigma: 25,
    rank: 1,
    score: 50,
    positionPoints: { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0 },
    weakestSlot: null,
    starterBeatRate: null,
    starterAvailability: null,
    starterWeeksPlayed: null,
    projectedCount: 15,
    unprojectedCount: 0,
    unprojectedIdpCount: 0,
    unprojectedOtherCount: 0,
    startersFilled: filled,
    waiverFilledSlots: waiverPointsShare > 0 ? 1 : 0,
    waiverPointsShare,
    assumedSignings: [],
    worstByeWeek: null,
    scheduleStrength: null,
  };
}

function grade(
  teams: Array<{ id: number; points: number; filled: number; waiver?: number }>,
) {
  return computeDraftGrades({
    rollups: teams.map((t) => rollup(t.id)),
    pulseTeams: teams.map((t) =>
      pulse(t.id, t.points, t.filled, t.waiver ?? 0),
    ),
    pickSurpluses: [],
    tradeMarginByRoster: new Map(),
    startingSlotCount: SLOT_COUNT,
    isDynasty: false,
    settings: SETTINGS,
    inProgress: false,
  });
}

const constructionOf = (g: ReturnType<typeof computeDraftGrades>[number]) =>
  g.components.find((c) => c.key === "construction")?.score ?? null;

describe("roster construction, when nobody actually has a construction problem", () => {
  /**
   * The measured case. Every team in a real twelve-team league sat within half
   * a percent of the others, and the curve turned that into component scores of
   * 41 and 90 carrying nearly a fifth of each grade. The team with the second
   * best starting lineup in the room scored 41; the team with the worst scored
   * 90.
   */
  const league = [
    { id: 1, points: 156, filled: 10, waiver: 0.004 },
    { id: 2, points: 150, filled: 10, waiver: 0 },
    { id: 3, points: 148, filled: 10, waiver: 0.003 },
    { id: 4, points: 145, filled: 10, waiver: 0 },
    { id: 5, points: 143, filled: 10, waiver: 0.005 },
  ];

  it("does not spread teams across the scale over a fraction of a slot", () => {
    const scores = grade(league).map(constructionOf);
    const spread =
      Math.max(...(scores as number[])) - Math.min(...(scores as number[]));
    expect(spread).toBeLessThan(2);
  });

  it("still says everyone is essentially full, rather than saying nothing", () => {
    for (const g of grade(league)) {
      expect(constructionOf(g)).toBeGreaterThan(90);
    }
  });

  it("leaves the ordering to the components that can see a difference", () => {
    const graded = grade(league);
    // Lineup points are the only component with real spread here, so the
    // ordering must follow them.
    expect(graded.map((g) => g.rosterId)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("roster construction, when a team genuinely depends on the wire", () => {
  it("separates a team leaning on replacement-level players", () => {
    const graded = grade([
      { id: 1, points: 150, filled: 10, waiver: 0 },
      { id: 2, points: 150, filled: 10, waiver: 0 },
      // A fifth of this team's weekly points come from players it does not own.
      // That is the difference the component exists to report, and it has to
      // survive the small-spread guard.
      { id: 3, points: 150, filled: 10, waiver: 0.2 },
    ]);
    const own = constructionOf(graded.find((g) => g.rosterId === 1)!)!;
    const borrowed = constructionOf(graded.find((g) => g.rosterId === 3)!)!;
    expect(own - borrowed).toBeGreaterThan(20);
  });

  it("drops a wire-dependent team below its equals overall", () => {
    const graded = grade([
      { id: 1, points: 150, filled: 10, waiver: 0 },
      { id: 2, points: 150, filled: 10, waiver: 0 },
      { id: 3, points: 150, filled: 10, waiver: 0.2 },
    ]);
    expect(graded[graded.length - 1].rosterId).toBe(3);
  });

  it("charges a shallow redraft hole far less than a deep dynasty one", () => {
    // The whole point. The same missing tight end is a two percent dependency in
    // a league where six playable ones are unrostered and a twenty percent one
    // where the position is gone. The grade should follow the scarcity, and
    // nothing here has to know which kind of league it is looking at.
    const shallow = grade([
      { id: 1, points: 150, filled: 10, waiver: 0 },
      { id: 2, points: 150, filled: 10, waiver: 0.02 },
    ]);
    const deep = grade([
      { id: 1, points: 150, filled: 10, waiver: 0 },
      { id: 2, points: 150, filled: 10, waiver: 0.2 },
    ]);
    const penalty = (g: ReturnType<typeof computeDraftGrades>) =>
      constructionOf(g.find((t) => t.rosterId === 1)!)! -
      constructionOf(g.find((t) => t.rosterId === 2)!)!;
    expect(penalty(deep)).toBeGreaterThan(penalty(shallow));
  });
});

describe("the starting lineup component", () => {
  it("does not manufacture a gap between teams that drafted the same", () => {
    // A tenth of a point a week between best and worst. Real leagues do not
    // look like this, and when one does the honest answer is that the draft
    // separated nobody.
    const graded = grade([
      { id: 1, points: 150.0, filled: 10, waiver: 0 },
      { id: 2, points: 149.95, filled: 10, waiver: 0 },
      { id: 3, points: 149.9, filled: 10, waiver: 0 },
    ]);
    const lineup = graded.map(
      (g) => g.components.find((c) => c.key === "lineup")?.score ?? 0,
    );
    expect(Math.max(...lineup) - Math.min(...lineup)).toBeLessThan(2);
  });

  it("still curves a room that genuinely spread out", () => {
    const graded = grade([
      { id: 1, points: 165, filled: 10, waiver: 0 },
      { id: 2, points: 150, filled: 10, waiver: 0 },
      { id: 3, points: 138, filled: 10, waiver: 0 },
    ]);
    const lineup = graded.map(
      (g) => g.components.find((c) => c.key === "lineup")?.score ?? 0,
    );
    expect(Math.max(...lineup) - Math.min(...lineup)).toBeGreaterThan(30);
  });
});

describe("format-aware weights", () => {
  const room = [
    { id: 1, points: 165, filled: 10, waiver: 0 },
    { id: 2, points: 150, filled: 10, waiver: 0 },
    { id: 3, points: 138, filled: 10, waiver: 0 },
  ];

  const gradeAs = (isDynasty: boolean) =>
    computeDraftGrades({
      rollups: room.map((t) => rollup(t.id)),
      pulseTeams: room.map((t) => pulse(t.id, t.points, t.filled, t.waiver)),
      pickSurpluses: [],
      tradeMarginByRoster: new Map(),
      startingSlotCount: SLOT_COUNT,
      isDynasty,
      settings: SETTINGS,
      inProgress: false,
    });

  const weightOfLineup = (isDynasty: boolean) =>
    gradeAs(isDynasty)[0].components.find((c) => c.key === "lineup")?.weight ??
    0;

  it("inverts which component leads, which is the whole design", () => {
    // A dynasty startup is largely an asset exercise, so beating the market
    // leads. A redraft draft has one job, to assemble a lineup that wins games
    // this season, so the lineup leads and the market drops to what it is here:
    // the means rather than the end.
    expect(SETTINGS.weights.market).toBeGreaterThan(SETTINGS.weights.lineup);
    expect(SETTINGS.redraftWeights.lineup).toBeGreaterThan(
      SETTINGS.redraftWeights.market,
    );
    expect(SETTINGS.redraftWeights.lineup).toBeGreaterThan(
      SETTINGS.weights.lineup * 1.4,
    );
  });

  it("carries that through to the weight a graded team actually sees", () => {
    expect(weightOfLineup(false)).toBeGreaterThan(weightOfLineup(true));
  });

  it("still says the future component is missing rather than switched off", () => {
    // future keeps a weight in redraft on purpose: the component reports its own
    // absence, which tells the reader something, and a zero weight would report
    // it as an admin decision, which would not be true.
    const why =
      gradeAs(false)[0].omitted.find((o) => o.key === "future")?.why ?? "";
    expect(why).not.toContain("Switched off");
  });

  it("grades every team on the same weights inside one league", () => {
    const grades = gradeAs(false);
    const lineupWeights = grades.map(
      (g) => g.components.find((c) => c.key === "lineup")?.weight ?? 0,
    );
    expect(new Set(lineupWeights).size).toBe(1);
  });
});

describe("a league with no week left to project", () => {
  const surplus = (rosterId: number, value: number) =>
    ({ rosterId, surplus: value, pickNo: rosterId, playerName: `p${rosterId}` }) as Parameters<
      typeof computeDraftGrades
    >[0]["pickSurpluses"][number];
  const graded = computeDraftGrades({
    rollups: [1, 2, 3].map(rollup),
    pulseTeams: [1, 2, 3].map((id) => ({ ...pulse(id, 0, 0), weakestSlot: "QB" })),
    pickSurpluses: [surplus(1, 900), surplus(2, 100), surplus(3, -700)],
    tradeMarginByRoster: new Map(),
    startingSlotCount: SLOT_COUNT,
    isDynasty: false,
    settings: SETTINGS,
    inProgress: false,
  });

  it("grades on what was measured and spreads the room", () => {
    for (const g of graded) {
      expect(g.components.map((c) => c.key)).toEqual(["market"]);
      expect(g.biggestHole).toBeNull();
      expect(g.review).not.toContain("0.0 points");
      expect(g.review).not.toContain("loses the most points");
    }
    expect(graded.map((g) => g.rosterId)).toEqual([1, 2, 3]);
    expect(graded[0].score).toBeGreaterThan(80);
    expect(graded[2].score).toBeLessThan(40);
    expect(graded[0].omitted.find((o) => o.key === "lineup")?.why).toBe(
      "There are no projected starters in the weeks left, so the lineup was not scored.",
    );
  });
});

describe("a draft with nothing measured", () => {
  it("has no grades at all", () => {
    expect(grade([{ id: 1, points: 0, filled: 0 }, { id: 2, points: 0, filled: 0 }])).toEqual([]);
  });
});

describe("roster construction, when nothing was measured", () => {
  const run = (patch: Partial<DraftPulseTeam>) => {
    const empty = { ...pulse(3, 0, 0), ...patch };
    return computeDraftGrades({
      rollups: [1, 2, 3].map(rollup),
      pulseTeams: [pulse(1, 150, 10), pulse(2, 140, 10), empty],
      pickSurpluses: [],
      tradeMarginByRoster: new Map(),
      startingSlotCount: SLOT_COUNT,
      isDynasty: false,
      settings: SETTINGS,
      inProgress: false,
    });
  };

  it.each([
    ["no projected player", { projectedCount: 0 }, "No drafted player has a projection, so construction was not scored."],
    [
      "no week left",
      { projectedCount: 15 },
      "There are no projected starters in the weeks left, so construction was not scored.",
    ],
  ])("leaves the score out with %s", (_name, patch, why) => {
    const graded = run(patch);
    const team = graded.find((g) => g.rosterId === 3)!;
    expect(constructionOf(team)).toBeNull();
    expect(team.omitted.find((o) => o.key === "construction")?.why).toBe(why);
    expect(constructionOf(graded.find((g) => g.rosterId === 1)!)).not.toBeNull();
  });
});
