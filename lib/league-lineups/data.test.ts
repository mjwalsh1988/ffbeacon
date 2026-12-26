import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadLeague: vi.fn(),
  loadRosters: vi.fn(),
  loadSetLineupStates: vi.fn(),
  loadLeagueFreeAgents: vi.fn(),
  claim: vi.fn(),
  loadPlayerValues: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: mocks.loadLeague,
  loadRosters: mocks.loadRosters,
  loadAccuracy: async () => new Map(),
  loadDefenseSplits: async () => new Map(),
  loadPlayers: async () => new Map(),
  loadProjections: async () => [],
  projectablePlayerIds: () => [],
  NAMING_POSITIONS: [],
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async () => ({ beaconProjections: {} }),
}));
vi.mock("@/lib/power-pulse/default-settings", () => ({ idpEnabledFrom: () => false }));
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/projections/read", () => ({
  loadAdjustedProjections: async () => ({ byPlayer: new Map() }),
}));
vi.mock("@/lib/sleeper", () => ({ getNflHomeAwayMap: async () => new Map() }));
vi.mock("@/lib/nfl-game-environment", () => ({
  loadGameEnvironment: async () => ({ average: null, byTeam: new Map() }),
}));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadPositionalWarView: async () => null,
}));
vi.mock("@/lib/faab/free-agents", () => ({ loadLeagueFreeAgents: mocks.loadLeagueFreeAgents }));
vi.mock("@/lib/faab/league-load", () => ({ loadPlayerValues: mocks.loadPlayerValues }));
vi.mock("./rate-limit", () => ({ claimLineupWaiverSlot: mocks.claim }));
vi.mock("@/lib/league-schedule/data", () => ({
  loadSetLineupStates: mocks.loadSetLineupStates,
}));

import { loadLineupView } from "./data";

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
