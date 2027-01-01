/** Both callers that build the menu pass on what the switch says. */
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ on: false, build: vi.fn((..._args: unknown[]) => []) }));
const VIEWER = { isAuthenticated: false, isAdmin: false };
const LAYOUT = { menu: {} };
vi.mock("@/lib/mock-draft/listed", () => ({ isMockDraftListed: async () => h.on }));
vi.mock("@/lib/nav-tree", async (original) => ({ ...(await original<object>()), buildNavTree: h.build }));
vi.mock("@/lib/nav-viewer", () => ({ getNavViewer: async () => VIEWER }));
vi.mock("@/lib/site-layout/settings", () => ({ loadSiteLayout: async () => LAYOUT }));
vi.mock("@/lib/preferences", () => ({
  readCookieSlug: async () => null, SOURCE_COOKIE: "source", FORMAT_COOKIE: "format",
}));
vi.mock("@/lib/source", () => ({
  getActiveFormats: async () => [], getAvailableSources: async () => [], pickDefaultSource: () => null,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/donate/stripe", () => ({ stripeConfigured: () => false }));
vi.mock("@/components/site-search", () => ({ SiteSearch: () => null }));
vi.mock("@/components/bookmarks/bookmark-slots", () => ({ BookmarksLauncherSlot: () => null }));

const { SiteHeaderControls } = await import("@/components/site-header-controls");
const { SectionSubnavSlot } = await import("./section-subnav-slot");
const { SiteSearch } = await import("@/components/site-search");

/** Every element of one type, in any prop, of a tree that has not been drawn. */
function elementsOf(node: ReactNode, type: unknown): ReactElement<{ mockDraft?: boolean }>[] {
  if (Array.isArray(node)) return node.flatMap((child) => elementsOf(child, type));
  if (!isValidElement<Record<string, ReactNode> & { mockDraft?: boolean }>(node)) return [];
  return [...(node.type === type ? [node] : []), ...Object.values(node.props).flatMap((value) => elementsOf(value as ReactNode, type))];
}

beforeEach(() => h.build.mockClear());

it.each([
  ["the site header", () => SiteHeaderControls(), true],
  ["the site header", () => SiteHeaderControls(), false],
  ["the section menu", () => SectionSubnavSlot(), true],
  ["the section menu", () => SectionSubnavSlot(), false],
])("%s passes the switch on (%#)", async (_name, run, on) => {
  h.on = on;
  await run();
  expect(h.build).toHaveBeenCalledTimes(1);
  expect(h.build).toHaveBeenCalledWith(VIEWER, LAYOUT, on);
});

it.each([true, false])("the site header passes the switch to both search boxes (%s)", async (on) => {
  h.on = on;
  const boxes = elementsOf(await SiteHeaderControls(), SiteSearch);
  expect(boxes.map((box) => box.props.mockDraft)).toEqual([on, on]);
});
