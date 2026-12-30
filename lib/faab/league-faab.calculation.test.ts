import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The whole league bid on fixed inputs. It checks that the steps are joined
 * correctly, so it asserts direction and consistency, not exact dollars.
 */

vi.mock("@/lib/analytics", () => ({ trackEvent: () => {}, currentSection: () => "faab" }));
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
  playoffTeams: 2,
  roundType: 0,
  bracket: null as Array<Record<string, unknown>> | null,
  hasPlayoffs: true,
  /** Roster id to its final weekly scores. */
  results: new Map<number, Array<{ week: number; points: number }>>(),
  resultsError: false,
  resultReads: 0,
  /** Roster id to its money left, where it is not the usual figure. */
  budgets: new Map<number, number>(),
  minBid: 0,
  rivalBudget: 100,
  /** Dynasty value of every player on team 1, so a cut costs something. */
  ownValue: 0,
  noBudgetRow: false,
  /** The candidate's model availability; null gives him no accuracy row. */
  availability: null as number | null,
  shown: { rate: 0.71, weeksRuledOut: 3 } as Record<string, unknown>,
}));
vi.mock("@/lib/projections/shown-availability", () => ({
  loadShownAvailability: async () => new Map([["claim", world.shown]]),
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
    playoffTeams: world.playoffTeams,
    playoffRoundType: world.roundType,
    winnersBracket: world.bracket,
    hasPlayoffs: world.hasPlayoffs,
    medianMatch: false,
    rosterPositions: world.idp ? ["QB", "RB", "WR", "LB", "SUPER_FLEX", "BN"] : ["QB", "RB", "WR", "SUPER_FLEX", "BN"],
    scoringSettings: { rec_yd: 0.1, rec_td: 6, idp_tkl_solo: 1 },
  }),
  loadRosters: async () => world.rosters,
  loadCompletedResults: async () => {
    world.resultReads += 1;
    if (world.resultsError) throw new Error("power pulse results load failed: down");
    return world.results;
  },
  loadPlayers: async (_: unknown, ids: string[], options?: { positions?: unknown }) => {
    world.positionsAsked.push(options?.positions);
    return new Map([...world.players].filter(([id]) => ids.includes(id)));
  },
  loadProjections: async () => {
    world.projectionReads += 1;
    return world.projections;
  },
  loadAccuracy: async () =>
    new Map(
      world.availability === null
        ? []
        : [
            [
              "claim",
              { playerId: "claim", shrunkMultiplier: 1, beatRate: null, availabilityRate: world.availability, ratioStdev: null, weeksPlayed: 10 },
            ],
          ],
    ),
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
    minBid: world.minBid,
    sleeperType: 0,
    waiverOrder: world.waiverOrder,
    budgets: [1, 2, 3, 4]
      .filter((team) => !(world.noBudgetRow && team === 1))
      .map((team) => ({
        sleeperRosterId: team,
        remaining: world.budgets.get(team) ?? (team === 1 ? 100 : world.rivalBudget),
      })),
  }),
  loadTeamNames: async () => new Map([[2, "Rivals"]]),
  loadLeagueValueContext: async () => ({ formatConfigId: null, valueSourceSlug: null, isKeeperLeague: world.keeper }),
  loadPlayerValues: async () =>
    world.keeper
      ? new Map([
          ["claim", 5000],
          ...["QB1", "RB1", "WR1", "QBB1", "LB1"].map((id) => [id, world.ownValue] as const),
        ])
      : new Map(),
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
import * as whatIf from "@/lib/power-pulse/what-if";
import { BidResult, viewFromLeagueReport } from "@/components/faab/bid-result";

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
  world.playoffTeams = 2;
  world.roundType = 0;
  world.bracket = null;
  world.hasPlayoffs = true;
  world.results = new Map();
  world.resultsError = false;
  world.resultReads = 0;
  world.budgets = new Map();
  world.minBid = 0;
  world.rivalBudget = 100;
  world.ownValue = 0;
  world.noBudgetRow = false;
  world.availability = null;
  world.shown = { rate: 0.71, weeksRuledOut: 3 };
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

describe("the misses time line", () => {
  it("prints the shown share of weeks, not the model's", async () => {
    world.availability = 0.5;
    const report = await price();
    expect(JSON.stringify(report)).toContain(
      "Played only 71% of the weeks he was projected or ruled out for.",
    );
  });

  it.each([false, true])("adds the line on the shown share alone and changes no other figure, chopped %s", async (chopped) => {
    world.chopped = chopped;
    world.availability = 1;
    const withLine = await price();
    world.shown = { rate: null, unread: true };
    const without = await price();

    const line = withLine.signals.find((s) => s.id === "availability");
    expect(line?.multiplier).toBe(1);
    expect(without.signals.some((s) => s.id === "availability")).toBe(false);
    expect({ ...withLine, signals: withLine.signals.filter((s) => s !== line) }).toEqual(without);
  });
});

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

describe("the league's own playoff rules", () => {
  it("reach the season simulation, a fixed bracket when the league has no other", async () => {
    const spy = vi.spyOn(whatIf, "simulateWithReplacements");
    world.playoffTeams = 4;
    await price();
    expect(spy.mock.calls[0][0].options).toMatchObject({
      playoffTeams: 4,
      playoffSeedType: 0,
      divisions: 0,
    });
    spy.mockRestore();
  });

  it("leave a team with no players out of the season simulation", async () => {
    const spy = vi.spyOn(whatIf, "simulateWithReplacements");
    world.rosters = world.rosters.map((r) =>
      r.sleeperRosterId === 4 ? { ...r, playerSleeperIds: [], starterSleeperIds: [] } : r,
    );
    await price();
    expect(spy.mock.calls[0][0].rosters.map((r) => r.sleeperRosterId)).toEqual([1, 2, 3]);
    spy.mockRestore();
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
  it("says the bracket could not be read, not that no schedule is stored", async () => {
    world.week = 15;
    const report = await price();
    expect(report.playoffNote).toBe(
      "We could not read this league's playoff bracket, so this bid is not priced for the playoffs. It counts your lineup for week 15 only.",
    );
    expect(report.notices.join(" ")).not.toContain("no stored schedule");
  });
});

describe("after the regular season in a dynasty league", () => {
  it("says the dynasty value is in the price", async () => {
    world.week = 15;
    world.keeper = true;
    expect((await price()).playoffNote).toContain(
      "It counts his dynasty value and your lineup for week 15.",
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

/** Value bid, sure bid, walk away and headline, read off the code before the change. */
const KEEPER_BEFORE = [42, 69, 55, "Worth a real bid"];

/** A title game. Null winner means not played yet. */
const game = (r: number, m: number, t1: number | null, t2: number | null, w: number | null = null) => ({
  r,
  m,
  t1,
  t2,
  w,
  l: w === null ? null : w === t1 ? t2 : t1,
  ...(r > 1 && m === 9 ? { p: 1 } : {}),
});

describe("a league minimum above the money left", () => {
  const short = async (extra: Record<string, unknown> = {}) => {
    const result = await outcome("claim", { budgetOverride: 2, ...extra });
    if (!result.ok) throw new Error(result.error);
    return result.report;
  };
  const card = (report: Awaited<ReturnType<typeof short>>) =>
    renderToStaticMarkup(
      createElement(BidResult, {
        view: viewFromLeagueReport(report),
        goal: "value",
        onGoalChange: () => {},
        onAnnounce: () => {},
      }),
    );

  it.each([
    [false, true, "you have 2 left, so you cannot claim him."],
    [true, false, "this team has 2 left, so this team cannot claim him."],
  ])("gives an ordinary card no figure, chopped %s, own team %s", async (chopped, ownTeam, end) => {
    world.chopped = chopped;
    world.minBid = 5;
    const report = await short({ ownTeam });
    expect(report.headline).toBe("Not enough FAAB left");
    expect(report.cannotBidNote).toBe(`This league's minimum bid is 5 FAAB and ${end}`);
    expect(report.explanation).toBe(report.cannotBidNote);
    expect(report.reasons).toEqual([]);
    const html = card(report);
    expect(html).toContain("Not enough FAAB left");
    expect(html).not.toMatch(/Bid \d|walk away|Worth up to|Copy bid|Share image|chance to win/i);
  });

  it("is unaffected with no minimum, even with nothing left", async () => {
    const report = await short({ budgetOverride: 0 });
    expect(report.cannotBidNote).toBeNull();
    expect(card(report)).toContain("Copy bid");
  });

  it("does not read an unknown budget as zero", async () => {
    world.minBid = 5;
    world.noBudgetRow = true;
    expect((await price()).cannotBidNote).toBeNull();
  });
});

describe("bids in the fantasy playoffs", () => {
  /** Four teams make it: two rounds, weeks 15 and 16. */
  const fourTeams = (semi: number | null = null) => {
    world.playoffTeams = 4;
    world.bracket = [
      game(1, 1, 1, 4, semi),
      game(1, 2, 2, 3, semi === null ? null : 2),
      game(2, 9, semi, semi === null ? null : 2),
    ];
  };
  /** Give the claim a bigger week, to see how much that week counts. */
  const bigWeek = (week: number) => {
    for (const row of world.projections) {
      if (row.playerId === "claim" && row.week === week) {
        Object.assign(row, { statLine: { rec_yd: 400 }, ppr: 40, halfPpr: 40, std: 40 });
      }
    }
  };
  /** Points a week the claim adds in each week, from the report itself. */
  const added = (report: Awaited<ReturnType<typeof price>>) =>
    new Map(report.marginal?.weeks.map((w) => [w.week, w.pointsAdded]));
  const weighted = (report: Awaited<ReturnType<typeof price>>, weights: Array<[number, number]>) =>
    weights.reduce((sum, [week, weight]) => sum + (added(report).get(week) ?? 0) * weight, 0) /
    weights.reduce((sum, [, weight]) => sum + weight, 0);

  it("counts the next week at half for a team still alive", async () => {
    world.week = 15;
    fourTeams();
    bigWeek(16);
    const report = await price();
    expect(report.marginal?.netPointsPerWeek).toBeCloseTo(weighted(report, [[15, 1], [16, 0.5]]), 5);
    expect(report.playoffNote).toBe(
      "Your team is still in the playoffs. This bid counts the current round in full and gives later rounds less weight, because they may not be reached.",
    );
    expect(report.explanation.startsWith(report.playoffNote as string)).toBe(true);
  });

  it("counts half, then a quarter, with three rounds left", async () => {
    world.week = 15;
    world.playoffTeams = 8;
    world.bracket = [
      game(1, 1, 1, 4),
      game(1, 2, 2, 3),
      game(2, 3, null, null),
      game(3, 9, null, null),
    ];
    bigWeek(17);
    const report = await price();
    expect(report.marginal?.netPointsPerWeek).toBeCloseTo(
      weighted(report, [[15, 1], [16, 0.5], [17, 0.25]]),
      5,
    );
  });

  it("counts both weeks of a two-week round the same", async () => {
    world.week = 15;
    world.roundType = 2;
    fourTeams();
    bigWeek(16);
    const report = await price();
    expect(report.marginal?.netPointsPerWeek).toBeCloseTo(
      weighted(report, [[15, 1], [16, 1], [17, 0.5], [18, 0.5]]),
      5,
    );
  });

  it("skips this week for a team on a bye", async () => {
    world.week = 15;
    world.playoffTeams = 3;
    world.bracket = [game(1, 1, 2, 3), game(2, 9, 1, null)];
    bigWeek(16);
    const report = await price();
    expect(report.marginal?.netPointsPerWeek).toBeCloseTo(added(report).get(16) as number, 5);
    expect(report.playoffNote).toBe(
      "Your team has a playoff bye, so this week does not count. The bid starts with the next game.",
    );
    expect(report.marginal?.weeksConsidered).toBe(1);
  });

  it("counts only what is left in the last round", async () => {
    world.week = 16;
    fourTeams(1);
    const report = await price();
    expect(report.marginal?.weeksConsidered).toBe(1);
    expect(report.playoffNote).toBe(
      "Your team is in the last playoff round. This bid counts the weeks left in it.",
    );
  });

  it("bids the minimum for an eliminated redraft team", async () => {
    world.week = 16;
    fourTeams(4);
    const report = await price();
    expect(report.headline).toBe("Bid the minimum");
    expect([report.ladder.bid.dollars, report.ladder.bidsByGoal.sure.dollars, report.ladder.walkAway.dollars]).toEqual([0, 0, 0]);
    expect(report.isDumpCandidate).toBe(false);
    expect(report.reasons).toEqual([]);
    expect(report.explanation).toBe(
      "Your team is out of the playoffs, so this claim cannot win you the title. Bid the league minimum if you still want him. 1 other team is out of the playoffs. It can still bid, but the chance to win does not count it.",
    );
    expect(report.oneBid).toBe(true);
    expect(report.ladder.rivalTop).toBeNull();
    // Nothing on the card argues with a single minimum figure.
    expect(report.notices.join(" ")).not.toMatch(/deliberately wide|roster upgrade alone/);
  });

  it("words the minimum bid for a looked-up team", async () => {
    world.week = 16;
    fourTeams(4);
    const result = await outcome("claim", { ownTeam: false });
    if (!result.ok) throw new Error(result.error);
    expect(result.report.playoffNote).toContain("This team is out of the playoffs, so this claim cannot win it the title.");
  });

  it("prices an eliminated dynasty team on dynasty value only", async () => {
    world.week = 16;
    world.keeper = true;
    fourTeams(4);
    const quiet = await price();
    bigWeek(16);
    const loud = await price();
    const figures = (r: typeof quiet) => [
      r.ladder.bid.dollars,
      r.ladder.bidsByGoal.sure.dollars,
      r.ladder.walkAway.dollars,
    ];
    expect(figures(loud)).toEqual(figures(quiet));
    expect(quiet.ladder.walkAway.dollars).toBeGreaterThan(0);
    expect(loud.isDumpCandidate).toBe(false);
    expect(loud.headline).toBe("A player to keep");
    expect(loud.reasons).toEqual([]);
    expect(loud.explanation).not.toContain("points a week");
    expect(loud.playoffNote).toBe("Your team is out of the playoffs. This bid counts his dynasty value only.");
  });

  it("bids above the minimum for a player to keep who would not start", async () => {
    world.week = 16;
    world.keeper = true;
    fourTeams(4);
    for (const row of world.projections) {
      if (row.playerId === "claim") Object.assign(row, { statLine: { rec_yd: 1 }, ppr: 0.1, halfPpr: 0.1, std: 0.1 });
    }
    const report = await price();
    expect(report.marginal?.isBenchOnly).toBe(true);
    expect(report.ladder.bid.dollars).toBeGreaterThan(0);
    expect(report.headline).toBe("A player to keep");
  });

  it("bids the minimum when an eliminated dynasty team has no value for him", async () => {
    world.week = 16;
    world.keeper = true;
    fourTeams(4);
    const result = await outcome("WR2");
    if (!result.ok) throw new Error(result.error);
    expect(result.report.ladder.walkAway.dollars).toBe(0);
    expect(result.report.playoffNote).toBe(
      "Your team is out of the playoffs and we have no dynasty value for him. Bid the league minimum if you still want him.",
    );
  });

  it.each([
    ["starts this week", 16],
    ["sits on the bench", 0.1],
  ])("holds an eliminated dynasty bid at the league minimum when he %s", async (_name, points) => {
    world.week = 16;
    world.keeper = true;
    world.minBid = 1;
    // Every player he could replace is worth more, so his worth comes to nothing.
    world.ownValue = 9000;
    fourTeams(4);
    for (const row of world.projections) {
      if (row.playerId === "claim") {
        Object.assign(row, { statLine: { rec_yd: points * 10 }, ppr: points, halfPpr: points, std: points });
      }
    }
    const report = await price();
    expect([report.ladder.bid.dollars, report.ladder.bidsByGoal.sure.dollars, report.ladder.walkAway.dollars]).toEqual([1, 1, 1]);
    expect(report.headline).toBe("Bid the minimum");
  });

  it("does not bid a player to keep past what the richest rival holds", async () => {
    world.week = 16;
    world.keeper = true;
    world.rivalBudget = 12;
    fourTeams(4);
    const report = await price();
    expect(report.ladder.walkAway.dollars).toBeGreaterThan(13);
    expect([report.ladder.bid.dollars, report.ladder.bidsByGoal.sure.dollars]).toEqual([13, 13]);
    expect(report.explanation).toContain(
      `On dynasty value he is worth up to ${report.ladder.walkAway.dollars} FAAB to you. The richest rival has 12 FAAB left, so 13 is enough.`,
    );
  });

  it("says the league minimum is enough when the rivals hold less than it", async () => {
    world.week = 16;
    world.keeper = true;
    world.rivalBudget = 0;
    world.minBid = 5;
    fourTeams(4);
    const report = await price();
    expect(report.ladder.bid.dollars).toBe(5);
    expect(report.explanation).toContain("The richest rival has 0 FAAB left, so the league minimum is enough.");
  });

  it.each([
    [false, true, "you have 2 left, so you cannot claim him."],
    [true, true, "you have 2 left, so you cannot claim him."],
    [true, false, "this team has 2 left, so this team cannot claim him."],
  ])("says there is no bid under an unaffordable minimum, keeper %s, own team %s", async (keeper, ownTeam, end) => {
    world.week = 16;
    world.keeper = keeper;
    world.minBid = 5;
    fourTeams(4);
    const result = await outcome("claim", { ownTeam, budgetOverride: 2 });
    if (!result.ok) throw new Error(result.error);
    expect(result.report.headline).toBe("Not enough FAAB left");
    expect(result.report.cannotBidNote).toBe(`This league's minimum bid is 5 FAAB and ${end}`);
    expect(result.report.explanation).toContain(result.report.cannotBidNote as string);
    expect(result.report.explanation).not.toContain("Bid the league minimum");
  });

  it.each([
    [true, "he is worth more than the 12 FAAB you have left."],
    [false, "he is worth more than the 12 FAAB this team has left."],
  ])("says so when the money left is the limit, own team %s", async (ownTeam, sentence) => {
    world.week = 16;
    world.keeper = true;
    fourTeams(4);
    const result = await outcome("claim", { ownTeam, budgetOverride: 12 });
    if (!result.ok) throw new Error(result.error);
    expect(result.report.explanation).toContain(sentence);
    expect(result.report.explanation).not.toContain("worth up to");
    expect(result.report.ladder.walkAway.dollars).toBe(12);
  });

  it("does not speak of a dynasty value when the setting is off", async () => {
    world.week = 16;
    world.keeper = true;
    fourTeams(4);
    const result = await outcome("claim", {
      settings: {
        ...DEFAULT_FAAB_SETTINGS,
        dynastyValue: { ...DEFAULT_FAAB_SETTINGS.dynastyValue, enabled: false },
      },
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.report.playoffNote).toBe(
      "Your team is out of the playoffs, so this claim cannot win you the title. Bid the league minimum if you still want him.",
    );
  });

  it("reads the winners off the stored scores when Sleeper is late", async () => {
    world.week = 16;
    fourTeams();
    world.results = new Map([
      [1, [{ week: 15, points: 90 }]],
      [4, [{ week: 15, points: 120 }]],
      [2, [{ week: 15, points: 100 }]],
      [3, [{ week: 15, points: 80 }]],
    ]);
    expect((await price()).playoffNote).toContain("Your team is out of the playoffs");
    world.results.set(1, [{ week: 15, points: 130 }]);
    expect((await price()).playoffNote).toContain("Your team is in the last playoff round");
  });

  it.each([
    ["no scores", []],
    ["a tie", [[1, 100], [4, 100]]],
  ] as Array<[string, number[][]]>)("says we do not have the results with %s", async (_name, rows) => {
    world.week = 16;
    fourTeams();
    world.results = new Map(rows.map(([team, points]) => [team, [{ week: 15, points }]]));
    expect((await price()).playoffNote).toBe(
      "We do not have the results of the last playoff round yet, so this bid is not priced for the playoffs. It counts your lineup for week 16 only.",
    );
  });

  it("does not turn a failed score read into an answer", async () => {
    world.week = 16;
    fourTeams();
    world.resultsError = true;
    await expect(outcome()).rejects.toThrow("results load failed");
  });

  it("knows a team that missed the field is out while results are late", async () => {
    world.week = 16;
    fourTeams();
    // A fifth team takes a semifinal place, so team 1 missed the field.
    world.rosters.push({ ...world.rosters[3], sleeperRosterId: 5 });
    world.bracket = [game(1, 1, 2, 4), game(1, 2, 3, 5), game(2, 9, null, null)];
    expect((await price()).playoffNote).toContain("Your team is out of the playoffs");
  });

  it("knows a team that lost an earlier round is out while the next is late", async () => {
    world.week = 17;
    world.playoffTeams = 8;
    world.bracket = [
      game(1, 1, 1, 4, 4),
      game(1, 2, 2, 3, 2),
      game(2, 3, 4, 2),
      game(3, 9, null, null),
    ];
    expect((await price()).playoffNote).toContain("Your team is out of the playoffs");
  });

  it("keeps a bye team alive while the first round is late", async () => {
    world.week = 16;
    world.playoffTeams = 3;
    world.bracket = [game(1, 1, 2, 3), game(2, 9, 1, null)];
    expect((await price()).playoffNote).toContain("Your team is in the last playoff round");
  });

  it("leaves a bye week out of the weeks counted and the bench test", async () => {
    world.week = 15;
    world.playoffTeams = 3;
    world.bracket = [game(1, 1, 2, 3), game(2, 9, 1, null)];
    for (const row of world.projections) {
      if (row.playerId === "claim" && row.week !== 15) {
        Object.assign(row, { statLine: { rec_yd: 1 }, ppr: 0.1, halfPpr: 0.1, std: 0.1 });
      }
    }
    const report = await price();
    expect(report.marginal?.weeksConsidered).toBe(1);
    expect(report.marginal?.weeks.map((w) => w.week)).toEqual([16]);
    expect(report.marginal?.isBenchOnly).toBe(true);
  });

  it("tells a league with no playoffs nothing about a bracket", async () => {
    world.week = 15;
    world.hasPlayoffs = false;
    const report = await price();
    expect(report.playoffNote).toBe(
      "This league has no playoffs set in Sleeper. This bid counts your lineup for week 15 only.",
    );
    expect(report.marginal?.weeksConsidered).toBe(1);
    expect(report.oneBid).toBeFalsy();
  });

  it("keeps the half and the quarter whatever the admin playoff weight is", async () => {
    world.week = 15;
    fourTeams();
    bigWeek(16);
    const result = await outcome("claim", {
      settings: {
        ...DEFAULT_FAAB_SETTINGS,
        playoffValue: { ...DEFAULT_FAAB_SETTINGS.playoffValue, playoffWeekWeight: 3 },
      },
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.report.marginal?.netPointsPerWeek).toBeCloseTo(
      weighted(result.report, [[15, 1], [16, 0.5]]),
      5,
    );
  });

  it("says the playoffs are over once the title game is past", async () => {
    world.week = 17;
    fourTeams(1);
    expect((await price()).playoffNote).toContain("This league's playoffs are over");
  });

  it.each([
    ["no bracket", null],
    ["no playoff settings, so the default six teams do not match the bracket", "mismatch"],
  ])("does not guess with %s", async (_name, kind) => {
    world.week = 16;
    fourTeams();
    if (kind === null) world.bracket = null;
    if (kind === "mismatch") world.playoffTeams = 6;
    const report = await price();
    expect(report.playoffNote).toContain("We could not read this league's playoff bracket");
    expect(report.marginal?.weeksConsidered).toBeGreaterThan(0);
  });

  describe("teams knocked out of the playoffs", () => {
    const OUT_TWO =
      "2 teams are out of the playoffs. They can still bid, but this price and the chance to win do not count them.";
    const OUT_ONE =
      "1 team is out of the playoffs. It can still bid, but this price and the chance to win do not count it.";
    const listed = (report: Awaited<ReturnType<typeof price>>) => report.rivals.map((r) => r.rosterId).sort();
    const bids = (report: Awaited<ReturnType<typeof price>>) => [
      report.ladder.bidsByGoal.value.dollars,
      report.ladder.bidsByGoal.sure.dollars,
      report.ladder.walkAway.dollars,
    ];
    /** Week 15 scores: 1 beat 4, and 2 against 3 as given. */
    const scores = (two: number, three: number | null) => {
      world.results = new Map([
        [1, [{ week: 15, points: 130 }]],
        [4, [{ week: 15, points: 90 }]],
        [2, [{ week: 15, points: two }]],
        [3, three === null ? [] : [{ week: 15, points: three }]],
      ]);
    };

    it("are not rivals in a redraft league, and no bid rises for it", async () => {
      world.week = 16;
      fourTeams();
      const unknown = await price();
      expect([unknown.market.rivalsChecked, unknown.market.rivalsOut]).toEqual([3, 0]);
      expect(listed(unknown)).toEqual([2, 3, 4]);
      expect([unknown.explanation, ...unknown.notices].join(" ")).not.toContain("out of the playoffs");
      expect(unknown.market.rivalsUnsure).toBe(false);

      fourTeams(1);
      const known = await price();
      expect([known.market.interestedRivals, known.market.rivalsChecked, known.market.rivalsOut]).toEqual([1, 1, 2]);
      expect(listed(known)).toEqual([2]);
      expect(known.rivalsNotInterested).toBe(0);
      // Beside the bid, and nowhere else.
      expect(known.explanation).toContain(OUT_TWO);
      expect(known.notices.join(" ")).not.toContain("out of the playoffs");
      expect(known.market.rivalsUnsure).toBe(false);
      expect(known.reasons[0]).toBe("1 team still in the playoffs would start him.");
      bids(known).forEach((dollars, i) => expect(dollars).toBeLessThanOrEqual(bids(unknown)[i]));
      expect(known.ladder.bidsByGoal.sure.dollars).toBeLessThan(unknown.ladder.bidsByGoal.sure.dollars);
      expect(known.ladder.walkAway.dollars).toBe(unknown.ladder.walkAway.dollars);
    });

    it("say so when no team still in it would start him", async () => {
      world.week = 16;
      fourTeams(1);
      // Team 2 is better at both places he could start.
      for (const row of world.projections) {
        if (row.playerId === "RB2" || row.playerId === "QBB2") Object.assign(row, { statLine: { rec_yd: 300 }, ppr: 30, halfPpr: 30, std: 30 });
      }
      const report = await price();
      expect(report.market.interestedRivals).toBe(0);
      expect(report.rivalsNotInterested).toBe(1);
      expect(report.explanation).toContain(
        "No other team still in the playoffs would start him, so expect little competition.",
      );
      expect(report.reasons[0]).toBe("No other team still in the playoffs would start him.");
    });

    it("are still rivals in a keeper league, where nothing changes", async () => {
      world.week = 16;
      world.keeper = true;
      fourTeams(1);
      const report = await price();
      expect([report.market.interestedRivals, report.market.rivalsChecked, report.market.rivalsOut]).toEqual([3, 3, 0]);
      expect(listed(report)).toEqual([2, 3, 4]);
      expect(JSON.stringify(report)).not.toMatch(/still in the playoffs would|out of the playoffs/);
      // The bids this case gave before redraft leagues changed.
      expect([...bids(report), report.headline]).toEqual(KEEPER_BEFORE);
      expect(world.resultReads).toBe(0);
    });

    it.each([
      ["the regular season", () => { world.week = 14; fourTeams(1); }],
      ["a chopped league", () => { world.week = 16; world.chopped = true; fourTeams(1); }],
      ["a league with no bracket", () => { world.week = 16; fourTeams(1); world.bracket = null; }],
      ["a league whose playoffs are over", () => { world.week = 17; fourTeams(1); }],
    ])("are left alone in %s", async (_name, arrange) => {
      arrange();
      const report = await price();
      expect([report.market.rivalsChecked, report.market.rivalsOut]).toEqual([3, 0]);
      expect([report.explanation, ...report.notices].join(" ")).not.toMatch(/not count (it|them)\./);
    });

    it("are found on the stored scores when Sleeper is late, with one read", async () => {
      world.week = 16;
      fourTeams();
      scores(120, 80);
      const all = await price();
      expect(listed(all)).toEqual([2]);
      expect(world.resultReads).toBe(1);

      // The reader's own game has its winner; only the other one is late.
      world.resultReads = 0;
      world.bracket = [game(1, 1, 1, 4, 1), game(1, 2, 2, 3), game(2, 9, 1, null)];
      const other = await price();
      expect(listed(other)).toEqual([2]);
      expect(other.market.rivalsOut).toBe(2);
      expect(world.resultReads).toBe(1);
    });

    it.each([
      ["a tie", 100],
      ["a missing score", null],
    ])("are kept on %s", async (_name, three) => {
      world.week = 16;
      world.bracket = [game(1, 1, 1, 4, 1), game(1, 2, 2, 3), game(2, 9, 1, null)];
      world.playoffTeams = 4;
      scores(100, three);
      const report = await price();
      expect(listed(report)).toEqual([2, 3]);
      expect(report.market.rivalsOut).toBe(1);
      expect(report.explanation).toContain(OUT_ONE);
      // Teams 2 and 3 cannot be placed, so nothing says they are still in it.
      expect(report.market.rivalsUnsure).toBe(true);
      const said = JSON.stringify([report.explanation, report.reasons, report.signals, report.notices]);
      expect(said).toContain("teams that may still be in the playoffs would start him");
      expect(said).not.toContain("still in the playoffs");
      expect(said).not.toContain("not priced for the playoffs");
    });

    it("are left out without a claim that the bid ignores the playoffs, when the reader's own result is missing", async () => {
      world.week = 16;
      world.playoffTeams = 4;
      world.bracket = [game(1, 1, 1, 4), game(1, 2, 2, 3, 2), game(2, 9, null, 2)];
      const report = await price();
      expect([report.market.rivalsOut, report.market.rivalsUnsure]).toEqual([1, true]);
      expect(report.playoffNote).toBe(
        "We do not have the results of the last playoff round yet. This bid counts your lineup for week 16 only.",
      );
      expect(report.explanation).toContain(OUT_ONE);
      expect(JSON.stringify(report)).not.toContain("not priced for the playoffs");
    });

    it("are not guessed at when the score read fails", async () => {
      world.week = 16;
      world.playoffTeams = 4;
      world.bracket = [game(1, 1, 1, 4, 1), game(1, 2, 2, 3), game(2, 9, 1, null)];
      world.resultsError = true;
      await expect(outcome()).rejects.toThrow("results load failed");
    });

    it("do not include a team on a bye, and do include one that missed the field", async () => {
      world.week = 15;
      world.playoffTeams = 3;
      world.bracket = [game(1, 1, 2, 3), game(2, 9, 1, null)];
      const result = await outcome("claim", { sleeperRosterId: 2 });
      if (!result.ok) throw new Error(result.error);
      expect(listed(result.report)).toEqual([1, 3]);
      expect([result.report.market.rivalsOut, result.report.market.rivalsUnsure]).toEqual([1, false]);
      expect(result.report.explanation).toContain(OUT_ONE);
    });

    it("still count in who has the money to outbid you", async () => {
      world.week = 16;
      fourTeams(1);
      world.budgets = new Map([[1, 60], [2, 20], [3, 90], [4, 10]]);
      const report = await price();
      expect(listed(report)).toEqual([2]);
      expect(report.market.richestRivalBudget).toBe(90);
      expect(report.reasons).toContain("The richest rival holds 90; you hold 60.");
    });

    it("are named in the chance to win, not the price, beside the minimum bid of a reader who is out too", async () => {
      world.week = 16;
      fourTeams(4);
      const report = await price();
      expect(report.headline).toBe("Bid the minimum");
      expect(report.market.rivalsOut).toBe(1);
      expect(report.explanation).toContain(
        "1 other team is out of the playoffs. It can still bid, but the chance to win does not count it.",
      );
      expect(report.explanation).not.toContain("this price");
    });

    it("get no notice when there is no bid", async () => {
      world.week = 16;
      world.minBid = 5;
      fourTeams(1);
      const result = await outcome("claim", { budgetOverride: 2 });
      if (!result.ok) throw new Error(result.error);
      expect(result.report.cannotBidNote).not.toBeNull();
      expect([result.report.explanation, ...result.report.notices].join(" ")).not.toContain("out of the playoffs");
    });
  });

  it("leaves regular season bids as they were, to the cent", async () => {
    const out: unknown[] = [];
    for (const week of [10, 14]) {
      world.week = week;
      // A bracket already stored must not reach a regular season bid.
      fourTeams();
      world.playoffTeams = 2;
      for (const candidate of ["claim", "WR2"]) {
        const r = await price(candidate);
        expect(r.playoffNote).toBeNull();
        out.push([week, r.ladder.bid.dollars, r.ladder.bidsByGoal.sure.dollars, r.ladder.walkAway.dollars, r.headline]);
      }
    }
    expect(out).toEqual([
      [10, 21, 32, 87, "Empty the clip"],
      [10, 0, 0, 0, "Not an upgrade"],
      [14, 33, 54, 60, "Priority add"],
      [14, 0, 0, 0, "Not an upgrade"],
    ]);
  });
});
