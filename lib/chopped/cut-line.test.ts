import { describe, expect, it } from "vitest";
import { buildCutLineWeek, type CutLineTeam } from "./cut-line";

function team(rosterId: number, over: Partial<CutLineTeam> = {}): CutLineTeam {
  return {
    rosterId,
    teamName: `Team ${rosterId}`,
    score: null,
    expected: 100,
    sigma: 15,
    seasonPoints: 500,
    eliminatedWeek: null,
    ...over,
  };
}

describe("buildCutLineWeek", () => {
  it("frames a live week around the lowest other score", () => {
    const week = buildCutLineWeek({
      rosterId: 1,
      week: 6,
      isFinal: false,
      teams: [
        team(1, { score: 80, expected: 120, sigma: 5 }),
        team(2, { score: 60, expected: 70, sigma: 5 }),
        team(3, { score: 95, expected: 110, sigma: 5 }),
        // Chopped in week 3: not part of this week.
        team(4, { score: 0, expected: null, eliminatedWeek: 3 }),
      ],
    });
    expect(week.score).toBe(80);
    expect(week.lowestOther).toBe(60);
    expect(week.lowestTeamName).toBe("Team 2");
    expect(week.margin).toBe(20);
    expect(week.aliveCount).toBe(3);
    expect(week.survivalChance).toBeGreaterThan(0.95);
  });

  it("frames a two-chop week around the second lowest other score", () => {
    const teams = [
      team(1, { score: 80, expected: 80 }),
      team(2, { score: 60, expected: 60 }),
      team(3, { score: 75, expected: 75 }),
      team(4, { score: 95, expected: 95 }),
    ];
    const one = buildCutLineWeek({ rosterId: 1, week: 6, isFinal: false, teams });
    const two = buildCutLineWeek({ rosterId: 1, week: 6, isFinal: false, teams, choppedPerWeek: 2 });
    expect(one.chopCount).toBe(1);
    expect(one.lowestTeamName).toBe("Team 2");
    expect(two.chopCount).toBe(2);
    expect(two.lowestOther).toBe(75);
    expect(two.lowestTeamName).toBe("Team 3");
    expect(two.margin).toBe(5);
    expect(two.survivalChance!).toBeLessThan(one.survivalChance!);
  });

  it("shows no margin on a tie at the line in a two-chop week", () => {
    const week = buildCutLineWeek({
      rosterId: 1,
      week: 6,
      isFinal: false,
      teams: [team(1, { score: 75 }), team(2, { score: 60 }), team(3, { score: 75 }), team(4, { score: 95 })],
      choppedPerWeek: 2,
    });
    expect(week.lowestOther).toBe(75);
    expect(week.lowestTeamName).toBe("Team 3");
    expect(week.margin).toBe(0);
  });

  it("never counts more chops than leaves one survivor", () => {
    const week = buildCutLineWeek({
      rosterId: 1,
      week: 6,
      isFinal: false,
      teams: [team(1, { score: 80 }), team(2, { score: 60 })],
      choppedPerWeek: 2,
    });
    expect(week.chopCount).toBe(1);
    expect(week.lowestOther).toBe(60);
  });

  it("reads a settled week's chop count off what the league did", () => {
    const week = buildCutLineWeek({
      rosterId: 1,
      week: 6,
      isFinal: true,
      teams: [
        team(1, { score: 90 }),
        team(2, { score: 40, eliminatedWeek: 6 }),
        team(3, { score: 70 }),
      ],
      choppedPerWeek: 2,
    });
    expect(week.chopCount).toBe(1);
    expect(week.lowestOther).toBe(40);
  });

  it("compares against the line when the teams that went out had the lowest scores", () => {
    const week = buildCutLineWeek({
      rosterId: 1,
      week: 6,
      isFinal: true,
      teams: [
        team(1, { score: 90 }),
        team(2, { score: 40, eliminatedWeek: 6 }),
        team(3, { score: 50, eliminatedWeek: 6 }),
        team(4, { score: 70 }),
      ],
    });
    expect(week.wentOut).toBeNull();
    expect(week.chopCount).toBe(2);
    expect(week.lowestOther).toBe(50);
    expect(week.margin).toBe(40);
  });

  it("claims no lowest score or margin when the record does not match the scores", () => {
    const teams = [
      team(1, { score: 45 }),
      team(2, { score: 40, eliminatedWeek: 6 }),
      team(3, { score: 99, eliminatedWeek: 6 }),
      team(4, { score: 70 }),
    ];
    const week = buildCutLineWeek({ rosterId: 1, week: 6, isFinal: true, teams });
    expect(week.survivalChance).toBe(1);
    expect(week.wentOut).toEqual(["Team 2", "Team 3"]);
    expect(week.lowestOther).toBeNull();
    expect(week.lowestTeamName).toBeNull();
    expect(week.margin).toBeNull();
  });

  it("shows a survivor no negative margin before any chop is recorded", () => {
    const week = buildCutLineWeek({
      rosterId: 1,
      week: 6,
      isFinal: true,
      teams: [team(1, { score: 40 }), team(2, { score: 60 })],
    });
    expect(week.wentOut).toEqual([]);
    expect(week.margin).toBeNull();
    expect(week.survivalChance).toBeNull();
  });

  it("calls nobody a survivor while a settled week has no cut on record", () => {
    const teams = [
      team(1, { score: 50 }),
      team(2, { score: 60 }),
      team(3, { score: 70 }),
      team(4, { score: 80 }),
    ];
    for (const rosterId of [1, 2, 3, 4]) {
      const week = buildCutLineWeek({ rosterId, week: 6, isFinal: true, teams, choppedPerWeek: 2 });
      expect(week.survivalChance).toBeNull();
    }
  });

  it("settles a final week from the elimination record, not a simulation", () => {
    const base = [team(1, { score: 70 }), team(2, { score: 90 })];
    expect(
      buildCutLineWeek({ rosterId: 1, week: 6, isFinal: true, teams: [{ ...base[0], eliminatedWeek: 6 }, base[1]] })
        .survivalChance,
    ).toBe(0);
    expect(buildCutLineWeek({ rosterId: 2, week: 6, isFinal: true, teams: [{ ...base[0], eliminatedWeek: 6 }, base[1]] })
      .survivalChance).toBe(1);
  });

  it("says a team chopped earlier is already out", () => {
    const week = buildCutLineWeek({
      rosterId: 1,
      week: 8,
      isFinal: false,
      teams: [team(1, { eliminatedWeek: 5 }), team(2), team(3)],
    });
    expect(week.alreadyOut).toBe(true);
    expect(week.survivalChance).toBeNull();
  });

  it("shows no scores before kickoff", () => {
    const week = buildCutLineWeek({
      rosterId: 1,
      week: 6,
      isFinal: false,
      teams: [team(1, { score: 0 }), team(2, { score: 0 })],
    });
    expect(week.score).toBeNull();
    expect(week.margin).toBeNull();
    expect(week.survivalChance).not.toBeNull();
  });
});
