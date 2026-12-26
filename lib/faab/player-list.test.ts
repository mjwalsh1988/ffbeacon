import { describe, expect, it, vi } from "vitest";

let selected = "";
const row = (id: string, injury: string | null) => ({
  overall_rank: 1,
  position_rank: 1,
  players: {
    id,
    slug: id,
    first_name: "Some",
    last_name: id,
    position: "RB",
    team: null,
    external_ids: { sleeper: id },
    injury_status: injury,
  },
});

const cache = new Map<string, unknown>();
vi.mock("next/cache", () => ({
  // Stores only what resolved, like the real one.
  unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => async () => {
    const key = keys.join("|");
    if (!cache.has(key)) cache.set(key, await fn());
    return cache.get(key);
  },
}));
let universeError: { message: string } | null = null;
let rankingsError: { message: string } | null = null;
let valuesDown = false;
vi.mock("@/lib/supabase/fetch-all", () => ({
  fetchAllRowsInChunks: async () => {
    if (valuesDown) throw new Error("values down");
    return [{ player_id: "a", current_value: 7 }];
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => {
    const chain = {
      select: (columns: string) => ((selected = columns), chain),
      eq: () => chain,
      order: () => chain,
      range: async () =>
        universeError ? { data: null, error: universeError } : { data: [row("a", "IR")], error: null },
      limit: async () =>
        rankingsError
          ? { data: null, error: rankingsError }
          : { data: [row("a", "IR"), row("b", null)], error: null },
    };
    return { from: () => chain };
  },
}));

import { loadFaabPlayerListCached, loadRankedUniverseCached } from "./player-list";

describe("manual calculator player list", () => {
  it("carries each player's injury status", async () => {
    const players = await loadFaabPlayerListCached({
      formatConfigId: "f",
      rankingsSource: "ffbeacon",
      valueSource: null,
    });
    expect(selected).toContain("injury_status:metadata->sleeper->>injury_status");
    expect(players.map((p) => p.injury_status)).toEqual(["IR", null]);
  });
});

describe("a failed read behind the player list", () => {
  const args = { formatConfigId: "f", rankingsSource: "ffbeacon", valueSource: "ffbeacon" };

  it("throws on failed rankings and caches nothing", async () => {
    cache.clear();
    rankingsError = { message: "down" };
    await expect(loadFaabPlayerListCached(args)).rejects.toThrow("down");
    expect(cache.size).toBe(0);
    rankingsError = null;
  });

  it("serves the list without values, and does not store it", async () => {
    cache.clear();
    valuesDown = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await loadFaabPlayerListCached(args)).map((p) => p.value)).toEqual([null, null]);
    expect(cache.size).toBe(0);
    valuesDown = false;
    expect((await loadFaabPlayerListCached(args)).map((p) => p.value)).toEqual([7, null]);
    expect(cache.size).toBe(1);
  });
});

describe("the ranked universe", () => {
  it("throws on a failed read and caches nothing", async () => {
    const args = { formatConfigId: "f", source: "ffbeacon" };
    cache.clear();
    universeError = { message: "down" };
    await expect(loadRankedUniverseCached(args)).rejects.toThrow("down");
    expect(cache.size).toBe(0);
    universeError = null;
    expect((await loadRankedUniverseCached(args)).map((p) => p.playerId)).toEqual(["a"]);
  });
});
