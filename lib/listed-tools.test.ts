/** Every listing and every bar follows the mock draft switch. */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ on: false, down: false, stored: null as unknown }));
vi.mock("server-only", () => ({}));
// Passes through, unless a test hands it an entry that was stored earlier.
vi.mock("next/cache", () => ({ unstable_cache: (run: () => unknown) => (h.stored ? async () => h.stored : run) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/admin-settings-row", () => ({
  readSettingsRow: async () =>
    h.down ? { ok: false } : { ok: true, stored: { feature: { enabled: h.on } }, updatedAt: null },
}));

const { listedTools, MOCK_DRAFT_HREF } = await import("./listed-tools");
const { TOOLS_NAV, SEARCHABLE_TOOLS, FOOTER_COLUMNS } = await import("@/lib/site");
const { TOOL_CATALOG } = await import("@/lib/tools-catalog");
const { DEFAULT_SITE_LAYOUT } = await import("@/lib/site-layout/default-settings");
const { buildLlmsTxt } = await import("@/lib/llms/llms-txt");
const { buildLlmsFullTxt } = await import("@/lib/llms/llms-full-txt");
const { mockDraftSitemapUrls, staticSitemapPaths } = await import("@/lib/sitemap/sections");
const { isMockDraftListed } = await import("@/lib/mock-draft/listed");

const DATA = { formats: [], sources: [], categories: [], articles: [], articleCount: 0 };
const LISTS = {
  "the menu": TOOLS_NAV,
  "the footer": FOOTER_COLUMNS.flatMap((column) => column.links),
  "the search": SEARCHABLE_TOOLS,
  "the catalog": TOOL_CATALOG,
  "the home cards": DEFAULT_SITE_LAYOUT.homepage.cards,
};

beforeEach(() => {
  h.on = false;
  h.down = false;
  h.stored = null;
});

describe.each(Object.entries(LISTS))("%s", (_name, list: readonly { href: string }[]) => {
  const hrefs = (on: boolean) => listedTools(list, on).map((tool) => tool.href);

  it("leaves the mock draft out while off and keeps the rest in order", () => {
    expect(hrefs(false)).not.toContain(MOCK_DRAFT_HREF);
    expect(hrefs(true).filter((href) => href !== MOCK_DRAFT_HREF)).toEqual(hrefs(false));
  });

  it("has it exactly once while on, after On The Clock", () => {
    const on = hrefs(true);
    expect(on.filter((href) => href === MOCK_DRAFT_HREF)).toHaveLength(1);
    expect(on[on.indexOf("/tools/on-the-clock") + 1]).toBe(MOCK_DRAFT_HREF);
  });
});

describe("the documents", () => {
  it.each([false, true])("has the mock draft in both llms files only while on (%s)", (on) => {
    for (const build of [buildLlmsTxt, buildLlmsFullTxt]) {
      expect(build(DATA as never, { mockDraftOn: on }).includes(MOCK_DRAFT_HREF)).toBe(on);
    }
  });

  it("leaves it out of both llms files by default", () => {
    expect(buildLlmsTxt(DATA as never)).not.toContain(MOCK_DRAFT_HREF);
    expect(buildLlmsFullTxt(DATA as never)).not.toContain(MOCK_DRAFT_HREF);
  });

  it("names it among the tools that need a free account only while on", () => {
    const sentence = (on: boolean) =>
      buildLlmsFullTxt(DATA as never, { mockDraftOn: on }).match(/The On The Clock draft helper[^.]* need a free account\. Each/)?.[0];
    expect(sentence(true)).toContain("the Free Agent Finder and the Mock Draft Room need a free account.");
    expect(sentence(false)).toContain("Manager Pulse and the Free Agent Finder need a free account.");
  });

  it("lists it in the sitemap only while on", () => {
    expect(mockDraftSitemapUrls(false)).toEqual([]);
    expect(mockDraftSitemapUrls(true).map((url) => url.loc.endsWith(MOCK_DRAFT_HREF))).toEqual([true]);
    expect(staticSitemapPaths().map((entry) => entry.path)).not.toContain(MOCK_DRAFT_HREF);
  });
});

it("reads the switch as on only when it really is", async () => {
  expect(await isMockDraftListed()).toBe(false);
  h.on = true;
  expect(await isMockDraftListed()).toBe(true);
  h.down = true;
  expect(await isMockDraftListed()).toBe(false);
});

// Next keeps serving a stored answer when the read behind it fails, so an old
// one counts as unreadable.
it("hides the listing when the stored answer is more than 15 minutes old", async () => {
  h.down = true;
  h.stored = { on: true, readAt: Date.now() - 14 * 60_000 };
  expect(await isMockDraftListed()).toBe(true);
  h.stored = { on: true, readAt: Date.now() - 16 * 60_000 };
  expect(await isMockDraftListed()).toBe(false);
});

// The save action revalidates the tag of this one cached read
// (app/admin/mock-draft/actions.test.ts), so no listing may read around it.
// The llms routes and the sitemap read uncached and are revalidated by path.
it.each([
  "components/mock-draft/mock-draft-bar.tsx",
  "components/site-footer.tsx",
  "components/site-header-controls.tsx",
  "components/app-shell/section-subnav-slot.tsx",
  "app/page.tsx",
  "app/tools/page.tsx",
  "app/about/page.tsx",
  "app/my-beacon/page.tsx",
])("%s reads the switch through the cached listing read only", (file) => {
  const source = readFileSync(file, "utf8");
  expect(source).not.toMatch(/getMockDraftSettings|isMockDraftEnabled|readMockDraftSettings|mock_draft_settings/);
});
