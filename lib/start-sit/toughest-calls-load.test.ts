/** A failed read is never cached as an empty list (audit 307). */

import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  failing: null as string | null,
  stored: 0,
  tags: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  // Counts what would be stored: a compute that throws stores nothing.
  unstable_cache: (fn: () => Promise<unknown>, _key: unknown, options: { tags: string[] }) => async () => {
    state.tags = options.tags;
    const value = await fn();
    state.stored += 1;
    return value;
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => ({
    from: (table: string) => {
      const result = () =>
        state.failing === table
          ? { data: null, error: { message: "read down" } }
          : {
              data:
                table === "rankings"
                  ? [{ position_rank: 1, players: { id: "p1", slug: "p1", position: "RB" } }]
                  : [],
              error: null,
            };
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        lte: () => query,
        order: () => query,
        limit: () => query,
        in: () => query,
        then: (resolve: (value: unknown) => unknown) => resolve(result()),
      };
      return query;
    },
  }),
}));
vi.mock("@/lib/projections/read", () => ({
  loadAdjustedProjections: async () => ({ source: "sleeper", byPlayer: new Map(), storedTeams: new Map() }),
}));
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async () => ({ beaconProjections: {} }),
}));

import { loadStartSitToughestCallsCached } from "./toughest-calls";

const load = () =>
  loadStartSitToughestCallsCached({
    supabase: {} as never,
    formatConfigId: "f",
    format: { slug: "ppr", display: "PPR", scoring_type: "ppr", te_premium_bonus: null },
    rankingsSource: "s",
    season: 2026,
    week: 5,
  });

describe("loadStartSitToughestCallsCached", () => {
  it("stores a list built from good reads", async () => {
    state.failing = null;
    state.stored = 0;
    await load();
    expect(state.stored).toBe(1);
    // The players sync clears it too: a verdict can state a designation.
    expect(state.tags).toEqual(["player-projections", "player-depth"]);
  });

  it.each(["rankings", "player_weekly_projections", "nfl_game_odds"])(
    "stores nothing and returns null when the %s read fails",
    async (table) => {
      state.failing = table;
      state.stored = 0;
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const result = await load();
      expect(log).toHaveBeenCalled();
      log.mockRestore();
      expect(result).toBeNull();
      expect(state.stored).toBe(0);
    },
  );
});
