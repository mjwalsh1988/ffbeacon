import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { error: null as { message: string } | null };

vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => ({
    from: () => {
      const chain = {
        select: () => chain,
        order: () => chain,
        limit: () => chain,
        range: async () => ({ data: [], error: state.error }),
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return chain;
    },
  }),
}));

import { loadPriorCellsCached, loadPriorMarketCached } from "./priors-read";

describe("the market read", () => {
  beforeEach(() => {
    state.error = null;
    vi.restoreAllMocks();
  });

  it("tells a failed read from an empty market, and logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await loadPriorMarketCached(30)).toEqual({ cells: [], failed: false });
    expect(log).not.toHaveBeenCalled();

    state.error = { message: "down" };
    expect(await loadPriorMarketCached(30)).toEqual({ cells: [], failed: true });
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("still never throws for the calculator", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.error = { message: "down" };
    await expect(loadPriorCellsCached(30)).resolves.toEqual([]);
  });
});
