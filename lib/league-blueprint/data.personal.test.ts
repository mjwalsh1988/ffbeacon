import { beforeEach, describe, expect, it, vi } from "vitest";

/** What a member's own choices reach when their plan is built, and what the page is told about it. */

const h = vi.hoisted(() => ({
  seasonDone: false,
  searches: [] as Record<string, unknown>[],
  board: [] as Record<string, unknown>[],
  inputs: [] as Record<string, unknown>[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/league-pulse", () => ({ pulseLeagueDerived: vi.fn() }));
vi.mock("@/lib/league-format-resolution", () => ({ resolveLeagueContext: vi.fn() }));
vi.mock("@/lib/league-format-tags", () => ({ buildLeagueFormatTags: () => [] }));
vi.mock("@/lib/league-view-data", () => ({
  loadLeagueTeamCards: async () => [{ sleeperRosterId: 1, players: [{ id: "a" }] }],
  loadTrends: async () => ({}),
}));
vi.mock("@/lib/league-power-pulse-data", () => ({
  loadPowerPulseView: async () => ({
    teams: [{ sleeperRosterId: 1, status: { key: "competitor" }, positionRanks: {}, scoreDepthRank: 1, rankDivergence: null, pulseRank: 1 }],
  }),
}));
vi.mock("@/lib/league-manager-ledger-data", () => ({ loadManagerLedgerView: async () => null }));
vi.mock("@/lib/trade-finder-data", () => ({
  loadTradeFinderLeague: async () => ({
    isDynasty: true,
    seasonDone: h.seasonDone,
    seasonGate: null,
    teams: [],
    startingSlots: [],
    allowPicks: true,
    poolMax: 1,
    sleeperLeague: {},
    pickSourceDisplay: null,
  }),
}));
vi.mock("@/lib/trade-finder/engine", () => ({
  findTrades: (input: Record<string, unknown>) => {
    h.searches.push(input);
    return { suggestions: [], consideredTeams: 0, lineupUnavailable: false, notice: null };
  },
}));
vi.mock("@/lib/trade-finder-grade", () => ({ gradeSuggestions: async () => [] }));
vi.mock("@/lib/signal-check/settings", () => ({ loadSignalCheckSettings: async () => null }));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));
vi.mock("@/lib/power-pulse/default-settings", () => ({ idpEnabledFrom: () => false }));
vi.mock("@/lib/league-schedule/slots", () => ({ alignedStartingSlots: () => [] }));
vi.mock("@/lib/league-lineups/data", () => ({ starterIdsFromRosterMetadata: () => [] }));
vi.mock("@/lib/league-leaderboards/load", () => ({ loadLeaderboardsCached: async () => null }));
vi.mock("@/lib/market-signals/read", () => ({ loadSignalsFor: async () => new Map() }));
vi.mock("@/lib/market-signals/settings", () => ({ loadMarketSignalSettings: async () => ({}) }));
vi.mock("@/lib/market-signals/default-settings", () => ({ sourceRules: () => ({ windowDays: 30 }) }));
vi.mock("./age-history", () => ({ writeAgeHistory: vi.fn() }));
vi.mock("./cache", () => ({}));
vi.mock("./rate-limit", () => ({ claimBlueprintBuildSlot: vi.fn() }));
vi.mock("./settings", () => ({
  loadLeagueBlueprintSettings: async () => ({ strategy: { maxRuns: 1, pivotGapPct: 0.12 } }),
}));
vi.mock("./build", () => ({
  EMPTY_ROSTER_TEXT: "",
  EmptyRosterError: class extends Error {},
  buildBlueprintView: (inputs: Record<string, unknown>) => {
    h.inputs.push(inputs);
    return { calls: {} };
  },
}));
vi.mock("./strategy", async (original) => {
  const real = await original<typeof import("./strategy")>();
  return {
    ...real,
    buildStrategy: (deps: Parameters<typeof real.buildStrategy>[0]) => {
      h.board.push(deps as never);
      return real.buildStrategy(deps);
    },
  };
});

import { adviceFor, EMPTY_CHOICES, type GamePlanChoices } from "./choices";
import { buildPersonalView } from "./data";

const query = {
  select: () => query,
  eq: () => query,
  order: () => query,
  limit: async () => ({ data: [], error: null }),
  maybeSingle: async () => ({ data: null, error: null }),
};
const build = (choices: GamePlanChoices, passedKeys: string[] = []) =>
  buildPersonalView(
    {
      admin: { from: () => query } as never,
      league: { id: "L", sleeper_league_id: "123", metadata: { settings: { type: 2 } }, roster_positions: [] } as never,
      rosterId: 1,
      context: { derived: { league_type: "dynasty" }, sourceSlug: "ffbeacon" } as never,
      season: "2026",
      now: new Date("2026-12-01T00:00:00Z"),
    },
    { advice: adviceFor(choices, true), passedKeys },
  );

beforeEach(() => Object.assign(h, { seasonDone: false, searches: [], board: [], inputs: [] }));

describe("a member's own build", () => {
  it("searches with their choices, their positions first, and their passes left out", async () => {
    await build({ ...EMPTY_CHOICES, neverTradePlayerIds: ["a"], direction: "rebuild", wantPositions: ["TE"] }, ["deal"]);
    expect(h.searches[0]).toMatchObject({ wantPositions: ["TE"] });
    expect(h.searches.some((s) => !("wantPositions" in s))).toBe(true);
    for (const search of h.searches) {
      expect(search).toMatchObject({ strategy: "value", excludeKeys: ["deal"], limits: { neverGiveIds: new Set(["a"]), myDirection: "rebuild" } });
    }
    expect(h.board[0]).toMatchObject({ limited: true });
    expect(h.inputs[0]).toMatchObject({ member: { wantPositions: ["TE"] } });
  });

  it("says when the deals do not follow the direction, which is only once their games are done", async () => {
    const compete = { ...EMPTY_CHOICES, direction: "compete" as const };
    expect(await build(compete)).not.toHaveProperty("directionNotInDeals");
    expect(h.searches[0]).toMatchObject({ strategy: "contender" });
    h.seasonDone = true;
    h.searches = [];
    expect(await build(compete)).toMatchObject({ directionNotInDeals: true });
    expect(h.searches[0]).toMatchObject({ strategy: "value" });
    expect(await build({ ...EMPTY_CHOICES, neverTradePlayerIds: ["a"] })).not.toHaveProperty("directionNotInDeals");
  });
});
