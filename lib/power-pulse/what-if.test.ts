import { describe, it, expect } from "vitest";
import {
  buildSimTeams,
  simulateWithReplacements,
  whatIfRosters,
  type WeeklyDistribution,
  type WhatIfOutcome,
  type WhatIfRoster,
} from "./what-if";
import { leagueSimOptions } from "./simulate";
import { fixtureLeague } from "./test-fixtures";
import type { ScheduleWeek } from "./types";

const WEEKS = [10, 11];

const ROSTERS: WhatIfRoster[] = [
  { sleeperRosterId: 1, wins: 5, losses: 4, ties: 0, pointsFor: 900 },
  { sleeperRosterId: 2, wins: 5, losses: 4, ties: 0, pointsFor: 890 },
  { sleeperRosterId: 3, wins: 4, losses: 5, ties: 0, pointsFor: 880 },
  { sleeperRosterId: 4, wins: 4, losses: 5, ties: 0, pointsFor: 870 },
];

function distribution(mean: number, sigma: number): WeeklyDistribution {
  return new Map(WEEKS.map((w) => [w, { mean, sigma }]));
}

function baselineMap(): Map<number, WeeklyDistribution> {
  return new Map(ROSTERS.map((r) => [r.sleeperRosterId, distribution(100, 20)]));
}

const SCHEDULE: ScheduleWeek[] = [
  {
    week: 10,
    opponents: new Map([
      [1, 2],
      [2, 1],
      [3, 4],
      [4, 3],
    ]),
    isFinal: false,
  },
  {
    week: 11,
    opponents: new Map([
      [1, 3],
      [3, 1],
      [2, 4],
      [4, 2],
    ]),
    isFinal: false,
  },
];

const OPTIONS = {
  runs: 400,
  seed: 42,
  playoffTeams: 2,
  playoffWeekStart: 15,
  playoffRoundType: 0,
  medianMatch: false,
  playoffSeedType: 1,
  divisions: 0,
};

function snapshot(outcomes: Map<number, WhatIfOutcome>): [number, WhatIfOutcome][] {
  return [...outcomes.entries()].sort((a, b) => a[0] - b[0]);
}

describe("buildSimTeams", () => {
  it("carries the standings through and averages the weekly distribution", () => {
    const weekly = new Map<number, WeeklyDistribution>([
      [
        1,
        new Map([
          [10, { mean: 100, sigma: 10 }],
          [11, { mean: 140, sigma: 30 }],
        ]),
      ],
    ]);
    const [team] = buildSimTeams([ROSTERS[0]], weekly);

    expect(team.sleeperRosterId).toBe(1);
    expect(team.wins).toBe(5);
    expect(team.losses).toBe(4);
    expect(team.ties).toBe(0);
    expect(team.pointsFor).toBe(900);
    expect(team.mean).toBe(120);
    expect(team.sigma).toBe(20);
  });

  it("carries the division through", () => {
    const teams = buildSimTeams([{ ...ROSTERS[0], division: 2 }, ROSTERS[1]], new Map());
    expect(teams.map((t) => t.division)).toEqual([2, null]);
  });

  it("gives a roster with no weekly entries a zero season distribution", () => {
    const [team] = buildSimTeams([ROSTERS[0]], new Map());
    expect(team.weeks.size).toBe(0);
    expect(team.mean).toBe(0);
    expect(team.sigma).toBe(0);
  });
});

describe("whatIfRosters", () => {
  it("drops an empty roster unless the caller projects it", () => {
    const rosters = [
      { sleeperRosterId: 1, playerSleeperIds: ["a"] },
      { sleeperRosterId: 2, playerSleeperIds: [] },
      { sleeperRosterId: 3, playerSleeperIds: [] },
    ];
    expect(whatIfRosters(rosters, [3]).map((r) => r.sleeperRosterId)).toEqual([1, 3]);
  });
});

describe("leagueSimOptions", () => {
  it("passes every league setting, and an unset seed type is a fixed bracket", () => {
    const league = fixtureLeague({ playoffRoundType: 2, medianMatch: true });
    expect(leagueSimOptions(league, { runs: 10, seed: 3 })).toEqual({
      runs: 10,
      seed: 3,
      playoffTeams: 2,
      playoffWeekStart: 15,
      playoffRoundType: 2,
      medianMatch: true,
      playoffSeedType: 0,
      divisions: 0,
    });
    expect(
      leagueSimOptions({ ...league, playoffSeedType: 1, divisions: 2 }, { runs: 1, seed: 1 }),
    ).toMatchObject({ playoffSeedType: 1, divisions: 2 });
  });
});

describe("simulateWithReplacements", () => {
  it("gives a division winner its playoff place over a better record", () => {
    // Roster 4 leads division 2 on a losing record no other team there can pass.
    const rosters: WhatIfRoster[] = [
      { ...ROSTERS[0], wins: 9, losses: 0, division: 1 },
      { ...ROSTERS[1], wins: 8, losses: 1, division: 1 },
      { ...ROSTERS[2], wins: 0, losses: 9, division: 2 },
      { ...ROSTERS[3], wins: 3, losses: 6, division: 2 },
    ];
    const playoffOdds = (divisions: number) =>
      simulateWithReplacements({
        rosters,
        baseline: baselineMap(),
        replacements: new Map(),
        upcoming: SCHEDULE,
        options: { ...OPTIONS, divisions },
      })!.before.get(4)!.playoffOdds;
    expect(playoffOdds(0)).toBe(0);
    expect(playoffOdds(2)).toBe(1);
  });

  it("returns null when there is nothing left to play", () => {
    const result = simulateWithReplacements({
      rosters: ROSTERS,
      baseline: baselineMap(),
      replacements: new Map(),
      upcoming: [],
      options: OPTIONS,
    });
    expect(result).toBeNull();
  });

  it("overlays the replacement onto the baseline and leaves the rest alone", () => {
    const result = simulateWithReplacements({
      rosters: ROSTERS,
      baseline: baselineMap(),
      replacements: new Map([[1, distribution(200, 20)]]),
      upcoming: SCHEDULE,
      options: OPTIONS,
    });

    expect(result).not.toBeNull();
    const { before, after } = result as NonNullable<typeof result>;

    // The replaced roster scores far more, so it wins both remaining games.
    expect(after.get(1)!.expectedWins).toBeGreaterThan(before.get(1)!.expectedWins);
    expect(after.get(1)!.playoffOdds).toBeGreaterThan(before.get(1)!.playoffOdds);

    // Roster 4 never plays roster 1, so its own week scores are untouched. Its
    // odds still move, which is the point of simulating the whole league rather
    // than one team in isolation.
    expect(after.get(4)!.expectedWins).toBeLessThanOrEqual(
      before.get(4)!.expectedWins + 1e-9,
    );
  });

  it("returns identical before and after when nothing is replaced", () => {
    const result = simulateWithReplacements({
      rosters: ROSTERS,
      baseline: baselineMap(),
      replacements: new Map(),
      upcoming: SCHEDULE,
      options: OPTIONS,
    });
    expect(result).not.toBeNull();
    const { before, after } = result as NonNullable<typeof result>;
    expect(snapshot(after)).toEqual(snapshot(before));
  });

  it("does not mutate the baseline map", () => {
    const baseline = baselineMap();
    const originalForOne = baseline.get(1);
    const originalEntries = [...baseline.entries()];

    simulateWithReplacements({
      rosters: ROSTERS,
      baseline,
      replacements: new Map([[1, distribution(200, 20)]]),
      upcoming: SCHEDULE,
      options: OPTIONS,
    });

    expect(baseline.get(1)).toBe(originalForOne);
    expect([...baseline.entries()]).toEqual(originalEntries);
    expect(baseline.get(1)!.get(10)).toEqual({ mean: 100, sigma: 20 });
  });

  it("is deterministic for a given seed", () => {
    const run = () =>
      simulateWithReplacements({
        rosters: ROSTERS,
        baseline: baselineMap(),
        replacements: new Map([[2, distribution(130, 25)]]),
        upcoming: SCHEDULE,
        options: OPTIONS,
      });

    const first = run();
    const second = run();
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(snapshot(second!.before)).toEqual(snapshot(first!.before));
    expect(snapshot(second!.after)).toEqual(snapshot(first!.after));
  });

  it("moves with the seed, so the fixed seed is doing real work", () => {
    const withSeed = (seed: number) =>
      simulateWithReplacements({
        rosters: ROSTERS,
        baseline: baselineMap(),
        replacements: new Map(),
        upcoming: SCHEDULE,
        options: { ...OPTIONS, seed },
      });

    const a = withSeed(1)!;
    const b = withSeed(999)!;
    expect(snapshot(b.before)).not.toEqual(snapshot(a.before));
  });
});
