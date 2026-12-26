/**
 * A failed read must never be cached as an empty board or an empty market.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  cache: new Map<string, unknown>(),
  failSeason: false,
  failAdpDate: false,
  failAdpRows: false,
}));

// Like the real one, this stores only what resolved.
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => async () => {
    const key = keys.join("|");
    if (!state.cache.has(key)) state.cache.set(key, await fn());
    return state.cache.get(key);
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => ({
    from(table: string) {
      let columns = "";
      const answer = () => {
        const down = { data: null, error: { message: "down" } };
        if (table === "player_market_snapshots") {
          if (columns === "snapshot_date") {
            return state.failAdpDate
              ? down
              : { data: { snapshot_date: "2026-12-26" }, error: null };
          }
          return state.failAdpRows
            ? down
            : { data: [{ sleeper_player_id: "11", adp_value: "4.5" }], error: null };
        }
        if (table === "rankings" && columns === "season") {
          return state.failSeason ? down : { data: { season: 2026 }, error: null };
        }
        if (table === "rankings") {
          return {
            data: [
              {
                overall_rank: 1,
                position_rank: 1,
                tier: 1,
                players: {
                  id: "p1",
                  first_name: "Test",
                  last_name: "Back",
                  full_name: "Test Back",
                  position: "RB",
                  team: "PIT",
                  external_ids: { sleeper: "11" },
                },
              },
            ],
            error: null,
          };
        }
        return { data: [], error: null };
      };
      const query: Record<string, unknown> = {
        select: (arg: string) => {
          columns = arg;
          return query;
        },
        maybeSingle: async () => answer(),
        then: (done: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
          Promise.resolve(answer()).then(done, fail),
      };
      for (const key of ["eq", "is", "not", "order", "limit", "range"]) query[key] = () => query;
      return query;
    },
  }),
}));

import { loadDraftTrackerBoard } from "./board";

const args = {
  formatConfigId: "f1",
  formatSlug: "redraft-ppr",
  formatLabel: "Redraft PPR",
  sourceSlug: "ffbeacon",
  sourceLabel: "FF Beacon",
};

beforeEach(() => {
  state.cache.clear();
  state.failSeason = false;
  state.failAdpDate = false;
  state.failAdpRows = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadDraftTrackerBoard failed reads", () => {
  it("throws when the latest season cannot be read, and caches nothing", async () => {
    state.failSeason = true;
    await expect(loadDraftTrackerBoard(args)).rejects.toThrow("ranking season");

    state.failSeason = false;
    expect((await loadDraftTrackerBoard(args)).status).toBe("ok");
  });

  it.each(["failAdpDate", "failAdpRows"] as const)(
    "keeps the board and drops only ADP when %s, then recovers on the next call",
    async (flag) => {
      state[flag] = true;
      const failed = await loadDraftTrackerBoard(args);
      expect(failed.status).toBe("ok");
      expect(failed.adpFailed).toBe(true);
      expect(failed.players[0].adp).toBeNull();

      state[flag] = false;
      const next = await loadDraftTrackerBoard(args);
      expect(next.adpFailed).toBeUndefined();
      expect(next.players[0].adp).toBe(4.5);
    },
  );
});
