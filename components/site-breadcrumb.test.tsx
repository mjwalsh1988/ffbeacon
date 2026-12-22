import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SiteBreadcrumb } from "./site-breadcrumb";

vi.mock("next/link", async () => {
  const { createElement: h } = await import("react");
  return { default: (props: Record<string, unknown>) => h("a", props) };
});

describe("SiteBreadcrumb", () => {
  it("gives the home link and each crumb link a 44 px target", () => {
    const markup = renderToStaticMarkup(
      createElement(SiteBreadcrumb, {
        homeHref: "/tools/league-pulse",
        homeLabel: "League Pulse",
        crumbs: [{ label: "Dynasty Dads", href: "/leagues/123" }, { label: "Waivers" }],
      }),
    );
    const [home, league] = markup.match(/<a [^>]*>/g) ?? [];
    expect(home).toContain("h-11 w-11");
    expect(league).toContain("min-h-11 min-w-11");
    expect(markup).toContain('<span class="truncate">Dynasty Dads</span>');
  });
});
