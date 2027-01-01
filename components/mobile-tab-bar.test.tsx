import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({
  pathname: "/",
  search: "",
  forbidSearch: false,
  menuOpen: false,
  tabsReplaced: false,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  } & Record<string, unknown>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => {
    if (state.forbidSearch) throw new Error("useSearchParams called");
    return new URLSearchParams(state.search);
  },
}));

vi.mock("@/components/app-shell/sidebar-state", () => ({
  useMobileNav: () => ({
    mobileOpen: state.menuOpen,
    setMobileOpen: () => {},
    menuTriggerRef: { current: null },
    tabsReplaced: state.tabsReplaced,
  }),
}));

import { MobileTabBar } from "./mobile-tab-bar";

function tabs(html: string): Array<{ href: string; text: string }> {
  return [...html.matchAll(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map(
    (match) => ({ href: match[1], text: match[2] }),
  );
}

beforeEach(() => {
  state.tabsReplaced = false;
});

describe("MobileTabBar", () => {
  it("has the four tabs and the Menu button, Home by default", () => {
    state.pathname = "/";
    const html = renderToStaticMarkup(<MobileTabBar />);
    expect(tabs(html)).toEqual([
      { href: "/", text: "Home" },
      { href: "/rankings", text: "Rankings" },
      { href: "/tools", text: "Tools" },
      { href: "/tools/league-pulse", text: "Leagues" },
    ]);
    expect(html).toMatch(/<button[^>]*>Menu<\/button>/);
  });

  it("is the same markup with homeLabel Home as with none", () => {
    state.pathname = "/rankings";
    expect(renderToStaticMarkup(<MobileTabBar homeLabel="Home" />)).toBe(
      renderToStaticMarkup(<MobileTabBar />),
    );
  });

  it("relabels only the Home tab, link and current state unchanged", () => {
    state.pathname = "/";
    const html = renderToStaticMarkup(<MobileTabBar homeLabel="My Signal" />);
    expect(tabs(html)).toEqual([
      { href: "/", text: "My Signal" },
      { href: "/rankings", text: "Rankings" },
      { href: "/tools", text: "Tools" },
      { href: "/tools/league-pulse", text: "Leagues" },
    ]);
    expect(html).toMatch(/<a href="\/" aria-current="page"[^>]*>My Signal<\/a>/);
    expect(html).not.toContain(">Home<");
    expect(html.replace("My Signal", "Home")).toBe(
      renderToStaticMarkup(<MobileTabBar />),
    );
  });

  describe("league job tabs (CK-T205)", () => {
    const SITE_TABS = [
      { href: "/", text: "Home" },
      { href: "/rankings", text: "Rankings" },
      { href: "/tools", text: "Tools" },
      { href: "/tools/league-pulse", text: "Leagues" },
    ];
    const render = (path: string, search = "", props = {}) => {
      state.pathname = path;
      state.search = search;
      return renderToStaticMarkup(<MobileTabBar leagueJobs {...props} />);
    };
    const currentText = (html: string) =>
      [...html.matchAll(/<a [^>]*aria-current="page"[^>]*>([^<]*)<\/a>/g)].map(
        (m) => m[1],
      );

    beforeEach(() => {
      state.pathname = "/";
      state.search = "";
      state.forbidSearch = false;
      state.menuOpen = false;
    });

    it("switch off inside a league is today's four tabs", () => {
      state.pathname = "/leagues/123/matchups";
      const html = renderToStaticMarkup(<MobileTabBar />);
      expect(tabs(html)).toEqual(SITE_TABS);
      expect(html).toContain('aria-label="Main tabs"');
    });

    it("switch on outside a league is today's four tabs", () => {
      const html = render("/rankings");
      expect(tabs(html)).toEqual(SITE_TABS);
      expect(html).toContain('aria-label="Main tabs"');
    });

    it("switch on inside a league is five job links plus Menu", () => {
      const html = render("/leagues/123/matchups");
      expect(html).toContain('aria-label="League jobs"');
      expect(tabs(html)).toEqual([
        { href: "/leagues/123?tab=overview", text: "My League" },
        { href: "/leagues/123/matchups", text: "This Week" },
        { href: "/leagues/123/waivers", text: "Waiver Wire" },
        { href: "/leagues/123/trade-ideas", text: "Trade Builder" },
        { href: "/leagues/123/game-plan", text: "Game Plan" },
      ]);
      expect(html).toMatch(/<button[^>]*>Menu<\/button>/);
    });

    it("keeps a ?username= handle on every job link", () => {
      const html = render("/leagues/123/matchups", "username=bob");
      expect(tabs(html).map((t) => t.href)).toEqual([
        "/leagues/123?username=bob&amp;tab=overview",
        "/leagues/123/matchups?username=bob",
        "/leagues/123/waivers?username=bob",
        "/leagues/123/trade-ideas?username=bob",
        "/leagues/123/game-plan?username=bob",
      ]);
    });

    it.each([
      ["/leagues/123", "", "My League"],
      ["/leagues/123", "tab=teams", "My League"],
      ["/leagues/123/matchups", "", "This Week"],
      ["/leagues/123/matchups/4", "", "This Week"],
      ["/leagues/123/trade-ideas", "", "Trade Builder"],
      ["/leagues/123/trade-ideas", "mode=build", "Trade Builder"],
      ["/leagues/123/game-plan", "", "Game Plan"],
      ["/leagues/123/review", "", "Game Plan"],
      ["/leagues/123/teams/3", "", "My League"],
    ])("marks the current job for %s ?%s as %s", (path, search, job) => {
      expect(currentText(render(path, search))).toEqual([job]);
    });

    it("marks no job current while the menu drawer is open", () => {
      state.menuOpen = true;
      expect(currentText(render("/leagues/123/matchups"))).toEqual([]);
      state.menuOpen = false;
    });

    it("uses a plain anchor for the My League job on the overview", () => {
      const html = render("/leagues/123");
      expect(html).toContain('href="/leagues/123?tab=overview"');
    });

    it("tells a guest which jobs need a free account", () => {
      const html = render("/leagues/123/matchups", "", { guest: true });
      // The full phrase is the link's text; only "account" is off screen.
      expect(html).toContain('<span>Trade Builder, free<span class="sr-only"> account</span></span>');
      expect(html).toContain('<span>Game Plan, free<span class="sr-only"> account</span></span>');
      expect(html).not.toContain(">My League, free");
      expect(render("/leagues/123/matchups")).not.toContain(", free");
    });

    it("the fallback form never reads the query string", () => {
      state.forbidSearch = true;
      for (const path of ["/", "/leagues/123/matchups"]) {
        state.pathname = path;
        expect(() => renderToStaticMarkup(<MobileTabBar />)).not.toThrow();
        expect(tabs(renderToStaticMarkup(<MobileTabBar />))).toEqual(SITE_TABS);
      }
    });

    it("mobile-tab-bar.tsx does not contain the text useSearchParams", () => {
      const source = readFileSync(
        join(process.cwd(), "components", "mobile-tab-bar.tsx"),
        "utf8",
      );
      expect(source).not.toContain("useSearchParams");
    });
  });

  describe("in a mock draft room that draws its own bar (MD-T060)", () => {
    const render = (path: string, replaced: boolean) => {
      state.pathname = path;
      state.tabsReplaced = replaced;
      return renderToStaticMarkup(<MobileTabBar />);
    };

    it("draws nothing on a room page", () => {
      expect(render("/mock-draft/ABC", true)).toBe("");
    });

    it.each(["/", "/rankings", "/leagues/123", "/tools/mock-draft"])("is unchanged on %s", (path) => {
      const without = render(path, false);
      expect(render(path, true)).toBe(without);
    });

    it("is the site bar on a room page until the room replaces it", () => {
      const html = render("/mock-draft/ABC", false);
      expect(tabs(html).map((tab) => tab.text)).toEqual(["Home", "Rankings", "Tools", "Leagues"]);
      expect(html).toMatch(/<button[^>]*>Menu<\/button>/);
    });
  });

  it("marks one tab current off the pathname", () => {
    state.pathname = "/leagues/123";
    const html = renderToStaticMarkup(<MobileTabBar homeLabel="My Signal" />);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(
      /<a href="\/tools\/league-pulse" aria-current="page"[^>]*>Leagues<\/a>/,
    );
  });
});
