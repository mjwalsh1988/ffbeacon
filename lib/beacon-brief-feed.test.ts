import { describe, expect, it, vi } from "vitest";
import { loadRelatedArticles, resolveCategory, resolvePlayer, resolveTeam, type FullArticle } from "./beacon-brief-feed";

// A filter that cannot be read is an error, never "no such page", and the
// failure is not remembered.

const client = (result: { data: unknown; error: { message: string } | null }) => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => result };
  return { from: () => q } as never;
};
const down = client({ data: null, error: { message: "down" } });
const empty = client({ data: null, error: null });

describe("Brief filters", () => {
  it.each([
    ["category", () => resolveCategory(down, "trades"), () => resolveCategory(empty, "trades")],
    ["player", () => resolvePlayer(down, "a-player"), () => resolvePlayer(empty, "a-player")],
    ["team", () => resolveTeam(down, "ATL"), () => resolveTeam(empty, "ATL")],
  ])("throws for a failed %s read, then asks again", async (_what, fails, works) => {
    await expect(fails()).rejects.toThrow("down");
    expect(await works()).toBeNull();
  });

  it("answers no player for a NUL, with no read", async () => {
    expect(await resolvePlayer(down, `a${String.fromCharCode(0)}`)).toBeNull();
  });

  it("shows an article without related ones when its category cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const article = { slug: "a", category: { slug: "injuries", name: "Injuries" } } as FullArticle;
    expect(await loadRelatedArticles(down, article)).toEqual([]);
    vi.restoreAllMocks();
  });
});
