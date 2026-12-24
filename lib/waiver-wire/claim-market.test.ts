import { beforeEach, expect, it, vi } from "vitest";

const cache = new Map<string, unknown>();
const rpc = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => async () => {
    const key = keys.join("|");
    if (!cache.has(key)) cache.set(key, await fn());
    return cache.get(key);
  },
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));

import { loadClaimMarketCached } from "./claim-market";

beforeEach(() => cache.clear());

it("answers a failed read with null and nobody claimed with an empty map", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const read = () => loadClaimMarketCached(2026, { from: 15, to: 16 }, "redraft");
  rpc.mockResolvedValueOnce({ data: null, error: { message: "timeout" } });
  expect(await read()).toBeNull();
  expect(cache.size).toBe(0);
  rpc.mockResolvedValueOnce({ data: [], error: null });
  expect(await read()).toEqual(new Map());
  logged.mockRestore();
});
