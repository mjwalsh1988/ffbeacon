import { describe, it, expect } from "vitest";
import { weekSlate } from "@/lib/test-week-slate";
import { DEFAULT_POWER_PULSE_SETTINGS } from "@/lib/power-pulse/default-settings";
import type {
  AccuracyRow,
  DefenseRow,
  PlayerRow,
  ProjectionRow,
} from "@/lib/power-pulse/load";
import { slotEligibility, type PulsePosition } from "@/lib/power-pulse/types";
import {
  buildMatchupView,
  type BuildMatchupInput,
  type MatchupSideInput,
} from "./matchup";
import type { SetLineupEntry } from "./lineups";
import { alignedStartingSlots } from "./slots";
import type { ScheduleSlot } from "./types";

const WEEK = 5;

/**
 * `position` is a plain string so a test can hand in an IDP position. Real
 * PlayerRow rows only ever carry the six positions Sleeper projects, because
 * loadPlayers filters to them, but the schedule view still has to render an IDP
 * slot with whatever the roster holds.
 */
function player(
  sleeperId: string,
  position: string,
  name = sleeperId,
): PlayerRow {
  return {
    playerId: `p-${sleeperId}`,
    sleeperId,
    name,
    position: position as PulsePosition,
    team: "BUF",
    injuryStatus: null,
    depthOrder: null,
  };
}

function projection(
  playerId: string,
  points: number,
  week = WEEK,
): ProjectionRow {
  return {
    playerId,
    week,
    opponent: "SF",
    // No stat line, so scoreWithFallback uses the stored columns. All three are
    // the same number so the test does not depend on which base gets picked.
    statLine: null,
    ppr: points,
    halfPpr: points,
    std: points,
  };
}

type World = {
  slots: ScheduleSlot[];
  players: Map<string, PlayerRow>;
  projections: Map<string, ProjectionRow>;
};

/** Build the resolved-player and projection maps from a compact description. */
function world(
  rosterPositions: string[],
  roster: { id: string; position: string; points?: number | null }[],
): World {
  const players = new Map<string, PlayerRow>();
  const projections = new Map<string, ProjectionRow>();
  for (const entry of roster) {
    const row = player(entry.id, entry.position);
    players.set(entry.id, row);
    if (entry.points !== null && entry.points !== undefined) {
      projections.set(
        `${row.playerId}|${WEEK}`,
        projection(row.playerId, entry.points),
      );
    }
  }
  return { slots: alignedStartingSlots(rosterPositions), players, projections };
}

function setLineup(
  slots: ScheduleSlot[],
  ids: (string | null)[],
): SetLineupEntry[] {
  return slots.map((slot, i) => ({
    slot,
    sleeperId: ids[i] ?? null,
    actualPoints: null,
  }));
}

function side(
  slots: ScheduleSlot[],
  opts: {
    rosterId?: number;
    starters: (string | null)[];
    all: string[];
    reserve?: string[];
    taxi?: string[];
    actualTotal?: number | null;
    officialPoints?: number | null;
    actualByPlayer?: Record<string, number>;
  },
): MatchupSideInput {
  return {
    sleeperRosterId: opts.rosterId ?? 1,
    rosterRowId: `r-${opts.rosterId ?? 1}`,
    teamName: `Team ${opts.rosterId ?? 1}`,
    ownerHandle: null,
    ownerAvatarId: null,
    record: { wins: 3, losses: 1, ties: 0 },
    pulseRank: 2,
    setLineup: setLineup(slots, opts.starters),
    allPlayerSleeperIds: opts.all,
    reserveSleeperIds: opts.reserve ?? [],
    taxiSleeperIds: opts.taxi ?? [],
    actualTotal: opts.actualTotal ?? null,
    officialPoints: opts.officialPoints ?? opts.actualTotal ?? null,
    actualByPlayer: new Map(Object.entries(opts.actualByPlayer ?? {})),
  };
}

function input(
  w: World,
  home: MatchupSideInput,
  away: MatchupSideInput | null,
  overrides: Partial<BuildMatchupInput> = {},
): BuildMatchupInput {
  return {
    week: WEEK,
    season: 2026,
    currentWeek: WEEK,
    isFinal: false,
    slots: w.slots,
    home,
    away,
    players: w.players,
    projections: w.projections,
    accuracy: new Map<string, AccuracyRow>(),
    defense: new Map<string, DefenseRow>(),
    defenseSeasons: [],
    scoringSettings: null,
    settings: DEFAULT_POWER_PULSE_SETTINGS,
    ...overrides,
  };
}

describe("buildMatchupView totals", () => {
  it("lets a bye contribute nothing instead of a zero", () => {
    const w = world(
      ["QB", "RB", "WR", "FLEX", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        // No projection row at all. That is a bye, or a player Sleeper does not
        // publish. Either way it is an absent number, not a zero.
        { id: "rb1", position: "RB", points: null },
        { id: "wr1", position: "WR", points: 15 },
        { id: "rb2", position: "RB", points: 10 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1", "rb1", "wr1", "rb2"],
          all: ["qb1", "rb1", "wr1", "rb2"],
        }),
        null,
      ),
    );

    expect(view.home.projectedTotal).toBeCloseTo(45, 5);
    expect(view.home.unprojectedSlots).toBe(1);
    const rbSlot = view.home.slots[1];
    expect(rbSlot.player?.sleeperId).toBe("rb1");
    expect(rbSlot.player?.projected).toBeNull();
    expect(rbSlot.player?.sigma).toBeNull();
  });

  it("renders an IDP slot with its player, no projection, and outside the totals", () => {
    const w = world(
      ["QB", "LB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "lb1", position: "LB", points: null },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, { starters: ["qb1", "lb1"], all: ["qb1", "lb1"] }),
        null,
      ),
    );

    expect(view.hasUnprojectableSlots).toBe(true);
    const idpSlot = view.home.slots[1];
    expect(idpSlot.slot.projectable).toBe(false);
    expect(idpSlot.player?.name).toBe("lb1");
    expect(idpSlot.player?.projected).toBeNull();
    expect(idpSlot.player?.opponentMultiplier).toBeNull();
    expect(view.home.unprojectedSlots).toBe(1);
    // The QB alone. An IDP slot filled with zero would put every team on a
    // floor no team can reach.
    expect(view.home.projectedTotal).toBeCloseTo(20, 5);
    expect(view.home.optimalTotal).toBeCloseTo(20, 5);
  });

  it("keeps an unresolvable player in its slot rather than shifting the lineup", () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 12 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, { starters: ["ghost", "rb1"], all: ["ghost", "rb1"] }),
        null,
      ),
    );

    expect(view.home.slots[0].player?.name).toBe("Unknown player");
    expect(view.home.slots[0].player?.playerId).toBeNull();
    expect(view.home.slots[1].player?.sleeperId).toBe("rb1");
    expect(view.home.unprojectedSlots).toBe(1);
  });

  it("reports no win probability when the roster is unpaired", () => {
    const w = world(["QB", "BN"], [{ id: "qb1", position: "QB", points: 20 }]);
    const view = buildMatchupView(
      input(w, side(w.slots, { starters: ["qb1"], all: ["qb1"] }), null),
    );
    expect(view.away).toBeNull();
    expect(view.homeWinProb).toBeNull();
  });

  it("gives the stronger side a win probability above a half", () => {
    const w = world(
      ["QB", "BN"],
      [
        { id: "qb1", position: "QB", points: 26 },
        { id: "qb2", position: "QB", points: 14 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, { rosterId: 1, starters: ["qb1"], all: ["qb1"] }),
        side(w.slots, { rosterId: 2, starters: ["qb2"], all: ["qb2"] }),
      ),
    );
    expect(view.homeWinProb).not.toBeNull();
    expect(view.homeWinProb as number).toBeGreaterThan(0.5);
    expect(view.isCurrent).toBe(true);
  });
});

describe("buildMatchupView on a final week", () => {
  it("reports actual points and no win probability", () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 12 },
        { id: "qb2", position: "QB", points: 18 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          rosterId: 1,
          starters: ["qb1", "rb1"],
          all: ["qb1", "rb1"],
          actualTotal: 31.7,
          actualByPlayer: { qb1: 24.1, rb1: 7.6 },
        }),
        side(w.slots, {
          rosterId: 2,
          starters: ["qb2"],
          all: ["qb2"],
          actualTotal: 28.4,
        }),
        { isFinal: true },
      ),
    );

    expect(view.isFinal).toBe(true);
    expect(view.isCurrent).toBe(false);
    expect(view.homeWinProb).toBeNull();
    expect(view.home.actualTotal).toBe(31.7);
    expect(view.home.slots[0].player?.actual).toBe(24.1);
    expect(view.home.slots[1].player?.actual).toBe(7.6);
  });

  it("falls back to the slot's own points when the per-player map is missing", () => {
    const w = world(["QB", "BN"], [{ id: "qb1", position: "QB", points: 20 }]);
    const home = side(w.slots, {
      starters: ["qb1"],
      all: ["qb1"],
      actualTotal: 24.1,
    });
    home.setLineup[0].actualPoints = 24.1;
    const view = buildMatchupView(input(w, home, null, { isFinal: true }));
    expect(view.home.slots[0].player?.actual).toBe(24.1);
  });

  it("leaves actual null on a week nobody has scored in yet", () => {
    const w = world(["QB", "BN"], [{ id: "qb1", position: "QB", points: 20 }]);
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1"],
          all: ["qb1"],
          // Sleeper publishes the current week's row from Tuesday with every
          // score at zero. That is not a game in progress, and a table of 0.0s
          // presented as results is exactly what this asserts against.
          actualByPlayer: { qb1: 0 },
        }),
        null,
      ),
    );
    expect(view.resultsVisible).toBe(false);
    expect(view.home.slots[0].player?.actual).toBeNull();
    expect(view.home.actualTotal).toBeNull();
    expect(view.home.scoredTotal).toBeNull();
  });
});

describe("a week in progress", () => {
  /**
   * POINTS ON THE BOARD MAKE A WEEK LIVE, and a live week DISPLAYS results
   * while everything that GRADES it keeps waiting for Sleeper to settle the
   * week. These two switches drifting into one is what would tell a manager at
   * one o'clock on a Sunday that they had left forty points on their bench,
   * when three of their starters kick off at four.
   */
  it("shows real points as soon as anybody scores, without settling the week", () => {
    const w = world(["QB", "BN"], [{ id: "qb1", position: "QB", points: 20 }]);
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1"],
          all: ["qb1"],
          officialPoints: 24.1,
          actualByPlayer: { qb1: 24.1 },
        }),
        null,
      ),
    );

    expect(view.resultsVisible).toBe(true);
    expect(view.isFinal).toBe(false);
    // Displayed.
    expect(view.home.slots[0].player?.actual).toBe(24.1);
    expect(view.home.scoredTotal).toBe(24.1);
    // Not graded. `actualTotal` feeds the retrospective and stays final-only.
    expect(view.home.actualTotal).toBeNull();
  });

  it("has no score for a player whose game has not kicked off", () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 14 },
      ],
    );
    w.players.get("rb1")!.team = "KC";
    const build = (kcKickoff: string) =>
      buildMatchupView(
        input(
          w,
          side(w.slots, {
            starters: ["qb1", "rb1"],
            all: ["qb1", "rb1"],
            officialPoints: 24.1,
            actualByPlayer: { qb1: 24.1, rb1: 0 },
          }),
          null,
          {
            nowMs: Date.parse("2026-10-05T20:00:00Z"),
            kickoffByTeam: new Map([["KC", kcKickoff]]),
          },
        ),
      ).home.slots[1].player;

    expect(build("2026-10-06T00:15:00Z")).toMatchObject({ actual: null, notPlayedYet: true });
    // Kicked off and scored nothing: a real zero.
    expect(build("2026-10-05T17:00:00Z")?.actual).toBe(0);
  });

  it("counts the opponent's kickoff as the week starting, for both sides", () => {
    const w = world(
      ["QB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "qb2", position: "QB", points: 18 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        // Nobody on this roster has kicked off yet.
        side(w.slots, { rosterId: 1, starters: ["qb1"], all: ["qb1"] }),
        side(w.slots, {
          rosterId: 2,
          starters: ["qb2"],
          all: ["qb2"],
          officialPoints: 11.4,
          actualByPlayer: { qb2: 11.4 },
        }),
      ),
    );

    // A team whose whole lineup plays Monday night has still had their
    // opponent's Sunday happen to them, so the whole matchup switches over
    // together rather than one column at a time.
    expect(view.resultsVisible).toBe(true);
    expect(view.away?.slots[0].player?.actual).toBe(11.4);
    // Nothing published for this one yet, which is a missing RESULT and stays
    // null rather than becoming a zero.
    expect(view.home.slots[0].player?.actual).toBeNull();
  });

});

describe("the settled-week bench retrospective", () => {
  /**
   * A roster where the projections and the results disagree completely.
   *
   * By projection the set lineup is already optimal, so a projection-graded
   * retrospective reports a perfect week. By what actually happened, the bench
   * back outscored the starter by fifteen. Only one of those is an answer to
   * "how many points did I leave on the bench in week 5".
   */
  const settled = () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 12 },
        { id: "rb2", position: "RB", points: 5 },
      ],
    );
    return { w };
  };

  it("grades the gap on actual points, not on the projections that were wrong", () => {
    const { w } = settled();
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1", "rb1"],
          all: ["qb1", "rb1", "rb2"],
          actualTotal: 28,
          actualByPlayer: { qb1: 24, rb1: 4, rb2: 19 },
        }),
        null,
        { isFinal: true },
      ),
    );

    // 24 + 19, not 20 + 12.
    expect(view.home.optimalTotal).toBeCloseTo(43, 5);
    expect(view.home.pointsLeftOnBench).toBeCloseTo(15, 5);
    // The projection column is untouched, so the table can still print both.
    expect(view.home.projectedTotal).toBeCloseTo(32, 5);
  });

  it("states the swap in the same currency as the gap", () => {
    const { w } = settled();
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1", "rb1"],
          all: ["qb1", "rb1", "rb2"],
          actualTotal: 28,
          actualByPlayer: { qb1: 24, rb1: 4, rb2: 19 },
        }),
        null,
        { isFinal: true },
      ),
    );

    expect(view.home.benchUpgrades).toHaveLength(1);
    const upgrade = view.home.benchUpgrades[0];
    expect(upgrade.inPlayer.sleeperId).toBe("rb2");
    expect(upgrade.outPlayer.sleeperId).toBe("rb1");
    // "would have outscored him by 15", which is what the box score says. The
    // projection said 5 against 12 and would have printed nothing at all.
    expect(upgrade.gain).toBeCloseTo(15, 5);
  });

  it("reports a perfect settled week when nothing on the bench beat the lineup", () => {
    const { w } = settled();
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1", "rb1"],
          all: ["qb1", "rb1", "rb2"],
          actualTotal: 39,
          actualByPlayer: { qb1: 24, rb1: 15, rb2: 3 },
        }),
        null,
        { isFinal: true },
      ),
    );
    expect(view.home.optimalTotal).toBeCloseTo(39, 5);
    expect(view.home.pointsLeftOnBench).toBe(0);
    expect(view.home.benchUpgrades).toEqual([]);
  });

  it("keeps the projection path on a week that has not been played", () => {
    const { w } = settled();
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1", "rb1"],
          all: ["qb1", "rb1", "rb2"],
          // Results are on file (Sleeper publishes live points mid-week) but the
          // week is not final, so they must not drive the comparison.
          actualByPlayer: { qb1: 24, rb1: 4, rb2: 19 },
        }),
        null,
      ),
    );
    expect(view.home.optimalTotal).toBeCloseTo(32, 5);
    expect(view.home.pointsLeftOnBench).toBe(0);
    expect(view.home.benchUpgrades).toEqual([]);
  });

  it("counts an IDP slot's real score once the week is settled", () => {
    // An IDP slot never receives a projection, so before the week it adds
    // nothing to either total. Afterwards it has a real number, and both sides
    // of the subtraction have to carry it or the gap is off by that much.
    const w = world(
      ["QB", "LB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "lb1", position: "LB", points: null },
        { id: "qb2", position: "QB", points: 10 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1", "lb1"],
          all: ["qb1", "lb1", "qb2"],
          actualTotal: 27,
          actualByPlayer: { qb1: 18, lb1: 9, qb2: 25 },
        }),
        null,
        { isFinal: true },
      ),
    );

    // Set: 18 + 9. Optimal: qb2 at 25 in the QB slot, plus the same 9 from the
    // slot the fill cannot touch.
    expect(view.home.optimalTotal).toBeCloseTo(34, 5);
    expect(view.home.pointsLeftOnBench).toBeCloseTo(7, 5);
  });
});

describe("bench upgrades", () => {
  it("finds the swap and names the slot it happens in", () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 5 },
        { id: "rb2", position: "RB", points: 12 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, { starters: ["qb1", "rb1"], all: ["qb1", "rb1", "rb2"] }),
        null,
      ),
    );

    expect(view.home.benchUpgrades).toHaveLength(1);
    const upgrade = view.home.benchUpgrades[0];
    expect(upgrade.inPlayer.sleeperId).toBe("rb2");
    expect(upgrade.outPlayer.sleeperId).toBe("rb1");
    expect(upgrade.slotLabel).toBe("RB");
    expect(upgrade.gain).toBeCloseTo(7, 5);
    expect(upgrade.requiresMove).toBe(false);
    expect(view.home.optimalTotal).toBeCloseTo(32, 5);
    expect(view.home.pointsLeftOnBench).toBeCloseTo(7, 5);
  });

  it("lists a taxi player but tags the roster move, and keeps them out of the optimal lineup", () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 5 },
        { id: "rb2", position: "RB", points: 12 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1", "rb1"],
          all: ["qb1", "rb1", "rb2"],
          taxi: ["rb2"],
        }),
        null,
      ),
    );

    expect(view.home.benchUpgrades).toHaveLength(1);
    expect(view.home.benchUpgrades[0].inPlayer.sleeperId).toBe("rb2");
    expect(view.home.benchUpgrades[0].requiresMove).toBe(true);
    expect(view.home.benchUpgrades[0].inPlayer.isInactive).toBe(true);
    // Sleeper will not let a taxi player into a lineup, so the best LEGAL
    // lineup is the one already set.
    expect(view.home.optimalTotal).toBeCloseTo(25, 5);
    expect(view.home.pointsLeftOnBench).toBe(0);
  });

  it("says nothing when the lineup is already the best one", () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 12 },
        { id: "rb2", position: "RB", points: 5 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, { starters: ["qb1", "rb1"], all: ["qb1", "rb1", "rb2"] }),
        null,
      ),
    );
    expect(view.home.benchUpgrades).toEqual([]);
    expect(view.home.pointsLeftOnBench).toBe(0);
  });

  it("ignores a gain below the printing threshold", () => {
    const w = world(
      ["RB", "BN"],
      [
        { id: "rb1", position: "RB", points: 10 },
        { id: "rb2", position: "RB", points: 10.3 },
      ],
    );
    const view = buildMatchupView(
      input(w, side(w.slots, { starters: ["rb1"], all: ["rb1", "rb2"] }), null),
    );
    expect(view.home.benchUpgrades).toEqual([]);
  });

  it("displaces each starter at most once", () => {
    // Three bench backs all want the same weak starter. Listing the swap three
    // times would read as three separate gains that stack, which they do not.
    const w = world(
      ["RB", "RB", "BN"],
      [
        { id: "rb1", position: "RB", points: 5 },
        { id: "rb2", position: "RB", points: 6 },
        { id: "rb3", position: "RB", points: 20 },
        { id: "rb4", position: "RB", points: 19 },
        { id: "rb5", position: "RB", points: 18 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["rb1", "rb2"],
          all: ["rb1", "rb2", "rb3", "rb4", "rb5"],
        }),
        null,
      ),
    );

    expect(view.home.benchUpgrades).toHaveLength(1);
    expect(view.home.benchUpgrades[0].inPlayer.sleeperId).toBe("rb3");
    expect(view.home.benchUpgrades[0].outPlayer.sleeperId).toBe("rb1");
    // The single swap is worth 15. The optimal lineup is worth 28 more than the
    // one set, because it replaces both starters. The two numbers are different
    // on purpose and the copy must never add the swaps up.
    expect(view.home.benchUpgrades[0].gain).toBeCloseTo(15, 5);
    expect(view.home.pointsLeftOnBench).toBeCloseTo(28, 5);
  });

  it("offers an empty starting slot as a target rather than displacing a starter", () => {
    // The manager left the WR slot open. Telling them to bench their weakest
    // eligible starter instead of pointing at the hole is the worst version of
    // this panel, and the hole is already counted in pointsLeftOnBench.
    const w = world(
      ["QB", "WR", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "wr1", position: "WR", points: 14 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, { starters: ["qb1", null], all: ["qb1", "wr1"] }),
        null,
      ),
    );

    expect(view.home.benchUpgrades).toHaveLength(1);
    const upgrade = view.home.benchUpgrades[0];
    expect(upgrade.inPlayer.sleeperId).toBe("wr1");
    expect(upgrade.slotLabel).toBe("WR");
    // An unfilled slot is worth nothing, so the whole projection is the gain.
    expect(upgrade.gain).toBeCloseTo(14, 5);
    expect(upgrade.outPlayer.name).toBe("an empty slot");
    expect(upgrade.outPlayer.playerId).toBeNull();
    expect(upgrade.outPlayer.projected).toBeNull();
    expect(upgrade.outPlayer.actual).toBeNull();
    // The gap and the swap agree, which is the point.
    expect(view.home.projectedTotal).toBeCloseTo(20, 5);
    expect(view.home.optimalTotal).toBeCloseTo(34, 5);
    expect(view.home.pointsLeftOnBench).toBeCloseTo(14, 5);
  });

  it("prefers the empty slot over an occupied one when both are eligible", () => {
    const w = world(
      ["RB", "RB", "BN"],
      [
        { id: "rb1", position: "RB", points: 9 },
        { id: "rb2", position: "RB", points: 15 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, { starters: ["rb1", null], all: ["rb1", "rb2"] }),
        null,
      ),
    );

    expect(view.home.benchUpgrades).toHaveLength(1);
    expect(view.home.benchUpgrades[0].outPlayer.name).toBe("an empty slot");
    expect(view.home.benchUpgrades[0].gain).toBeCloseTo(15, 5);
  });

  it("does not treat an ungradeable starter as a zero-point target", () => {
    // rb1 is on a bye, so there is no number for him. Calling that zero would
    // invent a fifteen point gain out of our own missing data.
    const w = world(
      ["RB", "BN"],
      [
        { id: "rb1", position: "RB", points: null },
        { id: "rb2", position: "RB", points: 15 },
      ],
    );
    const view = buildMatchupView(
      input(w, side(w.slots, { starters: ["rb1"], all: ["rb1", "rb2"] }), null),
    );
    expect(view.home.benchUpgrades).toEqual([]);
  });

  it("does not propose a player for a slot they cannot fill", () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 5 },
        { id: "te1", position: "TE", points: 18 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, { starters: ["qb1", "rb1"], all: ["qb1", "rb1", "te1"] }),
        null,
      ),
    );
    // A tight end is eligible for neither QB nor RB, so there is no swap even
    // though he outscores both starters.
    expect(view.home.benchUpgrades).toEqual([]);
  });
});

/**
 * A settled week is graded against the roster AS IT STOOD THAT WEEK, not as it
 * stands today. The IR and taxi lists are current ones, and week 2 is when
 * week 1's injuries land on IR: grading against today's list counted the
 * injured starter in "what you scored" and left him out of "the best lineup
 * you had". Same rule as lib/league-lineups/build.ts and the Manager Ledger.
 */
describe("settled week, roster as of that week", () => {
  it("keeps a starter who has since gone on IR and left the roster in the best lineup", () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 12 },
        { id: "rb2", position: "RB", points: 8 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1", "rb1"],
          // rb1 was dropped after the week and is on nobody's roster now.
          all: ["qb1", "rb2"],
          reserve: ["rb1"],
          actualTotal: 38.1,
          actualByPlayer: { qb1: 24.1, rb1: 14, rb2: 9 },
        }),
        null,
        { isFinal: true },
      ),
    );

    expect(view.home.optimalTotal).toBeCloseTo(38.1, 5);
    expect(view.home.pointsLeftOnBench).toBe(0);
    expect(view.home.benchUpgrades).toHaveLength(0);
  });

  it("still names the bench player who outscored a starter now on IR", () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 12 },
        { id: "rb2", position: "RB", points: 8 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1", "rb1"],
          all: ["qb1", "rb1", "rb2"],
          reserve: ["rb1"],
          actualTotal: 27.1,
          actualByPlayer: { qb1: 24.1, rb1: 3, rb2: 12 },
        }),
        null,
        { isFinal: true },
      ),
    );

    expect(view.home.optimalTotal).toBeCloseTo(36.1, 5);
    expect(view.home.pointsLeftOnBench).toBeCloseTo(9, 5);
    expect(view.home.benchUpgrades).toHaveLength(1);
    expect(view.home.benchUpgrades[0].inPlayer.sleeperId).toBe("rb2");
    expect(view.home.benchUpgrades[0].outPlayer.sleeperId).toBe("rb1");
    expect(view.home.benchUpgrades[0].gain).toBeCloseTo(9, 5);
  });

  it("does not let today's taxi list keep a player who started that week out of the fill", () => {
    const w = world(
      ["QB", "RB", "BN"],
      [
        { id: "qb1", position: "QB", points: 20 },
        { id: "rb1", position: "RB", points: 12 },
      ],
    );
    const view = buildMatchupView(
      input(
        w,
        side(w.slots, {
          starters: ["qb1", "rb1"],
          all: ["qb1", "rb1"],
          taxi: ["rb1"],
          actualTotal: 30,
          actualByPlayer: { qb1: 20, rb1: 10 },
        }),
        null,
        { isFinal: true },
      ),
    );

    expect(view.home.optimalTotal).toBeCloseTo(30, 5);
    expect(view.home.pointsLeftOnBench).toBe(0);
  });
});

describe("the IDP switch (plan IDP-304)", () => {
  const SCORING = { pass_yd: 0.04, pass_td: 4, rush_yd: 0.1, rush_td: 6, rec: 1, rec_yd: 0.1, rec_td: 6, idp_tkl_solo: 2, idp_tkl_ast: 1, idp_sack: 6 };
  const ON = slotEligibility(true);

  function idpWorld(on: boolean): World {
    const players = new Map<string, PlayerRow>([
      ["qb1", player("qb1", "QB")],
      ["lb1", player("lb1", "LB")],
      ["edge", { ...player("edge", "DL"), eligible: ["DL", "LB"] }],
    ]);
    const projections = new Map<string, ProjectionRow>([
      [`p-qb1|${WEEK}`, projection("p-qb1", 20)],
      [`p-lb1|${WEEK}`, { ...projection("p-lb1", 0), ppr: null, halfPpr: null, std: null, statLine: { idp_tkl_solo: 4, idp_tkl_ast: 2 }, availability: "projected" }],
      [`p-edge|${WEEK}`, { ...projection("p-edge", 0), ppr: null, halfPpr: null, std: null, statLine: { idp_tkl_solo: 3, idp_tkl_ast: 1, idp_sack: 1 }, availability: "projected" }],
    ]);
    const slots = alignedStartingSlots(["QB", "LB", "IDP_FLEX", "BN"], on ? ON : undefined);
    return { slots, players, projections };
  }

  it("with the switch off, the loader-shaped LB row stays unprojected and out of the totals", () => {
    const w = idpWorld(false);
    const view = buildMatchupView(
      input(w, side(w.slots, { starters: ["qb1", "lb1", null], all: ["qb1", "lb1", "edge"] }), null, {
        scoringSettings: SCORING,
      }),
    );
    expect(view.home.slots[1].player?.projected).toBeNull();
    expect(view.home.projectedTotal).toBeCloseTo(20, 5);
    expect(view.home.benchUpgrades).toEqual([]);
  });

  it("with the switch on, the same LB is projected under the league's IDP rules and the empty flex is offered", () => {
    const w = idpWorld(true);
    const view = buildMatchupView(
      input(w, side(w.slots, { starters: ["qb1", "lb1", null], all: ["qb1", "lb1", "edge"] }), null, {
        scoringSettings: SCORING,
        idpEnabled: true,
      }),
    );
    // 4 solo x 2 + 2 assisted x 1 = 10, before any multiplier.
    expect(view.home.slots[1].player?.projected).toBeGreaterThan(0);
    expect(view.hasUnprojectableSlots).toBe(false);
    expect(view.home.unprojectedSlots).toBe(0);
    // The DL/LB bench player fills the empty IDP flex.
    const move = view.home.benchUpgrades[0];
    expect(move?.inPlayer.sleeperId).toBe("edge");
    expect(move?.slotLabel).toBe("IDP");
    expect(view.home.pointsLeftOnBench).toBeGreaterThan(0);
  });
});

describe("the share of weeks played in the player window", () => {
  const w = world(["QB", "BN"], [{ id: "qb1", position: "QB", points: 20 }]);
  const shownFor = (shownAvailability?: BuildMatchupInput["shownAvailability"]) => {
    const view = buildMatchupView(
      input(w, side(w.slots, { starters: ["qb1"], all: ["qb1"] }), null, {
        accuracy: new Map<string, AccuracyRow>([
          [
            "p-qb1",
            {
              playerId: "p-qb1",
              shrunkMultiplier: 1,
              beatRate: 0.5,
              availabilityRate: 1,
              ratioStdev: 0.4,
              weeksPlayed: 12,
            },
          ],
        ]),
        shownAvailability,
      }),
    );
    return view.home.slots[0].player!;
  };

  it("is the shown rate, and leaves the projection alone", () => {
    const shown = shownFor(new Map([["p-qb1", { rate: 0.67, weeksRuledOut: 9 }]]));
    expect(shown.availability).toBe(0.67);
    expect(shown.availabilityRuledOut).toBe(9);
    expect(shown.projected).toBe(shownFor().projected);
  });

  it("never falls back to the model's availability", () => {
    expect(shownFor().availability).toBeNull();
    const failed = shownFor(new Map([["p-qb1", { rate: null, unread: true as const }]]));
    expect(failed.availability).toBeNull();
    expect(failed.availabilityUnread).toBe(true);
  });
});

describe("the NFL opponent comes from the week's games", () => {
  const build = (over: Partial<BuildMatchupInput> = {}, team: string | null = "PHI") => {
    const w = world(["QB", "BN"], [{ id: "hurts", position: "QB", points: 0 }]);
    w.players.get("hurts")!.team = team;
    const key = `p-hurts|${WEEK}`;
    w.projections.set(key, {
      ...w.projections.get(key)!,
      team: "PHI",
      opponent: null,
      availability: "out",
    });
    const view = buildMatchupView(
      input(w, side(w.slots, { starters: ["hurts"], all: ["hurts"] }), null, {
        gamesByTeam: weekSlate(),
        ...over,
      }),
    );
    return view.home.slots[0].player;
  };

  it("shows an out player his team's opponent", () => {
    expect(build()).toMatchObject({
      nflOpponent: "HOU",
      nflIsHome: true,
      opponentMultiplier: null,
    });
  });

  it("keeps a true bye, a free agent and a failed read apart", () => {
    expect(build({ gamesByTeam: weekSlate(["PHI"]) })?.nflGame).toBe("bye");
    expect(build({}, null)?.nflGame).toBe("no-team");
    const failed = build({ gamesByTeam: new Map() });
    expect(failed?.nflOpponent).toBeNull();
    expect(failed?.nflGame).toBeUndefined();
  });

  it("keeps a traded player's past week on the team he was on", () => {
    expect(build({ currentWeek: WEEK + 1 }, "DAL")?.nflOpponent).toBe("HOU");
  });
});

describe("an unread or partial schedule", () => {
  const view = (over: Partial<BuildMatchupInput>) => {
    const w = world(["QB", "BN"], [{ id: "qb", position: "QB", points: 20 }]);
    w.players.get("qb")!.team = "PHI";
    w.projections.set(`p-qb|${WEEK}`, { ...w.projections.get(`p-qb|${WEEK}`)!, opponent: "HOU" });
    const home = side(w.slots, { starters: ["qb"], all: ["qb"], actualByPlayer: { qb: 0 } });
    const away = side(w.slots, { rosterId: 2, starters: [null], all: [], actualByPlayer: { z: 5 } });
    return buildMatchupView(input(w, home, away, over));
  };

  it("says the score is not available and marks the view", () => {
    const built = view({ nowMs: Date.now(), kickoffsUnread: true, scheduleUnread: true });
    expect(built.scheduleUnread).toBe(true);
    expect(built.home.slots[0].player).toMatchObject({ actual: null, scoreUnread: true });
    expect(built.home.slots[0].player?.notPlayedYet).toBeUndefined();
  });

  it("shows a past week's team and keeps today's team for the win chance clock", () => {
    const built = view({ pastWeeks: new Map([["p-qb", { team: "DAL", opponent: "NYG" }]]) });
    expect(built.home.slots[0].player).toMatchObject({ team: "DAL", clockTeam: "PHI", nflOpponent: "NYG" });
  });

  it("takes the venue from the week's games when the season schedule is unread", () => {
    const built = view({ gamesByTeam: weekSlate(), homeAwayByTeamWeek: null });
    expect(built.home.slots[0].player?.nflIsHome).toBe(true);
  });
});

describe("a released player's leftover row", () => {
  it("names no game for a player with no team", () => {
    const w = world(["QB", "BN"], [{ id: "qb", position: "QB", points: 20 }]);
    w.players.get("qb")!.team = null;
    w.projections.set(`p-qb|${WEEK}`, {
      ...w.projections.get(`p-qb|${WEEK}`)!,
      team: "NYG",
      opponent: "DET",
    });
    const home = side(w.slots, { starters: ["qb"], all: ["qb"] });
    const away = side(w.slots, { rosterId: 2, starters: [null], all: [] });
    const built = buildMatchupView(input(w, home, away, { gamesByTeam: weekSlate() }));
    expect(built.home.slots[0].player).toMatchObject({
      nflOpponent: null,
      nflGame: "no-team",
      projected: 20,
    });
  });
});
