import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/analytics-consent-server", () => ({ readAnalyticsState: vi.fn() }));
vi.mock("@/lib/site-layout/settings", () => ({ loadSiteLayout: vi.fn() }));
vi.mock("@/components/analytics-control/analytics-control", () => ({
  AnalyticsControl: () => null,
}));

const { SiteFooter } = await import("./site-footer");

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
