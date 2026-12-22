import { beforeEach, describe, expect, it, vi } from "vitest";

const cache = new Map<string, unknown>();

vi.mock("next/cache", () => ({
  // Stores only what resolved, keyed like the real one.
  unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => async () => {
    const key = keys.join("|");
    if (!cache.has(key)) cache.set(key, await fn());
    return cache.get(key);
  },
}));

/** Every read the loader makes directly returns these rows, on any chain. */
function fakeClient() {
  const rates = [
    {
      sleeper_player_id: "nobody",
      leagues_rostered: 1,
      leagues_total: 10,
      dynasty_rostered: 0,
      dynasty_total: 0,
      redraft_rostered: 1,
      redraft_total: 10,
      computed_at: "2026-12-22T00:00:00Z",
    },
  ];
  return {
    from(table: string) {
      const data = table === "player_roster_rates" ? rates : [];
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "gte", "lte", "in", "order", "range"]) {
        chain[method] = () => chain;
      }
      chain.then = (resolve: (v: unknown) => unknown) => resolve({ data, error: null });
      return chain;
    },
  };
}

const clients = vi.hoisted(() => ({ admin: null as unknown, settingsReader: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => fakeClient(),
  createAdminClient: () => (clients.admin = fakeClient()),
}));
vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: async () => ({ season: 2026, currentWeek: 16, gradedSeason: 2026 }),
}));
vi.mock("@/lib/faab/player-list", () => ({ loadRankedUniverseCached: vi.fn() }));
vi.mock("@/lib/faab/priors-read", () => ({ loadPriorCellsCached: async () => [] }));
vi.mock("./claim-market", () => ({
  claimWindowFor: () => ({ from: 13, to: 15 }),
  loadClaimMarketCached: vi.fn(),
}));
vi.mock("@/lib/power-pulse/load", () => ({ loadProjections: vi.fn() }));
vi.mock("@/lib/projections/read", () => ({ loadAdjustedProjections: vi.fn() }));
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async (client: unknown) => {
    clients.settingsReader = client;
    return { saved: true };
  },
}));

import { loadWaiverBoardCached, type LoadBoardParams } from "./load";
import { loadClaimMarketCached } from "./claim-market";
import { loadRankedUniverseCached } from "@/lib/faab/player-list";
import { loadProjections } from "@/lib/power-pulse/load";
import { loadAdjustedProjections } from "@/lib/projections/read";
import { DEFAULT_FAAB_SETTINGS } from "@/lib/faab/default-settings";

/** The first three players are on injured reserve; the third is expected back. */
const universe = Array.from({ length: 200 }, (_, i) => ({
  playerId: `p${i + 1}`,
  slug: `p${i + 1}`,
  name: `Player ${i + 1}`,
  position: "RB",
  team: "NYG",
  sleeperId: String(i + 1),
  injuryStatus: i < 3 ? "IR" : i === 3 ? "Questionable" : null,
  overallRank: i + 1,
  positionRank: i + 1,
}));

const market = {
  auctions: 9,
  leagues: 9,
  avgBidders: 2,
  contestedShare: 0.5,
  p25: 5,
  p50: 10,
  p75: 15,
  p90: 20,
  latestWeek: 15,
};

function params(week: number): LoadBoardParams {
  return {
    week,
    format: {
      id: "f1",
      slug: "redraft-ppr",
      display_name: "Redraft PPR",
      scoring_type: "ppr",
      te_premium_bonus: 0,
      league_type: "redraft",
      is_superflex: false,
    },
    sourceSlug: "ktc",
    sourceName: "KeepTradeCut",
    settings: DEFAULT_FAAB_SETTINGS,
  };
}

beforeEach(() => {
  cache.clear();
  vi.mocked(loadRankedUniverseCached).mockResolvedValue(universe as never);
  vi.mocked(loadClaimMarketCached).mockResolvedValue(
    new Map([
      ["1", market],
      ["3", market],
      ["4", market],
    ]) as never,
  );
  vi.mocked(loadProjections).mockReset();
  vi.mocked(loadProjections).mockImplementation(
    async () =>
      [
        { playerId: "p1", availability: "out", ppr: 0, halfPpr: 0, std: 0 },
        { playerId: "p3", availability: "projected", ppr: 8, halfPpr: 7, std: 6 },
      ] as never,
  );
  vi.mocked(loadAdjustedProjections).mockImplementation(async ({ playerIds, fromWeek }) => ({
    source: "sleeper",
    byPlayer: new Map(
      playerIds.map((id) => [
        id,
        {
          byWeek: new Map([
            [fromWeek, { points: 5, rawPoints: 5, opponent: null, beatRate: null }],
          ]),
        },
      ]),
    ) as never,
  }));
});

describe("the waiver board and injured reserve", () => {
  it("leaves out reserve players with no projection and fills their places", async () => {
    const board = await loadWaiverBoardCached(params(16));
    const ids = new Set(board.rows.map((r) => r.playerId));
    expect(ids.has("p1")).toBe(false);
    expect(ids.has("p2")).toBe(false);
    expect(ids.has("p3")).toBe(true);
    expect(board.rows).toHaveLength(160);
    expect(ids.has("p162")).toBe(true);
    expect(ids.has("p163")).toBe(false);
    expect(board.rows.find((r) => r.playerId === "p3")?.injuryStatus).toBe("IR");
    expect(board.rows.find((r) => r.playerId === "p4")?.injuryStatus).toBe("Questionable");
  });

  it("filters the most-claimed list the same way", async () => {
    const board = await loadWaiverBoardCached(params(16));
    expect(board.hotClaims.map((c) => [c.playerId, c.injuryStatus])).toEqual([
      ["p3", "IR"],
      ["p4", "Questionable"],
    ]);
  });

  it("judges a later week by that week's rows", async () => {
    await loadWaiverBoardCached(params(17));
    const [, , season, fromWeek, toWeek, source] = vi.mocked(loadProjections).mock.calls[0];
    expect([season, fromWeek, toWeek, source]).toEqual([2026, 17, 17, "sleeper"]);
  });

  it("hides nobody for injury and carries no status on a past week", async () => {
    const board = await loadWaiverBoardCached(params(15));
    expect(loadProjections).not.toHaveBeenCalled();
    const ids = new Set(board.rows.map((r) => r.playerId));
    expect([ids.has("p1"), ids.has("p2"), ids.has("p3")]).toEqual([true, true, true]);
    expect(board.rows.every((r) => r.injuryStatus === null)).toBe(true);
    expect(board.hotClaims.map((c) => [c.playerId, c.injuryStatus])).toEqual([
      ["p1", null],
      ["p3", null],
      ["p4", null],
    ]);
  });

  it("reads the settings with the service role and projects with them", async () => {
    await loadWaiverBoardCached(params(16));
    expect(clients.settingsReader).toBe(clients.admin);
    expect(vi.mocked(loadAdjustedProjections).mock.calls[0][0].pulseSettings).toEqual({
      saved: true,
    });
  });

  it("throws and caches nothing when the reserve read fails", async () => {
    vi.mocked(loadProjections).mockRejectedValueOnce(new Error("read failed"));
    await expect(loadWaiverBoardCached(params(16))).rejects.toThrow("read failed");
    expect(cache.size).toBe(0);
    const board = await loadWaiverBoardCached(params(16));
    expect(board.rows).toHaveLength(160);
  });
});
