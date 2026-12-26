/** The 24 hour copy of the Brief's public reads (audit 200). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const cache = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  options: [] as unknown[],
  revalidateTag: vi.fn(),
}));
vi.mock("next/cache", () => ({
  revalidateTag: cache.revalidateTag,
  unstable_cache: (load: () => Promise<unknown>, keys: string[], options: unknown) => async () => {
    cache.options.push(options);
    const key = keys.join("|");
    if (!cache.store.has(key)) cache.store.set(key, await load());
    return cache.store.get(key);
  },
}));

const db = vi.hoisted(() => ({
  article: { data: null as unknown, error: null as { message: string } | null },
  list: { data: [] as unknown[] | null, error: null as { message: string } | null },
  linksError: null as { message: string } | null,
  edition: { data: null as unknown, error: null as { message: string } | null },
}));
vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: async () => db.article,
        then: (done: (v: unknown) => unknown) =>
          done(table === "articles" ? db.list : { data: [], error: db.linksError }),
      };
      return q;
    },
  }),
  createAdminClient: () => ({
    from: () => {
      const q = { select: () => q, eq: () => q, maybeSingle: async () => db.edition };
      return q;
    },
  }),
}));

import { cachedBriefRead, clearBriefArticleCache } from "./article-cache";
import { loadCachedArticle, loadCachedPublishedBriefs } from "./cached-reads";
import { loadPublishedEdition } from "@/lib/brief-desk/edition-data";
import type { FullArticle } from "@/lib/beacon-brief-feed";

const ROW = { id: "a", slug: "s", title: "Title", tags: [], news_categories: null };

beforeEach(() => {
  cache.store.clear();
  cache.options.length = 0;
  cache.revalidateTag.mockReset();
  db.article = { data: ROW, error: null };
  db.list = { data: [], error: null };
  db.linksError = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the article copy", () => {
  it("is kept for 24 hours under the tag the writes clear", async () => {
    expect((await loadCachedArticle("s"))?.title).toBe("Title");
    db.article = { data: { ...ROW, title: "Changed" }, error: null };
    expect((await loadCachedArticle("s"))?.title).toBe("Title");
    expect(cache.options[0]).toEqual({ revalidate: 86_400, tags: ["brief-articles"] });
    clearBriefArticleCache();
    expect(cache.revalidateTag).toHaveBeenCalledWith("brief-articles");
  });

  it("does not keep a missing article", async () => {
    db.article = { data: null, error: null };
    expect(await loadCachedArticle("s")).toBeNull();
    expect(cache.store.size).toBe(0);
  });

  it("does not keep a failed article read", async () => {
    db.article = { data: null, error: { message: "down" } };
    await expect(loadCachedArticle("s")).rejects.toThrow("down");
    expect(cache.store.size).toBe(0);
  });

  it("serves but does not keep an article whose links could not be read", async () => {
    db.linksError = { message: "down" };
    expect((await loadCachedArticle("s"))?.players).toEqual([]);
    expect(cache.store.size).toBe(0);
  });
});

describe("the edition list copy", () => {
  it("is kept when the read answered, empty or not", async () => {
    expect(await loadCachedPublishedBriefs()).toEqual({ briefs: [], failed: false });
    expect(cache.store.size).toBe(1);
  });

  it("is not kept when the read failed", async () => {
    db.list = { data: null, error: { message: "down" } };
    expect(await loadCachedPublishedBriefs()).toEqual({ briefs: [], failed: true });
    expect(cache.store.size).toBe(0);
  });
});

describe("the edition row copy", () => {
  const brief = { id: "a", articleType: "brief" } as FullArticle;

  beforeEach(() => {
    db.edition = { data: { week: 3, relay_ids: [] }, error: null };
  });

  it("is kept when both reads answered", async () => {
    expect((await loadPublishedEdition("s", brief))?.week).toBe(3);
    expect(cache.store.size).toBe(1);
  });

  it("serves the edition but keeps nothing when the edition read failed", async () => {
    db.edition = { data: null, error: { message: "down" } };
    expect((await loadPublishedEdition("s", brief))?.article).toBe(brief);
    expect(cache.store.size).toBe(0);
  });
});

describe("outside the cache's own cases", () => {
  it("does not serve yesterday's copy", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T23:00:00Z"));
    await cachedBriefRead(["k"], async () => ({ value: 1, keep: true }));
    vi.setSystemTime(new Date("2026-12-27T01:00:00Z"));
    expect(await cachedBriefRead(["k"], async () => ({ value: 2, keep: true }))).toBe(2);
    vi.useRealTimers();
  });

  it("does not fail a write when there is no Next request to clear", () => {
    cache.revalidateTag.mockImplementation(() => {
      throw new Error("static generation store missing");
    });
    expect(() => clearBriefArticleCache()).not.toThrow();
  });
});
