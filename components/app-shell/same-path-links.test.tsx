/**
 * A menu row that changes only the query of the current page is a plain anchor:
 * a next/link for that was fetched and never shown.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children?: React.ReactNode }) => (
    <a data-router-link="" {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/leagues/55/trade-ideas" }));

import type { NavNode } from "@/lib/nav-types";
import { NavLevels } from "./nav-levels";
import { SectionSubnav } from "./section-subnav";

const tree = [
  {
    id: "league",
    label: "League",
    icon: "trophy",
    children: [
      { id: "build", label: "Trade Builder", href: "/leagues/55/trade-ideas?mode=build" },
      { id: "war", label: "Positional WAR", href: "/leagues/55/positional-war" },
    ],
  },
] as unknown as NavNode[];

vi.mock("./rail-sections", () => ({
  useRailSections: () => ({ extra: tree, active: null, declined: false }),
}));

function anchor(html: string, label: string): string {
  const found = html.match(/<a [^>]*>(?:(?!<\/a>).)*<\/a>/g)?.find((a) => a.includes(label));
  return found ?? "";
}

describe("same-path menu links", () => {
  const expectSplit = (html: string) => {
    expect(anchor(html, "Trade Builder")).toContain("mode=build");
    expect(anchor(html, "Trade Builder")).not.toContain("data-router-link");
    expect(anchor(html, "Positional WAR")).toContain("data-router-link");
  };

  it("in the section row", () => {
    expectSplit(renderToStaticMarkup(<SectionSubnav sections={[]} />));
  });

  it("in the menu", () => {
    expectSplit(
      renderToStaticMarkup(
        <NavLevels
          tree={tree}
          activeSectionId="league"
          activeChildId={null}
          contributedActive={null}
          variant="drawer"
          label="Site sections"
          defaultOpenId="league"
        />,
      ),
    );
  });
});
