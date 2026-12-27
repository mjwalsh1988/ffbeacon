/**
 * A menu row with pages of its own: the pop-out in the sub menu and the third
 * level of the phone menu.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  pathname: "/leagues/55/matchups",
  tree: [] as unknown[],
  active: null as null | { sectionId: string; childId: string; grandchildId?: string },
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children?: React.ReactNode }) => (
    <a data-router-link="" {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("./rail-sections", () => ({
  useRailSections: () => ({ extra: state.tree, active: state.active, declined: false }),
}));

import type { NavNode } from "@/lib/nav-types";
import { NavLevels } from "./nav-levels";
import { SectionSubnav } from "./section-subnav";

const tree = [
  {
    id: "league",
    label: "A league",
    icon: "trophy",
    children: [
      {
        id: "week",
        label: "This Week",
        href: "/leagues/55/matchups",
        children: [
          { id: "matchups", label: "Matchups", href: "/leagues/55/matchups", hint: "All games" },
          { id: "lineups", label: "Lineups", href: "/leagues/55/lineups", hint: "Set yours" },
        ],
      },
      { id: "waivers", label: "Waiver Wire", href: "/leagues/55/waivers" },
    ],
  },
] as unknown as NavNode[];

function anchors(html: string, label: string): string[] {
  return (html.match(/<a [^>]*>(?:(?!<\/a>).)*<\/a>/g) ?? []).filter((a) =>
    a.includes(`>${label}<`),
  );
}

beforeEach(() => {
  state.pathname = "/leagues/55/matchups";
  state.tree = tree;
  state.active = { sectionId: "league", childId: "week", grandchildId: "matchups" };
});

describe("the sub menu row with pages of its own", () => {
  const render = () => renderToStaticMarkup(<SectionSubnav sections={[]} />);

  it("renders the row link, a closed button and a panel with the links", () => {
    const html = render();
    expect(html).toContain('<li class="ss-subnav-has-more">');
    expect(html).toMatch(
      /<button type="button" aria-expanded="false" aria-controls="subnav-link-league-week-pages"[^>]*>/,
    );
    expect(html).toContain('<span class="sr-only">Pages in This Week</span>');
    expect(html).toMatch(
      /<div id="subnav-link-league-week-pages" role="group" aria-label="Pages in This Week" data-open="false"/,
    );
    expect(html).toContain('href="/leagues/55/lineups"');
    expect(html).toContain("All games");
    expect(html).toContain("Set yours");
  });

  it("marks the current child as the page and the row as holding it", () => {
    state.pathname = "/leagues/55/lineups";
    state.active = { sectionId: "league", childId: "week", grandchildId: "lineups" };
    const html = render();
    const [row] = anchors(html, "This Week").filter((a) => a.includes("subnav-link-league-week"));
    expect(row).toContain('aria-current="true"');
    const child = html.match(/<a [^>]*>(?:(?!<\/a>).)*Set yours(?:(?!<\/a>).)*<\/a>/)?.[0];
    expect(child).toContain('aria-current="page"');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it("marks the row as the page too when the current child is the row's own address", () => {
    const html = render();
    const [row] = anchors(html, "This Week").filter((a) => a.includes("subnav-link-league-week"));
    expect(row).toContain('aria-current="page"');
    const child = html.match(/<a [^>]*>(?:(?!<\/a>).)*All games(?:(?!<\/a>).)*<\/a>/)?.[0];
    expect(child).toContain('aria-current="page"');
    expect(html).not.toContain('aria-current="true"');
  });

  it("keeps the row as the page when no child is the current one", () => {
    state.active = { sectionId: "league", childId: "week" };
    const html = render();
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).not.toContain('aria-current="true"');
    expect(html).toMatch(/<a id="subnav-link-league-week"[^>]*aria-current="page"/);
  });

  it("leaves a row without pages as a plain link", () => {
    const html = render();
    expect(html).toContain(
      '<li><a data-router-link="" href="/leagues/55/waivers" class="ss-subnav-link">Waiver Wire</a></li>',
    );
    expect(html.match(/<button/g)).toHaveLength(1);
  });
});

describe("the sub menu of league jobs on a phone", () => {
  const navClass = () =>
    renderToStaticMarkup(<SectionSubnav sections={[]} />).match(
      /<nav aria-label="Section pages" class="([^"]*)"/,
    )?.[1];
  const league = (id: string, rowId: string) => [
    { id, label: "A league", children: [{ id: rowId, label: "Row", href: "/leagues/55/waivers" }] },
  ];

  it("hides the row below lg when the rows are the jobs", () => {
    state.tree = league("league-sections", "league-job-waivers");
    expect(navClass()).toBe("ss-subnav ss-subnav-jobs");
  });

  it("keeps the flat league list and a site section", () => {
    state.tree = league("league-sections", "league-waivers");
    expect(navClass()).toBe("ss-subnav");
    state.tree = league("tools", "league-job-waivers");
    expect(navClass()).toBe("ss-subnav");
  });

  it("is not displayed below lg, and keeps no scroll room there", () => {
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    expect(css).toMatch(
      /@media \(max-width: 1023\.98px\) \{\s*\.ss-subnav-jobs \{\s*display: none;/,
    );
    expect(css).toContain("html:has(nav.ss-subnav:not(.ss-subnav-jobs))");
  });
});

describe("the phone menu row with pages of its own", () => {
  const render = () =>
    renderToStaticMarkup(
      <NavLevels
        tree={tree}
        activeSectionId="league"
        activeChildId={null}
        contributedActive={state.active}
        variant="drawer"
        label="Site sections"
        defaultOpenId="league"
      />,
    );

  it("is a closed button, and the row without pages stays a link", () => {
    const html = render();
    const button = html.match(/<button[^>]*title="This Week"[^>]*>/)?.[0];
    expect(button).toContain('aria-expanded="false"');
    expect(button).toContain('aria-current="true"');
    expect(button).not.toContain("aria-controls");
    expect(html).toMatch(/<a [^>]*href="\/leagues\/55\/waivers"/);
    expect(html).not.toMatch(/<button[^>]*title="Waiver Wire"/);
  });

  it("has level three present, parked, inert, hidden and empty", () => {
    const html = render();
    const level = html.match(/<div [^>]*data-level="3"[^>]*>/)?.[0];
    expect(level).toContain('data-state="parked-right"');
    expect(level).toContain('inert=""');
    expect(level).toContain('aria-hidden="true"');
    expect(html).not.toContain("/leagues/55/lineups");
  });
});
