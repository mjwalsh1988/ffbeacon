import { describe, expect, it } from "vitest";
import { makeSide, type SideOverrides } from "./_test-kit";
import { groupLeaderDrivers, pairLeaderDrivers } from "./drivers";
import { computeEdge, computeGroupEdge } from "./edge";
import { LENSES } from "./types";

/** Leads overall in win-now while losing the heaviest category, on points. */
const STEADY: SideOverrides = {
  name: "Steady",
  overallRank: 8,
  positionRank: 4,
  depthRole: "Starter",
  projectionPoints: 188,
  beatRate: 0.75,
  availabilityRate: 0.95,
  ratioStdev: 0.3,
  weeksPlayed: 10,
};

const SCORER: SideOverrides = {
  name: "Scorer",
  overallRank: 30,
  positionRank: 14,
  depthRole: "Starter",
  projectionPoints: 246,
  beatRate: 0.45,
  availabilityRate: 0.7,
  ratioStdev: 0.8,
  weeksPlayed: 10,
};

describe("leader drivers", () => {
  it("never names the heaviest category when the overall leader lost it", () => {
    const sides = [makeSide(STEADY), makeSide(SCORER)];
    const group = computeGroupEdge(sides, "win-now");
    expect(group.leader).toBe(0);
    const { contributions } = group.sides[0];
    const ros = contributions.find((c) => c.key === "ros-points")!;
    expect(ros.share).toBeLessThan(0.5);
    expect(ros.weight).toBe(Math.max(...contributions.map((c) => c.weight)));
    // Still in the top two by weight * share, which is what the old rule read.
    expect(contributions.slice(0, 2)).toContain(ros);

    const named = groupLeaderDrivers(group);
    expect(named).toHaveLength(2);
    expect(named).not.toContain("Rest-of-Season Points");
    for (const label of named) {
      expect(group.sides[0].contributions.find((c) => c.label === label)!.share).toBeGreaterThan(0.5);
    }
  });

  it.each([
    ["the first side leads", STEADY, SCORER],
    ["the second side leads", SCORER, STEADY],
    [
      "values and ages differ",
      { value: 3000, age: 30, overallRank: 40, change30dPct: -5 },
      { value: 8000, age: 23, overallRank: 5, change30dPct: 10 },
    ],
    [
      "several categories pull equally",
      { overallRank: 1, positionRank: 1, value: 9000, age: 22 },
      { overallRank: 2, positionRank: 2, value: 1000, age: 31 },
    ],
  ])("names the same categories as the head-to-head rule when %s", (_name, a, b) => {
    for (const { id } of LENSES) {
      const sides = [makeSide(a), makeSide(b)];
      const pair = computeEdge(sides[0], sides[1], id, false).edge;
      const group = computeGroupEdge(sides, id);
      expect(group.leader).toBe(pair.leader === "even" ? null : pair.leader === "a" ? 0 : 1);
      expect(groupLeaderDrivers(group, 20)).toEqual(pairLeaderDrivers(pair, 20));
    }
  });

  it("leaves out a category the leader is above average in but not best at", () => {
    const group = computeGroupEdge(
      [
        makeSide({ value: 5000, overallRank: 1 }),
        makeSide({ value: 5200, overallRank: 30 }),
        makeSide({ value: 1000, overallRank: 60 }),
      ],
      "dynasty",
    );
    expect(group.leader).toBe(0);
    const value = group.sides[0].contributions.find((c) => c.key === "value")!;
    expect(value.share).toBeGreaterThan(0.5);
    expect(value.isBest).toBe(false);
    const named = groupLeaderDrivers(group, 20);
    expect(named).toContain("Overall Rank");
    expect(named).not.toContain("Market value");
  });

  it("leaves out a category the leader is only tied for best in", () => {
    const group = computeGroupEdge(
      [
        makeSide({ depthRole: "Starter", beatRate: 0.62, weeksPlayed: 10 }),
        makeSide({ depthRole: "Starter", beatRate: 0.4, weeksPlayed: 10 }),
        makeSide({ depthRole: "Backup", beatRate: 0.4, weeksPlayed: 10 }),
      ],
      "this-week",
    );
    expect(group.leader).toBe(0);
    const role = group.sides[0].contributions.find((c) => c.label === "Opportunity")!;
    expect(role.isBest).toBe(true);
    expect(role.share).toBeGreaterThan(0.5);
    const named = groupLeaderDrivers(group, 20);
    expect(named).toContain("Beat Rate");
    expect(named).not.toContain("Opportunity");
  });

  it("names nothing when nobody leads", () => {
    const sides = [makeSide({ value: 5000 }), makeSide({ value: 5000 })];
    expect(groupLeaderDrivers(computeGroupEdge(sides, "dynasty"))).toEqual([]);
    expect(pairLeaderDrivers(computeEdge(sides[0], sides[1], "dynasty", false).edge)).toEqual([]);
  });
});
