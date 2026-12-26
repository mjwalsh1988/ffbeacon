import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The whole league bid on fixed inputs. It checks that the steps are joined
 * correctly, so it asserts direction and consistency, not exact dollars.
 */

vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => ({}),
  createAdminClient: () => ({}),
}));

const world = vi.hoisted(() => ({
  week: 10,
  chopped: false,
  idp: false,
  waiverOrder: false,
  games: [] as Array<{ season: number; week: number; snapPct: number; teamSnaps: number; touches: number }>,
  recent: null as number | null,
  /** Player id to its injury status and, per week, points and availability. */
  players: new Map<string, Record<string, unknown>>(),
  projections: [] as Array<Record<string, unknown>>,
  rosters: [] as Array<Record<string, unknown>>,
  projectionReads: 0,
  keeper: false,
  /** Player id to this season's points a game. */
  averages: new Map<string, number>(),
  freeDefenders: [] as string[],
  positionsAsked: [] as unknown[],
}));

vi.mock("@/lib/live-week", () => ({ resolveLiveWeek: async () => world.week }));
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/power-pulse/settings", async () => {
  const { DEFAULT_POWER_PULSE_SETTINGS } = await import("@/lib/power-pulse/default-settings");
  return {
    loadPowerPulseSettings: async () => ({
      ...DEFAULT_POWER_PULSE_SETTINGS,
      idp: { ...DEFAULT_POWER_PULSE_SETTINGS.idp, enabled: world.idp },
    }),
  };
});
vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: async () => ({
    season: 2026,
    sleeperLeagueId: "x",
    name: "Test",
    chopped: world.chopped,
    playoffWeekStart: 15,
    playoffTeams: 2,
    playoffRoundType: 0,
    medianMatch: false,
    rosterPositions: world.idp ? ["QB", "RB", "WR", "LB", "SUPER_FLEX", "BN"] : ["QB", "RB", "WR", "SUPER_FLEX", "BN"],
    scoringSettings: { rec_yd: 0.1, rec_td: 6, idp_tkl_solo: 1 },
  }),
  loadRosters: async () => world.rosters,
  loadPlayers: async (_: unknown, ids: string[], options?: { positions?: unknown }) => {
    world.positionsAsked.push(options?.positions);
    return new Map([...world.players].filter(([id]) => ids.includes(id)));
  },
  loadProjections: async () => {
    world.projectionReads += 1;
    return world.projections;
  },
  loadAccuracy: async () => new Map(),
  loadDefenseSplits: async () => new Map(),
  loadSchedule: async () => ({
    weeks: [10, 11, 12, 13, 14].map((week, i) => {
      const [a, b, c, d] = [
        [1, 2, 3, 4],
        [1, 3, 2, 4],
        [1, 4, 2, 3],
      ][i % 3];
      return {
        week,
        isFinal: week < world.week,
        opponents: new Map([[a, b], [b, a], [c, d], [d, c]]),
      };
    }),
    setLineups: new Map(),
  }),
}));
vi.mock("./league-chopped", async (original) => ({
  ...(await original<object>()),
  loadAliveRosterIds: async () => [1, 2, 3, 4],
  loadSeasonPoints: async () => new Map([1, 2, 3, 4].map((team) => [team, 900])),
}));
vi.mock("./league-load", async (original) => ({
  ...(await original<object>()),
  loadLeagueMoney: async () => ({
    totalBudget: 100,
    minBid: 0,
    sleeperType: 0,
    waiverOrder: world.waiverOrder,
    budgets: [1, 2, 3, 4].map((team) => ({ sleeperRosterId: team, remaining: 100 })),
  }),
  loadTeamNames: async () => new Map([[2, "Rivals"]]),
  loadLeagueValueContext: async () => ({ formatConfigId: null, valueSourceSlug: null, isKeeperLeague: world.keeper }),
  loadPlayerValues: async () => (world.keeper ? new Map([["claim", 5000]]) : new Map()),
  loadEliteValue: async () => (world.keeper ? 6000 : null),
  loadPulseRank: async () => null,
  loadSeasonAverages: async (_: unknown, players: Array<{ playerId: string }>) =>
    new Map(players.flatMap((p) => {
      const average = world.averages.get(p.playerId);
      return average === undefined ? [] : [[p.playerId, average] as const];
    })),
  loadGameLogs: async () => world.games,
  loadRecentPointsPerGame: async () => world.recent,
  loadPositionalFinishes: async () => [],
  loadTeamDepth: async () => [],
  loadAuctionHistory: async () => [],
}));
vi.mock("@/lib/idp/free-agents", async (original) => ({
  ...(await original<object>()),
  loadIdpFreeAgents: async () =>
    world.freeDefenders.map((id) => ({ position: "LB", sleeperId: id })),
}));
vi.mock("./priors-read", async (original) => ({
  ...(await original<object>()),
  loadPriorCellsCached: async () => [],
}));
vi.mock("@/lib/league-positional-war-data", () => ({ loadPositionalWarView: async () => null }));

import { DEFAULT_FAAB_SETTINGS } from "./default-settings";
import { calculateLeagueFaab } from "./league-faab";

function add(id: string, position: string, points: number) {
  world.players.set(id, {
    playerId: id,
    sleeperId: id,
    name: id,
    position,
    team: null,
    injuryStatus: null,
    depthOrder: null,
    eligible: [position],
  });
  const defender = position === "LB";
  for (let week = 10; week <= 18; week += 1) {
    world.projections.push({
      playerId: id,
      week,
      opponent: null,
      availability: "projected",
      statLine: defender ? { idp_tkl_solo: points } : { rec_yd: points * 10 },
      ppr: defender ? null : points,
      halfPpr: defender ? null : points,
      std: defender ? null : points,
    });
  }
}

/** Set one player hurt, with the source declining to project the listed weeks. */
function hurt(id: string, status: string, outWeeks: number[]) {
  world.players.set(id, { ...world.players.get(id), injuryStatus: status });
  for (const row of world.projections) {
    if (row.playerId === id && outWeeks.includes(row.week as number)) row.availability = "out";
  }
}

beforeEach(() => {
  world.week = 10;
  world.chopped = false;
  world.idp = false;
  world.waiverOrder = false;
  world.games = [];
  world.recent = null;
  world.players = new Map();
  world.projections = [];
  world.projectionReads = 0;
  world.keeper = false;
  world.averages = new Map();
  world.freeDefenders = [];
  world.positionsAsked = [];
  const base = { QB: 18, RB: 11, WR: 13 } as const;
  for (const team of [1, 2, 3, 4]) {
    for (const [position, points] of Object.entries(base)) add(`${position}${team}`, position, points);
    add(`QBB${team}`, "QB", 14);
    add(`LB${team}`, "LB", 9);
  }
  add("claim", "RB", 16);
  world.rosters = [1, 2, 3, 4].map((team) => {
    const ids = [`QB${team}`, `RB${team}`, `WR${team}`, `QBB${team}`, `LB${team}`];
    return {
      sleeperRosterId: team,
      playerSleeperIds: ids,
      starterSleeperIds: ids,
      reserveSleeperIds: [],
      taxiSleeperIds: [],
      wins: 5,
      losses: 4,
      ties: 0,
      pointsFor: 900,
    };
  });
});

async function outcome(candidate = "claim", extra: Record<string, unknown> = {}) {
  return calculateLeagueFaab({} as never, {
    leagueRowId: "l",
    sleeperRosterId: 1,
    candidateSleeperId: candidate,
    needLevel: "medium",
    settings: DEFAULT_FAAB_SETTINGS,
    ...extra,
  } as never);
}

async function price(candidate = "claim") {
  const result = await outcome(candidate);
  if (!result.ok) throw new Error(result.error);
  return result.report;
}

describe("an ordinary league", () => {
  it("prices a better player higher and keeps the ladder in order", async () => {
    add("scrub", "RB", 6);
    const good = await price();
    const bad = await price("scrub");
    expect(good.marginal?.netPointsPerWeek).toBeGreaterThan(bad.marginal?.netPointsPerWeek as number);
    expect(good.marginal?.playoffOddsAfter).toBeGreaterThan(good.marginal?.playoffOddsBefore as number);
    expect(good.ladder.bid.dollars).toBeGreaterThan(bad.ladder.bid.dollars);
    expect(good.ladder.walkAway.dollars).toBeGreaterThanOrEqual(good.ladder.bid.dollars);
    expect(good.ladder.walkAway.dollars).toBeLessThanOrEqual(100);
  });
});

describe("a league with defenders", () => {
  it("values a better linebacker from his stat line", async () => {
    world.idp = true;
    add("tackler", "LB", 20);
    const report = await price("tackler");
    expect(report.marginal?.netPointsPerWeek).toBeGreaterThan(5);
    expect(report.ladder.bid.dollars).toBeGreaterThan(0);
  });
});

describe("a chopped league", () => {
  it("lowers the risk of being chopped and reports no playoff odds", async () => {
    world.chopped = true;
    const report = await price();
    expect(report.leagueKind).toBe("chopped");
    expect(report.marginal?.playoffOddsBefore).toBeNull();
    expect(report.chopped?.after.pChoppedThisWeek).toBeLessThan(
      report.chopped?.before.pChoppedThisWeek as number,
    );
    expect(report.notices.join(" ")).not.toContain("playoff odds");
  });
});

describe("a player whose role just grew, with playoff weeks", () => {
  it("still counts playoff weeks only by the chance of reaching them", async () => {
    world.games = [1, 2, 3, 4, 5, 6, 7, 8].map((week) => ({
      season: 2026,
      week,
      snapPct: week > 5 ? 0.85 : 0.2,
      teamSnaps: 60,
      touches: week > 5 ? 18 : 3,
    }));
    // A much bigger week in the playoffs, so counting those weeks in full
    // would move the average.
    for (const row of world.projections) {
      if (row.playerId === "claim" && (row.week as number) >= 15) {
        Object.assign(row, { statLine: { rec_yd: 400 }, ppr: 40, halfPpr: 40, std: 40 });
      }
    }
    // A blend weight of zero leaves the projection alone, so the rebuilt swap
    // must give the same answer as the one it replaces.
    const settings = {
      ...DEFAULT_FAAB_SETTINGS,
      breakout: { ...DEFAULT_FAAB_SETTINGS.breakout, blendWeight: 0 },
    };
    const run = async () => {
      const result = await outcome("claim", { settings });
      if (!result.ok) throw new Error(result.error);
      return result.report;
    };
    world.recent = 16;
    const blended = await run();
    world.recent = null;
    const unblended = await run();
    expect(blended.notices).toContain("Projection adjusted for his new role.");
    expect(unblended.marginal?.playoffOddsBefore).toBeLessThan(100);
    expect(blended.marginal?.netPointsPerWeek).toBeCloseTo(
      unblended.marginal?.netPointsPerWeek as number,
      5,
    );
  });
});

describe("injured starters", () => {
  it("names a starter the source has ruled out, on the reserve list or not", async () => {
    hurt("QB1", "OUT", [10]);
    hurt("WR1", "IR", [10, 11, 12]);
    world.rosters[0].reserveSleeperIds = ["WR1"];
    const report = await price();
    expect(report.injuredStarters.map((s) => s.name).sort()).toEqual(["QB1", "WR1"]);
  });

  it("falls back to the set lineup when no week is left to judge by", async () => {
    hurt("QB1", "IR", [10, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect((await price()).injuredStarters.map((s) => s.name)).toEqual(["QB1"]);
  });
});

describe("the superflex quarterback emergency", () => {
  /** Every other route to the dump range is shut, so it is the only one left. */
  const onlyEmergency = {
    ...DEFAULT_FAAB_SETTINGS,
    leagueDump: {
      ...DEFAULT_FAAB_SETTINGS.leagueDump,
      oddsPointsThreshold: 1000,
      pointsPerWeekThreshold: 1000,
      contestedRivals: 1000,
    },
  };
  const bid = async (candidate: string) => {
    const result = await outcome(candidate, { settings: onlyEmergency });
    if (!result.ok) throw new Error(result.error);
    return result.report;
  };

  it("fires for a quarterback who starts this week and adds 3 or more", async () => {
    hurt("QB1", "OUT", [10]);
    add("arm", "QB", 16);
    const report = await bid("arm");
    expect(report.isDumpCandidate).toBe(true);
    expect(report.ladder.walkAway.dollars).toBeGreaterThanOrEqual(70);
  });

  it("stays off for a quarterback who adds 0.9 a week", async () => {
    hurt("QB1", "OUT", [10]);
    add("arm", "QB", 5);
    const report = await bid("arm");
    expect(report.marginal?.netPointsPerWeek).toBeLessThan(1);
    expect(report.isDumpCandidate).toBe(false);
    expect(report.ladder.walkAway.dollars).toBeLessThan(70);
  });

  it("stays off for a quarterback who never starts", async () => {
    hurt("QB1", "IR", [10, 11, 12]);
    add("QBC1", "QB", 15);
    world.rosters[0].playerSleeperIds = [...(world.rosters[0].playerSleeperIds as string[]), "QBC1"];
    world.rosters[0].reserveSleeperIds = ["QB1"];
    for (const points of [5, 12]) {
      add(`arm${points}`, "QB", points);
      const report = await bid(`arm${points}`);
      expect(report.marginal?.weeksStarting).toBe(0);
      expect(report.isDumpCandidate).toBe(false);
    }
  });

  it("does not count the claimed quarterback as the hurt one", async () => {
    hurt("QB1", "DOUBTFUL", []);
    expect((await bid("QB1")).isDumpCandidate).toBe(false);
  });
});

describe("a hurt star with no projected week left", () => {
  const everyWeek = [10, 11, 12, 13, 14, 15, 16, 17, 18];
  const benched = () => {
    world.rosters[0].starterSleeperIds = ["RB1", "WR1", "QBB1", "LB1"];
  };

  it("is found on the season average after the manager benches him", async () => {
    hurt("QB1", "OUT", everyWeek);
    benched();
    world.averages.set("QB1", 21);
    expect((await price()).injuredStarters.map((s) => s.name)).toEqual(["QB1"]);
  });

  it("is left off when the average would not start him", async () => {
    hurt("QB1", "OUT", everyWeek);
    add("QBC1", "QB", 15);
    world.rosters[0].playerSleeperIds = [...(world.rosters[0].playerSleeperIds as string[]), "QBC1"];
    world.averages.set("QB1", 2);
    expect((await price()).injuredStarters).toEqual([]);
  });
});

describe("a reserve tag the source has moved past", () => {
  it("is not reported as out when he is projected this week", async () => {
    hurt("WR1", "IR", []);
    expect((await price()).injuredStarters).toEqual([]);
  });
});

describe("a chopped league bid on a defender", () => {
  it("counts the free defenders who project nearly as well", async () => {
    world.chopped = true;
    world.idp = true;
    add("tackler", "LB", 12);
    add("near", "LB", 11);
    add("far", "LB", 2);
    world.freeDefenders = ["tackler", "near", "far"];
    const report = await price("tackler");
    expect(report.chopped?.substitutes).toBe(1);
    expect(world.positionsAsked.at(-1)).toContain("LB");
  });

  it("says not counted, never zero, when there is no board to count from", async () => {
    world.chopped = true;
    expect((await price()).chopped?.substitutes).toBeNull();
  });
});

describe("after the fantasy regular season", () => {
  it("says the season is over, not that no schedule is stored", async () => {
    world.week = 15;
    const notices = (await price()).notices.join(" ");
    expect(notices).toContain(
      "The fantasy regular season is over, so there are no playoff odds. This bid is priced on your lineup points for week 15 only.",
    );
    expect(notices).not.toContain("no stored schedule");
  });
});

describe("after the regular season in a dynasty league", () => {
  it("says the dynasty value is in the price", async () => {
    world.week = 15;
    world.keeper = true;
    expect((await price()).notices.join(" ")).toContain(
      "This bid is priced on your lineup points for week 15 and his dynasty value.",
    );
  });
});

describe("a waiver order league", () => {
  it("is refused in words", async () => {
    world.waiverOrder = true;
    expect(await outcome()).toEqual({
      ok: false,
      error: "This league claims players by waiver order and has no FAAB bidding, so there is no bid to price.",
    });
  });
});

describe("a rostered player", () => {
  it("stops before projections only when asked to", async () => {
    expect(await outcome("RB2", { skipRostered: true })).toEqual({
      ok: false,
      error: "RB2 is already rostered in this league.",
      rosteredBy: "Rivals",
    });
    expect(world.projectionReads).toBe(0);
    const single = await price("RB2");
    expect(single.availability).toBe("rostered");
  });
});
