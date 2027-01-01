import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/analytics-consent-server", () => ({ readAnalyticsState: async () => ({ on: false }) }));
vi.mock("@/lib/site-layout/settings", () => ({ loadSiteLayout: async () => ({ menu: {} }) }));
vi.mock("@/lib/mock-draft/listed", () => ({ isMockDraftListed: async () => h.on }));
vi.mock("@/components/analytics-control/analytics-control", () => ({
  AnalyticsControl: () => null,
}));

const { SiteFooter, SiteFooterWithLayout } = await import("./site-footer");

describe("footer links", () => {
  it("are 44 px targets at every width", () => {
    const html = renderToStaticMarkup(<SiteFooter />);
    const links = html.match(/<a [^>]*>/g) ?? [];
    expect(links.length).toBeGreaterThan(10);
    for (const link of links) {
      // Social links are fixed 44 px squares; the rest set a minimum height.
      expect(link).toMatch(/min-h-11|h-11 w-11/);
      expect(link).not.toContain("min-h-0");
    }
  });
});

it.each([false, true])("lists the mock draft only while it is on (%s)", (mockDraft) => {
  const html = renderToStaticMarkup(<SiteFooter mockDraft={mockDraft} />);
  expect(html.split('href="/tools/mock-draft"')).toHaveLength(mockDraft ? 2 : 1);
});

it.each([false, true])("is handed the switch by the layout wrapper (%s)", async (on) => {
  h.on = on;
  expect((await SiteFooterWithLayout()).props.mockDraft).toBe(on);
});
