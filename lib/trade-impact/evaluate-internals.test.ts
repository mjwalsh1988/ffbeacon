import { describe, it, expect } from "vitest";
import { buildOptimalLineup, type LineupCandidate } from "@/lib/power-pulse/lineup";
import { computeRosterSwap } from "./roster-swap";
import { depthCostOf } from "./evaluate";
import { IDP_SLOT_ELIGIBILITY } from "@/lib/power-pulse/types";
import type { ResolvedAsset } from "./types";

/**
 * Guards for the arithmetic inside lib/trade-impact/evaluate.ts.
 *
 * WHY THIS FILE EXISTS, and it is worth being blunt about it. An implementation
 * review found two defects in `evaluate.ts` that a green suite of 1962 tests did
 * not catch, and both reached the rendered page:
 *
 *   Per-position starter output was accumulated across every remaining week and
 *   never divided, then printed by a sentence that says "points a week". With
 *   ten weeks left the number was ten times too large, which also pushed it
 *   permanently past the noise threshold meant to keep the reason quiet.
 *
 *   The "after" position map was the roster MINUS what you send, with nothing
 *   added back. Trading a receiver for a better receiver reported that you had
 *   gutted your receiving corps.
 *
 * Neither was caught because reasons.test.ts stubs positionBefore and
 * positionAfter as {} and hand-feeds the depth-cost figure. The reason
 * builder was tested; the thing that produces its input was not.
 *
 * A third followed: every healthy player at a position was added up, bench
 * included, and printed as what the starters gain or lose. The position
 * figures now come out of computeRosterSwap, which seats the lineups.
 */

function candidate(
  playerId: string,
  position: LineupCandidate["position"],
  points: number,
): LineupCandidate {
  return { playerId, position, points, sigma: points * 0.4 };
}

const WEEKS = [10, 11, 12, 13];

function weeklyOf(candidates: LineupCandidate[]): Map<number, LineupCandidate[]> {
  const byWeek = new Map<number, LineupCandidate[]>();
  for (const week of WEEKS) byWeek.set(week, candidates.map((c) => ({ ...c })));
  return byWeek;
}

describe("per-position starter output", () => {
  function swapOf(
    slots: string[],
    roster: LineupCandidate[],
    incoming: LineupCandidate[] = [],
    outgoingPlayerIds: string[] = [],
    weeks: number[] = WEEKS,
  ) {
    return computeRosterSwap({
      slots,
      weeks,
      rosterByWeek: weeklyOf(roster),
      incomingByWeek: weeklyOf(incoming),
      outgoingPlayerIds,
    });
  }

  it("is a per-week rate, not a season total", () => {
    const result = swapOf(["WR"], [candidate("wr1", "WR", 12)]);
    expect(result.positionPointsBefore.WR).toBeCloseTo(12, 6);
  });

  it("counts starters only, so sending a bench player changes nothing", () => {
    const result = swapOf(
      ["WR"],
      [candidate("wr1", "WR", 12), candidate("bench", "WR", 8)],
      [],
      ["bench"],
    );
    expect(result.positionPointsBefore).toEqual({ WR: 12 });
    expect(result.positionPointsAfter).toEqual({ WR: 12 });
    expect(result.outgoingStartWeeks.bench).toBe(0);
  });

  it("gives an arriving player who never starts no points", () => {
    const result = swapOf(["WR"], [candidate("wr1", "WR", 12)], [candidate("in", "WR", 8)]);
    expect(result.positionPointsAfter.WR).toBeCloseTo(12, 6);
  });

  it("counts a FLEX starter under his own position", () => {
    const result = swapOf(
      ["WR", "FLEX"],
      [candidate("wr1", "WR", 12), candidate("rb1", "RB", 9)],
    );
    expect(result.positionPointsBefore).toEqual({ WR: 12, RB: 9 });
  });

  it("counts the players arriving in the trade", () => {
    const result = swapOf(
      ["WR", "WR"],
      [candidate("out", "WR", 10), candidate("keep", "WR", 8)],
      [candidate("in", "WR", 16)],
      ["out"],
    );
    expect(result.positionPointsBefore.WR).toBeCloseTo(18, 6);
    expect(result.positionPointsAfter.WR).toBeCloseTo(24, 6);
  });

  it("keeps a position whose starters fall to nothing, as zero", () => {
    const result = swapOf(["RB", "WR"], [candidate("rb", "RB", 14)], [], ["rb"]);
    expect(result.positionPointsAfter.RB).toBe(0);
  });

  it("leaves out a position no slot can take", () => {
    const result = swapOf(["WR"], [candidate("wr1", "WR", 12), candidate("k", "K", 9)]);
    expect(Object.keys(result.positionPointsBefore)).toEqual(["WR"]);
  });

  it("returns empty records when there are no weeks left", () => {
    const result = swapOf(["WR"], [], [], [], []);
    expect(result.positionPointsBefore).toEqual({});
    expect(result.positionPointsAfter).toEqual({});
  });
});

describe("depth cost", () => {
  const rb: ResolvedAsset = {
    kind: "player",
    playerId: "rb",
    sleeperId: "1",
    name: "Somebody",
    position: "RB",
    team: "BUF",
    value: 100,
    age: 25,
    projPoints: 10,
    isInactive: false,
  };

  it("names the position a starter is sent from", () => {
    expect(depthCostOf({ RB: 24 }, { RB: 13 }, [rb], { rb: 11 })).toEqual({
      position: "RB",
      gap: 11,
    });
  });

  it("stays quiet when the player sent never started", () => {
    expect(depthCostOf({ RB: 24 }, { RB: 13 }, [rb], { rb: 0 })).toBeNull();
  });

  it("ignores a drop at a position nothing is sent from", () => {
    expect(depthCostOf({ WR: 20, RB: 10 }, { WR: 12, RB: 25 }, [rb], { rb: 4 })).toBeNull();
  });
});

describe("computeRosterSwap per-slot averages", () => {
  const slots = ["QB", "RB", "WR", "FLEX"];

  it("matches what buildOptimalLineup produces for the same week", () => {
    // The point of carrying these out of the swap is that they are the SAME
    // numbers a caller would get by rebuilding every lineup. If they ever
    // disagree, the caller that stopped rebuilding is now wrong.
    const roster = [
      candidate("qb", "QB", 20),
      candidate("rb", "RB", 14),
      candidate("wr", "WR", 11),
      candidate("flex", "RB", 9),
    ];
    const result = computeRosterSwap({
      slots,
      weeks: WEEKS,
      rosterByWeek: weeklyOf(roster),
      incomingByWeek: new Map(),
      outgoingPlayerIds: [],
    });

    const direct = buildOptimalLineup(slots, roster);
    direct.slots.forEach((slot, i) => {
      expect(result.slotPointsBefore[i]).toBeCloseTo(slot.points, 6);
    });
  });

  it("is a per-week rate, so it is comparable with meanBefore", () => {
    const roster = [candidate("qb", "QB", 20), candidate("rb", "RB", 14)];
    const result = computeRosterSwap({
      slots,
      weeks: WEEKS,
      rosterByWeek: weeklyOf(roster),
      incomingByWeek: new Map(),
      outgoingPlayerIds: [],
    });
    const summed = result.slotPointsBefore.reduce((t, v) => t + v, 0);
    expect(summed).toBeCloseTo(result.meanBefore, 6);
  });

  it("raises the lineup total when an upgrade arrives, wherever it seats", () => {
    // A LIMIT THIS TEST EXISTS TO PIN DOWN. buildOptimalLineup guarantees the
    // optimal TOTAL, not a canonical assignment across interchangeable slots.
    // Hand this roster a 19-point receiver and the augmenting path seats him in
    // FLEX and slides the 4-point incumbent into WR, so the WR slot's own figure
    // does not move at all. The TOTAL is what improved, and the total is what
    // the lineup reasons report.
    const roster = [
      candidate("qb", "QB", 20),
      candidate("rb", "RB", 14),
      candidate("wr", "WR", 4),
    ];
    const result = computeRosterSwap({
      slots,
      weeks: WEEKS,
      rosterByWeek: weeklyOf(roster),
      incomingByWeek: weeklyOf([candidate("wr2", "WR", 19)]),
      outgoingPlayerIds: [],
    });

    expect(result.meanAfter).toBeGreaterThan(result.meanBefore);
    expect(result.delta).toBeCloseTo(19, 6);

    const summedAfter = result.slotPointsAfter.reduce((t, v) => t + v, 0);
    expect(summedAfter).toBeCloseTo(result.meanAfter, 6);

    // The 19 landed somewhere, and it is the FLEX rather than the WR slot. This
    // is why fillsHoleReason gates on the weakest slot ACTUALLY improving: when
    // the upgrade seats elsewhere it stays silent instead of reporting a slot
    // that did not change.
    const wrIndex = slots.indexOf("WR");
    const flexIndex = slots.indexOf("FLEX");
    expect(result.slotPointsAfter[wrIndex]).toBeCloseTo(4, 6);
    expect(result.slotPointsAfter[flexIndex]).toBeCloseTo(19, 6);
  });

  it("identifies the weakest slot without rebuilding a lineup", () => {
    // The whole reason the averages are carried out: this used to cost 28 exact
    // augmenting-path fills to recover.
    const roster = [
      candidate("qb", "QB", 22),
      candidate("rb", "RB", 15),
      candidate("wr", "WR", 3),
      candidate("flex", "RB", 10),
    ];
    const result = computeRosterSwap({
      slots,
      weeks: WEEKS,
      rosterByWeek: weeklyOf(roster),
      incomingByWeek: new Map(),
      outgoingPlayerIds: [],
    });
    let worst = 0;
    for (let i = 1; i < result.slotPointsBefore.length; i += 1) {
      if (result.slotPointsBefore[i] < result.slotPointsBefore[worst]) worst = i;
    }
    expect(slots[worst]).toBe("WR");
  });

  it("falls to zeros rather than NaN when there are no weeks left", () => {
    const result = computeRosterSwap({
      slots,
      weeks: [],
      rosterByWeek: new Map(),
      incomingByWeek: new Map(),
      outgoingPlayerIds: [],
    });
    expect(result.slotPointsBefore).toEqual([0, 0, 0, 0]);
    expect(result.slotPointsAfter).toEqual([0, 0, 0, 0]);
  });
});

describe("position figures over uneven weeks", () => {
  const TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const sum = (r: Record<string, number>) => Object.values(r).reduce((t, v) => t + v, 0);
  /** byes: player id to the one week he has no projection. */
  function byWeek(players: LineupCandidate[], byes: Record<string, number> = {}) {
    return new Map(TEN.map((w) => [w, players.filter((c) => byes[c.playerId] !== w)]));
  }
  const sent = (playerId: string, position: "RB" | "WR"): ResolvedAsset => ({
    kind: "player",
    playerId,
    sleeperId: playerId,
    name: "Somebody",
    position,
    team: "BUF",
    value: 100,
    age: 25,
    projPoints: 6,
    isInactive: false,
  });
  const backs = [candidate("a", "RB", 15), candidate("b", "RB", 13), candidate("c", "RB", 11)];

  it("does not pin a FLEX loss on a player who covered one bye", () => {
    const result = computeRosterSwap({
      slots: ["RB", "RB", "FLEX"],
      weeks: TEN,
      rosterByWeek: byWeek([...backs, candidate("d", "RB", 6)], { a: 3 }),
      incomingByWeek: byWeek([candidate("wr", "WR", 18)]),
      outgoingPlayerIds: ["d"],
    });
    expect(result.outgoingStartWeeks.d).toBe(1);
    expect(result.outgoingStarterPoints.d).toBeCloseTo(0.6, 6);
    expect(result.incomingStarterPoints.wr).toBeCloseTo(18, 6);
    expect(
      depthCostOf(
        result.positionPointsBefore,
        result.positionPointsAfter,
        [sent("d", "RB")],
        result.outgoingStarterPoints,
      ),
    ).toBeNull();
  });

  it("gives an arrival who only covers a bye a small share of the drop", () => {
    const result = computeRosterSwap({
      slots: ["RB", "RB", "FLEX"],
      weeks: TEN,
      rosterByWeek: byWeek(backs, { a: 3 }),
      incomingByWeek: byWeek([candidate("wr", "WR", 18), candidate("e", "RB", 6)], { wr: 3 }),
      outgoingPlayerIds: [],
    });
    expect(result.incomingStarterPoints.e).toBeCloseTo(0.6, 6);
    expect(result.positionPointsAfter.RB).toBeLessThan(result.positionPointsBefore.RB);
  });

  it("adds up to the lineup change with a bye and a superflex", () => {
    const result = computeRosterSwap({
      slots: ["QB", "RB", "WR", "SUPER_FLEX"],
      weeks: TEN,
      rosterByWeek: byWeek(
        [
          candidate("q1", "QB", 20),
          candidate("q2", "QB", 16),
          candidate("r", "RB", 12),
          candidate("w", "WR", 9),
        ],
        { q1: 4 },
      ),
      incomingByWeek: byWeek([candidate("w2", "WR", 14)]),
      outgoingPlayerIds: ["q2"],
    });
    expect(sum(result.positionPointsAfter) - sum(result.positionPointsBefore)).toBeCloseTo(
      result.delta,
      6,
    );
  });

  it("adds up with a defender who has two positions, under his own", () => {
    const edge: LineupCandidate = { ...candidate("dl", "DL", 7), eligible: ["DL", "LB"] };
    const result = computeRosterSwap({
      slots: ["LB", "IDP_FLEX"],
      slotMap: IDP_SLOT_ELIGIBILITY,
      weeks: TEN,
      rosterByWeek: byWeek([edge, candidate("lb", "LB", 6), candidate("db", "DB", 5)]),
      incomingByWeek: new Map(),
      outgoingPlayerIds: ["lb"],
    });
    expect(result.positionPointsBefore).toEqual({ DL: 7, LB: 6, DB: 0 });
    expect(result.positionPointsAfter).toEqual({ DL: 7, LB: 0, DB: 5 });
    expect(sum(result.positionPointsAfter) - sum(result.positionPointsBefore)).toBeCloseTo(
      result.delta,
      6,
    );
  });
});
