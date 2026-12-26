/** A board over the limit, or with a limit that could not be read, is read and not edited. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { BoardUsage } from "@/lib/membership/board-usage";

const h = vi.hoisted(() => ({ usage: null as unknown, offer: "buy", communityDown: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedPage: async () => null }));
vi.mock("@/lib/membership/board-limit", () => ({
  loadBoardUsage: async () => h.usage,
  loadBoardOffer: async () => h.offer,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({}),
  createClient: async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              id: "b",
              user_id: "u",
              name: "Sunday",
              scope: "overall",
              includes_defenders: false,
              tiers_enabled: true,
              tier_breaks: [1],
              tier_labels: { "1": "Elite" },
              format_config_id: null,
              seed_source_slug: null,
              community_opt_out: false,
            },
          }),
        }),
      }),
    }),
  }),
}));
vi.mock("@/lib/supabase/fetch-all", () => ({
  fetchAllRows: async () =>
    ["Ann Able", "Bo Best"].map((name, i) => ({
      id: String(i),
      player_id: String(i),
      rank_position: i + 1,
      players: { slug: name, full_name: name, position: "WR", team: i ? null : "IND", external_ids: null },
    })),
}));
vi.mock("@/lib/source", () => ({
  getActiveFormats: async () => [],
  getAvailableSources: async () => [],
  pickDefaultSource: () => null,
}));
vi.mock("@/lib/preferences", () => ({ resolveFormatSlug: async () => ({ slug: "f" }) }));
vi.mock("@/lib/ranking-boards/beacon-comparison", () => ({
  loadBeaconComparison: async () => ({ note: "Note.", comparison: null }),
}));
vi.mock("@/lib/ranking-boards/community-comparison", () => ({
  loadCommunityComparison: async () => {
    if (h.communityDown) throw new Error("timeout");
    return null;
  },
}));
vi.mock("@/lib/ranking-boards/settings", () => ({
  loadRankingBuilderSettings: async () => ({ community: { minPlayersSingle: 1, minPlayersMulti: 1 } }),
}));
vi.mock("@/components/app-shell/breadcrumb-label", () => ({ SetBreadcrumbLabel: () => null }));
vi.mock("./board-editor", () => ({ BoardEditor: () => "THE EDITOR" }));
vi.mock("../actions", () => ({ saveBoardMeta: vi.fn() }));

import BoardEditorPage from "./page";

const usage = (count: number, plan: BoardUsage["plan"] = "free"): BoardUsage => ({
  plan,
  count,
  limit: plan === "free" ? 2 : 25,
  freeLimit: 2,
  memberLimit: 25,
});
const show = async () => renderToStaticMarkup(await BoardEditorPage({ params: Promise.resolve({ boardId: "b" }) }));

beforeEach(() => {
  h.usage = usage(2);
  h.offer = "buy";
});

it("keeps the community switch, without the format control, on a board that is read only", async () => {
  for (const blocked of [usage(3), null]) {
    h.usage = blocked;
    const html = await show();
    expect(html).toContain("Include in community rankings");
    expect(html).not.toContain("Save format");
  }
});

it("sends a buyer with an order under way to their membership", async () => {
  h.usage = usage(3);
  h.offer = "membership";
  const html = await show();
  expect(html).toMatch(/<a [^>]*href="\/my-beacon\/membership"[^>]*>Open your membership<\/a>/);
  expect(html).not.toContain("Get Beacon Plus");
});

it("opens the editor and says so when the community comparison cannot be read", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.communityDown = true;
  const html = await show();
  h.communityDown = false;
  expect(html).toContain("THE EDITOR");
  expect(html).toContain("The community comparison could not be loaded just now.");
});

it("opens the editor at the limit, and always while the limit is not sold", async () => {
  expect(await show()).toContain("THE EDITOR");
  h.usage = usage(26, "everyone");
  expect(await show()).toContain("THE EDITOR");
});

it("shows the whole board in tiers over the limit, with how many to delete and the offer", async () => {
  h.usage = usage(3);
  const html = await show();
  expect(html).not.toContain("THE EDITOR");
  expect(html).not.toContain("Build by comparing");
  expect(html).toContain("Your boards are locked until you delete 1 board on My Rankings.");
  expect(html).toContain("Get Beacon Plus");
  expect(html).toMatch(/<h3[^>]*>[^<]*Elite[^<]*<\/h3><ol start="1".*Ann Able.*<ol start="2".*Bo Best/);
});

it("is read only, and sells nothing, when the limit could not be read", async () => {
  h.usage = null;
  const html = await show();
  expect(html).toContain("We could not check your board limit right now. Reload this page to try again.");
  expect(html).toContain("Ann Able");
  expect(html).not.toContain("THE EDITOR");
  expect(html).not.toContain("Get Beacon Plus");
});
