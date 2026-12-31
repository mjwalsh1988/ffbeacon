/**
 * A failed read on the community rankings page is its own state: it is said in
 * words, never shown as "not published" or zero, and never noindexed (audit 311).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  down: new Set<string>(),
  publishedSlugs: ["redraft-ppr"],
  published: true,
}));

function read<T>(name: string, value: T): Promise<T> {
  return h.down.has(name) ? Promise.reject(new Error("timeout")) : Promise.resolve(value);
}

vi.mock("react", async (original) => ({ ...(await original<object>()), cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/source", () => ({
  getActiveFormatsStrict: () =>
    read("formats", [
      {
        id: "f",
        slug: "redraft-ppr",
        display_name: "Redraft PPR",
        league_type: "redraft",
        scoring_type: "ppr",
        is_superflex: false,
        te_premium_bonus: 0,
        display_order: 1,
      },
      {
        id: "g",
        slug: "dynasty-ppr",
        display_name: "Dynasty PPR",
        league_type: "dynasty",
        scoring_type: "ppr",
        is_superflex: false,
        te_premium_bonus: 0,
        display_order: 2,
      },
    ]),
}));
vi.mock("@/lib/preferences", () => ({ resolveFormatSlug: async () => ({ slug: "redraft-ppr" }) }));
vi.mock("@/lib/ranking-boards/community-state", () => ({
  loadRankerSiteStats: () => read("stats", { publishedFormatSlugs: h.publishedSlugs }),
}));
vi.mock("@/lib/ranking-boards/settings", () => ({
  loadRankingBuilderSettings: async () => ({ community: { minBoardsToPublish: 25 } }),
}));
vi.mock("@/lib/ranking-boards/community-page-data", () => ({
  loadCommunityFormatRow: () =>
    read("row", {
      eligible_boards: 30,
      eligible_accounts: 30,
      published: h.published,
      players_listed: 200,
      groups: ["all"],
      built_at: null,
    }),
  loadCommunityRankings: () => read("rows", []),
}));

const { default: Page, generateMetadata } = await import("./page");

const searchParams = () => Promise.resolve({});
const html = async () => renderToStaticMarkup(await Page({ searchParams: searchParams() }));

beforeEach(() => {
  h.down = new Set();
  h.publishedSlugs = ["redraft-ppr"];
  h.published = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("community rankings with a failed read", () => {
  async function expectUnread() {
    const page = await html();
    expect(page).toContain("could not be loaded just now");
    expect(page).not.toContain("Not enough people ranking");
    const meta = await generateMetadata({ searchParams: searchParams() });
    // No robots key: the site default applies, which leaves the page indexable.
    expect(meta).not.toHaveProperty("robots");
    expect(meta.alternates).toBeUndefined();
  }

  it("published list, bare URL on an unpublished default: not called unpublished", async () => {
    h.down = new Set(["stats"]);
    h.published = false;
    await expectUnread();
  });

  it("an unpublished board with every read fine is noindexed", async () => {
    h.published = false;
    h.publishedSlugs = [];
    const meta = await generateMetadata({ searchParams: searchParams() });
    expect(meta.robots).toEqual({ index: false, follow: true });
  });

  it("format list: says it could not be loaded", async () => {
    h.down = new Set(["formats"]);
    await expectUnread();
  });

  it("published list: a published default still renders, with no canonical", async () => {
    h.down = new Set(["stats"]);
    const meta = await generateMetadata({ searchParams: searchParams() });
    // No robots key: the site default applies, which leaves the page indexable.
    expect(meta).not.toHaveProperty("robots");
    expect(meta.alternates).toBeUndefined();
  });

  it("format status: says it could not be read and stays indexable", async () => {
    h.down = new Set(["row"]);
    const page = await html();
    expect(page).toContain("could not be loaded just now");
    expect(page).toContain("Not available");
    expect(page).not.toContain("Not enough people ranking");
    const meta = await generateMetadata({ searchParams: searchParams() });
    // No robots key: the site default applies, which leaves the page indexable.
    expect(meta).not.toHaveProperty("robots");
  });

  it("player list: says it could not be read", async () => {
    h.down = new Set(["rows"]);
    expect(await html()).toContain("could not be loaded just now");
  });

  it("published list: no format is labelled as lacking boards", async () => {
    h.down = new Set(["stats"]);
    expect(await html()).not.toContain("not enough boards yet");
  });
});
