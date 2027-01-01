/** The tools page lists and counts the mock draft only while it is on. */
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { TOOL_CATALOG } from "@/lib/tools-catalog";

const h = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/mock-draft/listed", () => ({ isMockDraftListed: async () => h.on }));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/lib/site-layout/settings", () => ({ loadSiteLayout: async () => ({ toolsPage: { toolOrder: [] } }) }));
vi.mock("@/components/member-hero-cta", () => ({ MemberHeroCta: () => null }));
vi.mock("@/components/app-shell/page-body", () => ({
  PageBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/app-shell/page-masthead", () => ({
  PageMasthead: ({ stats }: { stats: { value: string }[] }) => <p id="count">{stats[0].value}</p>,
}));

const { default: Page } = await import("./page");

it.each([
  [false, TOOL_CATALOG.length - 1],
  [true, TOOL_CATALOG.length],
])("with the switch at %s counts %i tools", async (on, count) => {
  h.on = on;
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain(`<p id="count">${count}</p>`);
  expect(html.includes('href="/tools/mock-draft"')).toBe(on);
});
