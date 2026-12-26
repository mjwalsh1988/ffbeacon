/** The matchup page tells the lineup table whether the week is a playoff week. */

import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const side = { sleeperRosterId: 1, teamName: "Night Owls", outWeek: null };

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T,>(fn: T) => fn,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({}),
  createClient: async () => ({}),
}));
vi.mock("@/components/league-view-refused", () => ({ refuseLeagueView: async () => null }));
vi.mock("@/lib/league-pulse", () => ({
  LEAGUE_CORE_COLUMNS: "id",
  pulseLeagueCore: async () => ({
    ok: true,
    league: { id: "row", name: "League", season: 2026, metadata: {}, settings: {} },
    cached: true,
  }),
  pulseLeagueDerived: async () => {},
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({ resolveSleeperViewer: async () => null }));
vi.mock("@/lib/sleeper-handle/types", () => ({ viewerLinkUsername: () => null }));
vi.mock("@/lib/preferences", () => ({ resolveSourceSlug: async () => ({ slug: "s" }) }));
vi.mock("@/lib/league-format-resolution", () => ({ resolveLeagueContext: async () => ({}) }));
vi.mock("@/lib/league-header-data", () => ({
  loadLeagueHeaderActions: async () => ({ otherLeagues: [] }),
}));
vi.mock("@/lib/league-masthead", () => ({ leagueMastheadProps: () => ({}) }));
vi.mock("@/lib/power-pulse/playoff-defaults", () => ({ resolvePlayoffWeekStart: () => 15 }));
vi.mock("@/lib/league-schedule/data", () => ({
  resolveScheduleWeek: async () => 7,
  loadScheduleBoard: async () => ({ teams: [], chopped: false }),
  loadMatchupDetail: async () => ({
    ok: true,
    view: { home: side, away: null, week: 7, isFinal: false, resultsVisible: false },
  }),
}));

import { MatchupTable } from "@/components/league-schedule/matchup-table";
import LeagueMatchupPage from "./page";

type AnyElement = ReactElement<Record<string, unknown>>;

function find(node: ReactNode, type: unknown): AnyElement | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, type);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const element = node as AnyElement;
  if (element.type === type) return element;
  return find(element.props.children as ReactNode, type);
}

async function playoffsFor(week: number) {
  const page = (await LeagueMatchupPage({
    params: Promise.resolve({ league_id: "102", week: String(week), roster_id: "1" }),
    searchParams: Promise.resolve({}),
  })) as AnyElement;
  // The Suspense child is the async body; run it to get the tree it renders.
  const suspense = page.props.children as AnyElement;
  const body = suspense.props.children as AnyElement;
  const run = body.type as unknown as (props: unknown) => Promise<ReactNode>;
  return find(await run(body.props), MatchupTable)?.props.playoffs;
}

describe("the matchup page's playoffs value", () => {
  it("is false before the playoffs start", async () => {
    expect(await playoffsFor(14)).toBe(false);
  });

  it("is true from the first playoff week", async () => {
    expect(await playoffsFor(15)).toBe(true);
  });
});
