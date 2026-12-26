import { beforeEach, describe, expect, it, vi } from "vitest";

const failing = new Set<string>();
const stored: unknown[] = [];

vi.mock("next/cache", () => ({
  // Stores only what the wrapped function returns, as unstable_cache does.
  unstable_cache: (fn: () => Promise<unknown>) => async () => {
    const value = await fn();
    stored.push(value);
    return value;
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => ({
    from: (table: string) => {
      const error = failing.has(table) ? { message: `${table} is down` } : null;
      const data = error ? null : table === "articles" ? null : table === "relays" ? [{ id: "r1", slug: "r", headline: "A report", facts: [], tags: [] }] : [{ slug: table }];
      const query: Record<string, unknown> = {
        then: (resolve: (v: unknown) => unknown) => resolve({ data, error }),
      };
      for (const name of ["select", "eq", "order", "limit", "in", "maybeSingle"]) query[name] = () => query;
      return query;
    },
  }),
}));

import { loadHomeContent } from "@/lib/home-content";

beforeEach(() => {
  failing.clear();
  stored.length = 0;
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadHomeContent", () => {
  it("caches a clean read", async () => {
    const content = await loadHomeContent();
    expect(content.newsFailed).toBe(false);
    expect(content.formats).toHaveLength(1);
    expect(stored).toHaveLength(1);
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each(["format_configs", "source_registry"])("does not cache a failed %s read", async (table) => {
    failing.add(table);
    const content = await loadHomeContent();
    expect(stored).toHaveLength(0);
    expect(content.newsFailed).toBe(false);
    expect(content.formats.length + content.sources.length).toBe(1);
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it.each(["relay_players", "relays", "articles"])("does not cache a failed %s read and says the news failed", async (table) => {
    failing.add(table);
    const content = await loadHomeContent();
    expect(stored).toHaveLength(0);
    expect(content.newsFailed).toBe(true);
    expect(content.sources).toHaveLength(1);
  });
});
