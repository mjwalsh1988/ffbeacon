import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadLeague: vi.fn(),
  loadRosters: vi.fn(),
  loadSetLineupStates: vi.fn(),
  loadLeagueFreeAgents: vi.fn(),
  claim: vi.fn(),
  loadPlayerValues: vi.fn(),
  loadPlayers: vi.fn(),
  loadProjections: vi.fn(),
  environment: vi.fn(),
  shown: vi.fn(),
  accuracy: vi.fn(),
  liveLineups: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: mocks.loadLeague,
  loadRosters: mocks.loadRosters,
  loadAccuracy: mocks.accuracy,
  loadDefenseSplits: async () => new Map(),
  loadPlayers: mocks.loadPlayers,
  loadProjections: mocks.loadProjections,
  projectablePlayerIds: () => [],
  NAMING_POSITIONS: [],
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async () => ({ ...(await import("@/lib/power-pulse/default-settings")).DEFAULT_POWER_PULSE_SETTINGS }),
}));
vi.mock("@/lib/power-pulse/default-settings", async (original) => ({
  ...(await original<typeof import("@/lib/power-pulse/default-settings")>()),
  idpEnabledFrom: () => false,
}));
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/projections/shown-availability", () => ({
  loadShownAvailability: mocks.shown,
}));
vi.mock("@/lib/projections/read", () => ({
  loadAdjustedProjections: async () => ({ byPlayer: new Map() }),
}));
vi.mock("@/lib/sleeper", () => ({ getNflHomeAwayMap: async () => null }));
vi.mock("@/lib/nfl-game-environment", () => ({
  loadGameEnvironment: mocks.environment,
  environmentTier: () => null,
}));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadPositionalWarView: async () => null,
}));
vi.mock("@/lib/faab/free-agents", () => ({ loadLeagueFreeAgents: mocks.loadLeagueFreeAgents }));
vi.mock("@/lib/faab/league-load", () => ({ loadPlayerValues: mocks.loadPlayerValues }));
vi.mock("./rate-limit", () => ({ claimLineupWaiverSlot: mocks.claim }));
vi.mock("@/lib/league-schedule/live-lineups", () => ({ loadLiveLineups: mocks.liveLineups }));
vi.mock("@/lib/league-schedule/data", () => ({
  loadSetLineupStates: mocks.loadSetLineupStates,
}));

import { loadLineupView } from "./data";

beforeEach(() => {
  mocks.loadPlayers.mockResolvedValue(new Map());
  mocks.loadProjections.mockResolvedValue([]);
  mocks.environment.mockResolvedValue({ average: null, byTeam: new Map() });
  mocks.shown.mockResolvedValue(new Map());
  mocks.accuracy.mockResolvedValue(new Map());
  mocks.liveLineups.mockImplementation(async () => rows);
});

const rows = [1, 2, 3].map((id) => ({
  sleeper_roster_id: id,
  matchup_id: null,
  points: 0,
  is_final: false,
  starter_ids: ["100"],
  starter_points: [0],
  player_points: {},
  metadata: {},
}));

function client() {
  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    const result = () => ({
      data:
        table === "league_matchups"
          ? rows.filter(
              (r) =>
                filters.sleeper_roster_id === undefined ||
                r.sleeper_roster_id === filters.sleeper_roster_id,
            )
          : [],
      error: null,
    });
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        filters[column] = value;
        return query;
      },
      maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => resolve(result()),
    };
    return query;
  };
  return { from } as never;
}

function roster(id: number, eliminatedWeek: number | null) {
  return {
    id: `r${id}`,
    sleeperRosterId: id,
    teamName: `Team ${id}`,
    ownerHandle: null,
    ownerAvatarId: null,
    wins: 0,
    losses: 0,
    ties: 0,
    pointsFor: 0,
    playerSleeperIds: [],
    starterSleeperIds: ["100"],
    reserveSleeperIds: [],
    taxiSleeperIds: [],
    eliminatedWeek,
  };
}

function load(sleeperRosterId: number, week: number, isKeeperLeague = false) {
  return loadLineupView(client(), client(), {
    leagueRowId: "l",
    season: 2026,
    week,
    currentWeek: week,
    sleeperRosterId,
    playoffWeekStart: 15,
    playoffTeams: 6,
    formatConfigId: "f",
    sourceSlug: "s",
    isKeeperLeague,
    statusVariant: "redraft",
  });
}

describe("loadLineupView in a chopped league", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadLeague.mockResolvedValue({
      chopped: true,
      scoringSettings: {},
      rosterPositions: ["QB"],
    });
    mocks.loadRosters.mockResolvedValue([roster(1, 4), roster(2, null), roster(3, null)]);
    mocks.loadSetLineupStates.mockResolvedValue(new Map());
    mocks.loadLeagueFreeAgents.mockResolvedValue(null);
  });

  it("gives an eliminated team no side state and searches no free agents", async () => {
    const result = await load(1, 5);
    expect(result.ok && result.view.eliminatedWeek).toBe(4);
    expect(mocks.loadSetLineupStates).not.toHaveBeenCalled();
    expect(mocks.loadLeagueFreeAgents).not.toHaveBeenCalled();
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it("leaves eliminated teams out of the other sides for a team still in", async () => {
    const result = await load(2, 5);
    expect(result.ok && result.view.eliminatedWeek).toBeNull();
    const sides = mocks.loadSetLineupStates.mock.calls[0][5] as typeof rows;
    expect(sides.map((r) => r.sleeper_roster_id)).toEqual([2, 3]);
  });

  it("fails only the waiver panel when the free agent read fails", async () => {
    mocks.loadLeagueFreeAgents.mockRejectedValue(new Error("read failed"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await load(2, 5);
    log.mockRestore();
    expect(result.ok && result.view.waiversState).toBe("unavailable");
    expect(result.ok && result.view.waivers).toEqual([]);
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it("names no cut when the player values cannot be read", async () => {
    mocks.loadPlayerValues.mockRejectedValue(new Error("read failed"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await load(2, 5, true);
    log.mockRestore();
    expect(result.ok && result.view.dropOptions).toEqual([]);
    expect(result.ok && result.dropNote).toBe(
      "We could not read player values, so no cuts are suggested. Reload the page to try again.",
    );
  });

  it("counts the chop week itself as played", async () => {
    await load(1, 4);
    const sides = mocks.loadSetLineupStates.mock.calls[0][5] as typeof rows;
    expect(sides.map((r) => r.sleeper_roster_id)).toEqual([1, 2, 3]);
  });
});

describe("loadLineupView before a player's game", () => {
  it("passes the clock, so a stored zero before kickoff is not a score", async () => {
    vi.clearAllMocks();
    mocks.loadPlayers.mockResolvedValue(
      new Map(
        [
          ["qb1", "BUF"],
          ["wr1", "KC"],
        ].map(([id, team]) => [
          id,
          { playerId: `p-${id}`, sleeperId: id, name: id, position: id === "qb1" ? "QB" : "WR", team, injuryStatus: null, depthOrder: null },
        ]),
      ),
    );
    mocks.environment.mockResolvedValue({
      average: null,
      byTeam: new Map([["KC", { kickoffAt: new Date(Date.now() + 3_600_000).toISOString() }]]),
    });
    mocks.loadLeague.mockResolvedValue({
      chopped: false,
      scoringSettings: { rec: 1 },
      rosterPositions: ["QB", "WR"],
    });
    mocks.loadRosters.mockResolvedValue([
      { ...roster(1, null), playerSleeperIds: ["qb1", "wr1"], starterSleeperIds: ["qb1", "wr1"] },
    ]);
    mocks.loadSetLineupStates.mockResolvedValue(new Map());
    mocks.loadLeagueFreeAgents.mockResolvedValue(null);
    rows.splice(0, rows.length, {
      sleeper_roster_id: 1,
      matchup_id: null,
      points: 18,
      is_final: false,
      starter_ids: ["qb1", "wr1"],
      starter_points: [18, 0],
      player_points: { qb1: 18, wr1: 0 },
      metadata: { players_points: { qb1: 18, wr1: 0 } },
    } as never);

    const result = await load(1, 5);
    const starters = result.ok ? result.view.groups.flatMap((g) => g.entries.map((e) => e.player)) : [];
    expect(starters.find((p) => p?.sleeperId === "wr1")).toMatchObject({
      actual: null,
      notPlayedYet: true,
    });
    expect(starters.find((p) => p?.sleeperId === "qb1")?.actual).toBe(18);
  });
});

describe("loadLineupView waiver advice in a live week", () => {
  const player = (id: string, position: string, team: string) => [
    id,
    { playerId: `p-${id}`, sleeperId: id, name: id, position, team, injuryStatus: null, depthOrder: null },
  ] as const;
  const projected = (id: string, points: number) => ({
    playerId: `p-${id}`,
    week: 5,
    opponent: "SF",
    statLine: null,
    ppr: points,
    halfPpr: points,
    std: points,
  });

  it("names the open spot, not the spot a locked starter holds", async () => {
    vi.clearAllMocks();
    const all = new Map([player("qb1", "QB", "BUF"), player("wr1", "WR", "KC"), player("fa", "WR", "KC")]);
    mocks.loadPlayers.mockImplementation(async (_: unknown, ids: string[]) =>
      new Map([...all].filter(([id]) => ids.includes(id))),
    );
    const projections = [projected("qb1", 20), projected("wr1", 5), projected("fa", 15)];
    mocks.loadProjections.mockImplementation(async () => projections);
    // BUF has kicked off, KC has not.
    mocks.environment.mockResolvedValue({
      average: null,
      byTeam: new Map([
        ["BUF", { kickoffAt: new Date(Date.now() - 3_600_000).toISOString() }],
        ["KC", { kickoffAt: new Date(Date.now() + 3_600_000).toISOString() }],
      ]),
    });
    mocks.loadLeague.mockResolvedValue({
      chopped: false,
      scoringSettings: { rec: 1 },
      rosterPositions: ["QB", "WR", "BN"],
    });
    mocks.loadRosters.mockResolvedValue([
      { ...roster(1, null), playerSleeperIds: ["qb1", "wr1"], starterSleeperIds: ["qb1", "wr1"] },
    ]);
    mocks.loadSetLineupStates.mockResolvedValue(new Map());
    mocks.loadLeagueFreeAgents.mockResolvedValue({
      players: [{ player_id: "p-fa", sleeper_id: "fa", overall_rank: 5 }],
    });
    mocks.claim.mockResolvedValue(true);
    // The mocked roster read hands back no projectable ids, so the answer is fixed.
    mocks.shown.mockResolvedValue(
      new Map([
        ["p-qb1", { rate: 0.67, weeksRuledOut: 2 }],
        ["p-fa", { rate: 0.5, weeksRuledOut: 2 }],
      ]),
    );
    const live = {
      sleeper_roster_id: 1,
      matchup_id: null,
      points: 18,
      is_final: false,
      starter_ids: ["qb1", "wr1"],
      starter_points: [18, 0],
      player_points: { qb1: 18 },
      metadata: {},
    };
    rows.splice(0, rows.length, live as never);

    const result = await load(1, 5);
    expect(result.ok && result.view.waivers.map((w) => w.slotLabel)).toEqual(["WR"]);
    // Both reads of the share use the accuracy reads' source and scoring keys.
    expect(mocks.shown.mock.calls).toHaveLength(2);
    expect(mocks.shown.mock.calls.map((c) => [c[2], c[3]])).toEqual(
      mocks.accuracy.mock.calls.map((c) => [c[2], "sleeper"]),
    );
    // The roster and the free agents both carry the shown share of weeks played.
    expect(result.ok && result.view.waivers[0]?.player.availability).toBe(0.5);
    expect(result.ok && result.view.groups[0]?.entries[0]?.player?.availability).toBe(0.67);
  });
});

describe("loadLineupView between a kickoff and the first points", () => {
  const byId = new Map(
    [
      ["wrBench", "BUF", 30],
      ["wrStart", "KC", 5],
      ["wrOpen", "KC", 9],
      ["fa", "BUF", 40],
    ].map(([id, team, points]) => [id as string, { id: id as string, team: team as string, points: points as number }]),
  );
  const setUp = (rosterIds: string[], bufKickoff: string) => {
    vi.clearAllMocks();
    mocks.liveLineups.mockImplementation(async () => rows);
    mocks.loadPlayers.mockImplementation(async (_: unknown, ids: string[]) =>
      new Map(
        [...byId.values()]
          .filter((p) => ids.includes(p.id))
          .map((p) => [
            p.id,
            { playerId: `p-${p.id}`, sleeperId: p.id, name: p.id, position: "WR", team: p.team, injuryStatus: null, depthOrder: null },
          ]),
      ),
    );
    mocks.loadProjections.mockResolvedValue(
      [...byId.values()].map((p) => ({
        playerId: `p-${p.id}`, week: 5, opponent: "SF", statLine: null, ppr: p.points, halfPpr: p.points, std: p.points,
      })),
    );
    mocks.environment.mockResolvedValue({
      average: null,
      byTeam: new Map([
        ["BUF", { kickoffAt: bufKickoff }],
        ["KC", { kickoffAt: new Date(Date.now() + 3_600_000).toISOString() }],
      ]),
    });
    mocks.loadLeague.mockResolvedValue({
      sleeperLeagueId: "1",
      chopped: false,
      scoringSettings: { rec: 1 },
      rosterPositions: ["WR", "BN", "BN"],
    });
    mocks.loadRosters.mockResolvedValue([
      { ...roster(1, null), playerSleeperIds: rosterIds, starterSleeperIds: ["wrStart"] },
    ]);
    mocks.loadSetLineupStates.mockResolvedValue(new Map());
    mocks.loadLeagueFreeAgents.mockResolvedValue({
      players: [{ player_id: "p-fa", sleeper_id: "fa", overall_rank: 5 }],
    });
    mocks.claim.mockResolvedValue(true);
    rows.splice(0, rows.length, {
      sleeper_roster_id: 1,
      matchup_id: null,
      points: 0,
      is_final: false,
      starter_ids: ["wrStart"],
      starter_points: [0],
      player_points: {},
      metadata: {},
    } as never);
  };
  const justNow = () => new Date(Date.now() - 60_000).toISOString();
  const movesIn = (r: Awaited<ReturnType<typeof load>>) =>
    r.ok ? r.view.optimization.moves.map((move) => move.inPlayer.sleeperId) : null;

  it("does not start a benched player whose game has begun", async () => {
    setUp(["wrBench", "wrStart", "wrOpen"], justNow());
    const result = await load(1, 5);
    expect(result.ok && result.view.weekStatus.phase).toBe("live");
    expect(movesIn(result)).toEqual(["wrOpen"]);
  });

  it("does not suggest adding one either, when nobody on the roster has played", async () => {
    setUp(["wrStart", "wrOpen"], justNow());
    const result = await load(1, 5);
    expect(result.ok && result.view.weekStatus.phase).toBe("upcoming");
    expect(result.ok && result.view.waivers).toEqual([]);
  });

  it("holds the starters Sleeper has now, not the ones stored before kickoff", async () => {
    setUp(["wrBench", "wrStart", "wrOpen"], justNow());
    mocks.liveLineups.mockResolvedValue([
      {
        sleeper_roster_id: 1,
        matchup_id: null,
        points: 0,
        is_final: false,
        starter_ids: ["wrBench"],
        starter_points: [0],
        player_ids: [],
        player_points: {},
        metadata: {},
      },
    ]);
    const result = await load(1, 5);
    expect(movesIn(result)).toEqual([]);
    expect(result.ok && result.view.optimization.lockedSlotCount).toBe(1);
  });

  it("treats a game with a day and no time yet as still to come", async () => {
    // Midnight Eastern on a past day.
    setUp(["wrBench", "wrStart", "wrOpen"], "2026-01-10T05:00:00Z");
    expect(movesIn(await load(1, 5))).toEqual(["wrBench"]);
    expect(mocks.liveLineups).not.toHaveBeenCalled();
  });

  it("suggests nothing when it cannot tell who has started", async () => {
    setUp(["wrBench", "wrStart", "wrOpen"], justNow());
    mocks.liveLineups.mockResolvedValue(null);
    const unread = await load(1, 5);
    expect(movesIn(unread)).toEqual([]);
    expect(unread.ok && unread.view).toMatchObject({ lineupUnread: true, waivers: [], waiversState: "unavailable" });

    setUp(["wrBench", "wrStart", "wrOpen"], justNow());
    mocks.environment.mockResolvedValue({ average: null, byTeam: new Map(), failed: true });
    const noKickoffs = await load(1, 5);
    expect(movesIn(noKickoffs)).toEqual([]);
    expect(noKickoffs.ok && noKickoffs.view.lineupUnread).toBe(true);
  });
});
