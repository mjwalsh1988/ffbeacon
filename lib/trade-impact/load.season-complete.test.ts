import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: async () => ({ season: 2026, playoffWeekStart: 15, scoringSettings: {}, rosterPositions: [] }),
  loadRosters: async () =>
    [1, 2].map((id) => ({
      sleeperRosterId: id,
      playerSleeperIds: [],
      starterSleeperIds: [],
      reserveSleeperIds: [],
      taxiSleeperIds: [],
    })),
  loadPlayers: async () => new Map(),
  loadProjections: async () => [],
  loadAccuracy: async () => new Map(),
  loadDefenseSplits: async () => new Map(),
  // A week never stamped final, which a finished season can still hold.
  loadSchedule: async () => ({ weeks: [{ week: 14, isFinal: false }] }),
}));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));
vi.mock("@/lib/power-pulse/default-settings", () => ({ idpEnabledFrom: () => false }));
vi.mock("@/lib/power-pulse/idp-reads", () => ({
  idpReadsFor: () => ({ candidatePositions: [] }),
  scoringKeysArg: () => [],
}));
vi.mock("@/lib/league-scoring", () => ({ closestScoringBase: () => "ppr" }));
vi.mock("@/lib/league-matchups", () => ({ resolveCurrentWeek: () => 14 }));
vi.mock("@/lib/sleeper", () => ({ getNflState: async () => null }));
vi.mock("@/lib/league-power-pulse", () => ({
  powerPulseRowAgedOut: () => false,
  resolvePowerPulseCacheVersion: async () => "v",
}));
vi.mock("@/lib/projections/defense-seasons", () => ({ defenseSeasonsFor: () => [] }));
vi.mock("@/lib/projections/source", () => ({ resolveProjectionSourceForWindow: async () => "sleeper" }));
vi.mock("@/lib/trade-finder-data", () => ({ loadTradeFinderLeague: vi.fn() }));

const { loadTradeImpactWorld } = await import("./load");

const builder = {
  select: () => builder,
  eq: () => builder,
  maybeSingle: async () => ({ data: null, error: null }),
  then: (done: (v: { data: never[]; error: null }) => unknown) =>
    Promise.resolve({ data: [], error: null }).then(done),
};
const client = { from: () => builder } as unknown as Parameters<typeof loadTradeImpactWorld>[0];

async function remainingWeeks(seasonComplete: boolean) {
  const result = await loadTradeImpactWorld(client, client as Parameters<typeof loadTradeImpactWorld>[1], {
    sleeperLeagueId: "1",
    sourceSlug: null,
    identity: {} as Parameters<typeof loadTradeImpactWorld>[2]["identity"],
    involvedRosterIds: [1, 2],
    finder: { leagueRowId: "l", seasonComplete } as Parameters<typeof loadTradeImpactWorld>[2]["finder"],
  });
  if (!result.ok) throw new Error(result.error);
  return result.world.remainingWeeks;
}

describe("loadTradeImpactWorld remaining weeks", () => {
  it("has none once the season is over", async () => {
    expect(await remainingWeeks(true)).toEqual([]);
  });

  it("keeps the unplayed weeks while it is not", async () => {
    expect(await remainingWeeks(false)).toEqual([14]);
  });
});
