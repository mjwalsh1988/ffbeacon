/**
 * Pins the league job table and everything that reads it as they were before
 * the Draft job existed (CK-T306). Every value is written out, so none of it
 * can follow a change to the table. With no draft state passed in, these must
 * keep passing unchanged.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const nav = vi.hoisted(() => ({ pathname: "/", search: "" }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("@/components/app-shell/sidebar-state", () => ({
  useMobileNav: () => ({
    mobileOpen: false,
    setMobileOpen: () => {},
    menuTriggerRef: { current: null },
  }),
}));
vi.mock("@/lib/use-league-refresh", () => ({ useLeagueRefresh: () => ({}) }));

import { MobileTabBar } from "@/components/mobile-tab-bar";
import {
  LEAGUE_JOBS,
  defaultJobFor,
  jobForLeaguePath,
  jobLinkLabel,
  sectionForLeaguePath,
} from "./jobs";
import { leagueRailActiveChildId, leagueRailRows } from "./league-rail-sections";
import { LeagueSectionNav } from "./league-section-nav";

type Link = { href: string; text: string; current: boolean };

function links(html: string): Link[] {
  return [...html.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)].map((m) => ({
    href: (/href="([^"]*)"/.exec(m[1])?.[1] ?? "").replaceAll("&amp;", "&"),
    text: m[2],
    current: m[1].includes('aria-current="page"'),
  }));
}

beforeEach(() => {
  nav.pathname = "/";
  nav.search = "";
});

describe("the job table before the Draft job", () => {
  it("is these five rows, whole", () => {
    expect(LEAGUE_JOBS).toEqual([
      {
        id: "league",
        label: "My League",
        hint: "Standings, every team's roster, rankings, leaderboards and every trade and move",
        icon: "league",
        defaultSection: "overview",
        sections: [
          "overview",
          "teams",
          "power-pulse",
          "leaderboards",
          "positional-war",
          "decisions",
          "transactions",
        ],
      },
      {
        id: "week",
        label: "This Week",
        hint: "This week's matchups and the best lineup you can set",
        icon: "calendar",
        defaultSection: "matchups",
        sections: ["matchups", "lineups"],
      },
      {
        id: "waivers",
        label: "Waiver Wire",
        hint: "Players you can add in this league, with a suggested bid for each",
        icon: "coins",
        defaultSection: "waivers",
        sections: ["waivers"],
      },
      {
        id: "trades",
        label: "Trade Builder",
        hint: "Trade ideas picked for your team, and a tool to build and grade your own",
        icon: "handshake",
        defaultSection: "trade-ideas",
        sections: ["trade-ideas", "trade"],
      },
      {
        id: "team",
        label: "Game Plan",
        hint: "Your team's grades, who to buy, sell or keep, and the trades to aim for",
        icon: "target",
        defaultSection: "blueprint",
        sections: ["blueprint"],
      },
    ]);
  });

  it("labels the jobs for a member and for a guest", () => {
    expect(LEAGUE_JOBS.map((job) => jobLinkLabel(job, false))).toEqual([
      "My League",
      "This Week",
      "Waiver Wire",
      "Trade Builder",
      "Game Plan",
    ]);
    expect(LEAGUE_JOBS.map((job) => jobLinkLabel(job, true))).toEqual([
      "My League",
      "This Week, free account",
      "Waiver Wire, free account",
      "Trade Builder, free account",
      "Game Plan, free account",
    ]);
  });
});

describe("the menu rows before the Draft job", () => {
  const rows = (jobs: boolean, guest = false) =>
    leagueRailRows({ sleeperLeagueId: "55", viewer: null, jobs, guest }).map((row) => [
      row.id,
      row.label,
      row.href,
    ]);

  it("jobs switch off: the flat list", () => {
    expect(rows(false)).toEqual([
      ["league-overview", "Overview", "/leagues/55?tab=overview"],
      ["league-blueprint", "Game Plans", "/leagues/55/game-plan"],
      ["league-teams", "Teams", "/leagues/55?tab=teams"],
      ["league-matchups", "Matchups", "/leagues/55/matchups"],
      ["league-lineups", "Lineups", "/leagues/55/lineups"],
      ["league-power-pulse", "Power Pulse", "/leagues/55/power-pulse"],
      ["league-leaderboards", "Leaderboards", "/leagues/55/leaderboards"],
      ["league-trade-ideas", "Trade Ideas", "/leagues/55/trade-ideas"],
      ["league-transactions", "Trades & Transactions", "/leagues/55/transactions"],
      ["league-decisions", "Decisions", "/leagues/55/decisions"],
      ["league-positional-war", "Positional WAR", "/leagues/55/positional-war"],
    ]);
    expect(rows(false, true)).toEqual(rows(false));
  });

  it("jobs switch on: the five jobs", () => {
    expect(rows(true)).toEqual([
      ["league-job-league", "My League", "/leagues/55?tab=overview"],
      ["league-job-week", "This Week", "/leagues/55/matchups"],
      ["league-job-waivers", "Waiver Wire", "/leagues/55/waivers"],
      ["league-job-trades", "Trade Builder", "/leagues/55/trade-ideas"],
      ["league-job-team", "Game Plan", "/leagues/55/game-plan"],
    ]);
  });

  it("marks Overview, or the My League job, for the overview tab the Draft page used", () => {
    expect(leagueRailActiveChildId("overview", false)).toBe("league-overview");
    expect(leagueRailActiveChildId("overview", true)).toBe("league-job-league");
  });
});

describe("the section row before the Draft job", () => {
  it("is the My League job's seven links, the current one marked", () => {
    const html = renderToStaticMarkup(
      <LeagueSectionNav sleeperLeagueId="55" currentSection="decisions" viewer={null} />,
    );
    expect(html).toContain('aria-label="Sections in My League"');
    expect(links(html).map((l) => [l.text, l.href, l.current])).toEqual([
      ["Overview", "/leagues/55?tab=overview", false],
      ["Teams", "/leagues/55?tab=teams", false],
      ["Power Pulse", "/leagues/55/power-pulse", false],
      ["Leaderboards", "/leagues/55/leaderboards", false],
      ["Positional WAR", "/leagues/55/positional-war", false],
      ["Decisions", "/leagues/55/decisions#league-section-nav", true],
      ["Trades &amp; Transactions", "/leagues/55/transactions", false],
    ]);
  });
});

describe("the phone bar before the Draft job", () => {
  it("on the Draft address: five jobs, My League current", () => {
    nav.pathname = "/leagues/55/draft";
    const html = renderToStaticMarkup(<MobileTabBar leagueJobs />);
    expect(html).toContain('aria-label="League jobs"');
    expect(links(html)).toEqual([
      { text: "My League", href: "/leagues/55?tab=overview", current: true },
      { text: "This Week", href: "/leagues/55/matchups", current: false },
      { text: "Waiver Wire", href: "/leagues/55/waivers", current: false },
      { text: "Trade Builder", href: "/leagues/55/trade-ideas", current: false },
      { text: "Game Plan", href: "/leagues/55/game-plan", current: false },
    ]);
  });

  it("jobs switch off: the four site tabs, Leagues current", () => {
    nav.pathname = "/leagues/55/draft";
    const html = renderToStaticMarkup(<MobileTabBar />);
    expect(html).toContain('aria-label="Main tabs"');
    expect(links(html).map((l) => [l.text, l.current])).toEqual([
      ["Home", false],
      ["Rankings", false],
      ["Tools", false],
      ["Leagues", true],
    ]);
  });
});

describe("the path and season readers before the Draft job", () => {
  it("knows no Draft section, and puts its address under My League", () => {
    expect(sectionForLeaguePath("/leagues/1/draft")).toBeNull();
    expect(jobForLeaguePath("/leagues/1/draft")).toBe("league");
  });

  it("lands each season state on the same job", () => {
    const cases: Array<[Parameters<typeof defaultJobFor>[0], string]> = [
      [{ status: "pre_draft", settings: { leg: 1, type: 2 } }, "league"],
      [{ status: "drafting", settings: { leg: 1 } }, "league"],
      [{ status: "in_season", settings: null }, "league"],
      [{ status: "in_season", settings: { leg: 1 } }, "league"],
      [{ status: "in_season", settings: { leg: 9 } }, "league"],
      [{ status: "post_season", settings: { leg: 15 } }, "league"],
      [{ status: "complete", settings: { type: 2 } }, "league"],
      [{ status: "complete", settings: { type: 0 } }, "league"],
      [{ status: null }, "league"],
    ];
    for (const [league, job] of cases) {
      expect(defaultJobFor(league), JSON.stringify(league)).toBe(job);
    }
  });
});
