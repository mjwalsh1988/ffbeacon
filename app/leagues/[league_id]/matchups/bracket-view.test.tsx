/** The Matchups page on ?view=bracket, and its link there from the week view. */

import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ status: "complete", noScheduleYet: false }));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T,>(fn: T) => fn,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({}),
  createClient: async () => ({}),
}));
vi.mock("@/components/league-view-refused", () => ({ refuseLeagueView: async () => null }));
vi.mock("@/lib/league-synced-page", () => ({
  getSyncedLeague: async () => ({
    status: "ok",
    cached: true,
    league: {
      id: "row",
      name: "League",
      season: 2026,
      status: state.status,
      metadata: { settings: { playoff_week_start: 15 } },
    },
  }),
}));
vi.mock("@/lib/league-reader", () => ({
  lockedLeagueMetadata: async () => null,
  storedLeagueForMetadata: async () => ({ name: "League" }),
}));
vi.mock("@/lib/league-pulse", () => ({ pulseLeagueDerived: async () => {} }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({ resolveSleeperViewer: async () => null }));
vi.mock("@/lib/sleeper-handle/types", () => ({ viewerLinkUsername: () => null }));
vi.mock("@/lib/preferences", () => ({ resolveSourceSlug: async () => ({ slug: "s" }) }));
vi.mock("@/lib/league-format-resolution", () => ({ resolveLeagueContext: async () => ({}) }));
vi.mock("@/lib/league-header-data", () => ({
  loadLeagueHeaderActions: async () => ({ otherLeagues: [] }),
}));
vi.mock("@/lib/league-masthead", () => ({ leagueMastheadProps: () => ({}) }));
vi.mock("@/lib/power-pulse/playoff-defaults", () => ({ resolvePlayoffWeekStart: () => 15 }));
vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({ cockpit: { leagueJobs: false } }),
}));
vi.mock("@/lib/league-schedule/bracket-data", () => ({ loadBracketData: async () => null }));
vi.mock("@/lib/league-schedule/data", () => ({
  resolveScheduleWeek: async () => 1,
  loadScheduleBoard: async () => ({
    season: 2026,
    currentWeek: 1,
    playoffWeekStart: 15,
    weeks: [],
    teams: [],
    missingWeeks: [],
    chopped: false,
    noScheduleYet: state.noScheduleYet,
  }),
}));

import { Panel } from "@/components/dashboard-panel";
import { LeagueShell } from "@/components/league-shell";
import LeagueMatchupsPage, { generateMetadata } from "./page";

type AnyElement = ReactElement<Record<string, unknown>>;

function all(node: ReactNode, match: (element: AnyElement) => boolean): AnyElement[] {
  if (Array.isArray(node)) return node.flatMap((child) => all(child, match));
  if (!isValidElement(node)) return [];
  const element = node as AnyElement;
  return [
    ...(match(element) ? [element] : []),
    ...all(element.props.children as ReactNode, match),
  ];
}

const textOf = (node: ReactNode): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return isValidElement(node) ? textOf((node as AnyElement).props.children as ReactNode) : "";
};

const params = Promise.resolve({ league_id: "102" });

async function open(view?: string) {
  const page = (await LeagueMatchupsPage({
    params,
    searchParams: Promise.resolve({ view }),
  })) as AnyElement;
  expect(page.type).toBe(LeagueShell);
  const body = all(page, (e) => typeof e.type === "function" && e.type.name === "ScheduleBody")[0];
  const run = body.type as unknown as (props: unknown) => Promise<ReactNode>;
  return { page, body: await run(body.props) };
}

const bracketLinks = (node: ReactNode) =>
  all(node, (e) => e.type === "a" && String(e.props.href).includes("view=bracket"));

const headings = (node: ReactNode) => all(node, (e) => e.type === "h2").map(textOf);

beforeEach(() => {
  state.status = "complete";
  state.noScheduleYet = false;
});

describe("the Matchups page and the bracket", () => {
  it("links to the bracket for a complete league at week 1", async () => {
    const { page, body } = await open();
    expect(page.props.activeSection).toBeUndefined();
    expect(headings(page)).toContain("Matchups");
    expect(bracketLinks(body).map(textOf)).toEqual([
      "See the playoff bracket and finishing places",
    ]);
  });

  it("has no link before the playoffs", async () => {
    state.status = "in_season";
    expect(bracketLinks((await open()).body)).toEqual([]);
  });

  it("is titled Playoff Brackets on the bracket view", async () => {
    const { page } = await open("bracket");
    expect(page.props.activeSection).toBe("bracket");
    expect(headings(page)).toEqual(["Playoff Brackets"]);
    expect((await generateMetadata({ params, searchParams: Promise.resolve({ view: "bracket" }) })).title)
      .toBe("League Playoff Brackets");
    expect((await generateMetadata({ params })).title).toBe("League Matchups");
  });

  it.each([
    ["complete", "Sleeper has no playoff games on file for this league, so there is no bracket to show."],
    ["in_season", "The bracket appears here once Sleeper posts this league's games."],
  ])("speaks of the bracket with no games stored (%s)", async (status, sentence) => {
    state.status = status;
    state.noScheduleYet = true;
    const { body } = await open("bracket");
    const panel = all(body, (e) => e.type === Panel)[0];
    expect(panel.props.title).toBe("Playoff bracket");
    expect(textOf(panel)).toBe(sentence);
  });
});
