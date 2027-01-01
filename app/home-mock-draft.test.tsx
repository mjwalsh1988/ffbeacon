/** The home page and the dashboard list the mock draft only while it is on. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ on: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/mock-draft/listed", () => ({ isMockDraftListed: async () => h.on }));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/lib/discord-stats", () => ({ getDiscordGuildStats: async () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({}) }));
vi.mock("@/lib/home-content", () => ({
  loadHomeContent: async () => ({ latestBrief: null, relays: [], formats: [], sources: [], newsFailed: true }),
}));
vi.mock("@/lib/site-layout/settings", async () => {
  const { DEFAULT_SITE_LAYOUT } = await import("@/lib/site-layout/default-settings");
  return {
    loadSiteLayout: async () => ({
      ...DEFAULT_SITE_LAYOUT,
      homepage: { ...DEFAULT_SITE_LAYOUT.homepage, blueprintStrip: { enabled: false } },
    }),
  };
});
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedPage: async () => null, readerAccess: async () => ({}) }));
vi.mock("@/lib/commerce/settings", () => ({ loadCommerceSettings: async () => ({ placements: {} }) }));
vi.mock("@/components/commerce/offer-view", () => ({ OfferView: () => null }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}), createClient: async () => ({}) }));

const { default: HomePage } = await import("./page");
const { default: DashboardPage } = await import("./my-beacon/page");

it.each([false, true])("home page with the switch at %s", async (on) => {
  h.on = on;
  const main = (await HomePage()) as ReactElement<{ children: ReactElement<Record<string, unknown>>[] }>;
  const children = main.props.children.filter(Boolean);
  const names = children.map((child) => (child.type as { name?: string }).name);

  // The thin bar sits under the hero. It draws nothing itself while off.
  expect(names.slice(0, 3)).toEqual(["Hero", "MockDraftBar", "HomeGamePlanStrip"]);
  expect(children[1].props).toMatchObject({ placement: "home", thin: true });

  const tools = children.find((child) => (child.type as { name?: string }).name === "ToolsSection")!;
  const hrefs = (tools.props.cards as { href: string }[]).map((card) => card.href);
  expect(hrefs.filter((href) => href === "/tools/mock-draft")).toHaveLength(on ? 1 : 0);
  if (on) expect(hrefs[hrefs.indexOf("/tools/on-the-clock") + 1]).toBe("/tools/mock-draft");

  const Tools = tools.type as (props: unknown) => ReactElement;
  const html = renderToStaticMarkup(Tools(tools.props));
  expect(html.includes('href="/tools/mock-draft"')).toBe(on);
});

it.each([false, true])("dashboard quick actions with the switch at %s", async (on) => {
  h.on = on;
  const html = renderToStaticMarkup((await DashboardPage()) as ReactElement);
  expect(html.includes('href="/tools/mock-draft"')).toBe(on);
  expect(html.includes("Practice a startup draft")).toBe(on);
});
