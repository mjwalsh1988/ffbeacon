import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({
  week: 15 as number | null,
  weekReads: 0,
  chopped: false as boolean | "failed",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/live-week", () => ({
  resolveLiveWeek: async () => {
    state.weekReads += 1;
    return state.week;
  },
}));
vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: async () => {
    if (state.chopped === "failed") throw new Error("read failed");
    return { chopped: state.chopped };
  },
}));
vi.mock("@/components/app-shell/rail-sections", () => ({ RegisterRailSections: () => null }));
vi.mock("@/lib/use-league-refresh", () => ({ useLeagueRefresh: () => ({}) }));

import { leagueMastheadProps, type MastheadLeague } from "@/lib/league-masthead";
import { jobForTab } from "./jobs";
import { leagueRailRows } from "./league-rail-sections";
import { LeagueSectionNav } from "./league-section-nav";
import type { LeagueTabId } from "./nav-items";
import { readPlayoffBracket, type BracketLeague } from "./read-playoff-bracket";

const league: BracketLeague = {
  leagueRowId: "row",
  season: 2026,
  status: "in_season",
  playoffWeekStart: 15,
  settings: { type: 2 },
};

beforeEach(() => {
  state.week = 15;
  state.weekReads = 0;
  state.chopped = false;
});

describe("readPlayoffBracket", () => {
  it("is absent before the playoff start week and present from it", async () => {
    state.week = 14;
    expect(await readPlayoffBracket(league)).toBe(false);
    state.week = 15;
    expect(await readPlayoffBracket(league)).toBe(true);
  });

  it("stays after the season, with no week read for a finished league", async () => {
    state.week = 1;
    expect(await readPlayoffBracket({ ...league, status: "complete" })).toBe(true);
    expect(state.weekReads).toBe(0);
    state.week = 19;
    expect(await readPlayoffBracket(league)).toBe(true);
  });

  it("is absent with no playoffs, before the season and for a chopped league", async () => {
    expect(await readPlayoffBracket(undefined)).toBe(false);
    expect(await readPlayoffBracket({ ...league, status: "drafting" })).toBe(false);
    const chopped = { ...league, status: "complete", settings: { type: 3 } };
    expect(await readPlayoffBracket(chopped)).toBe(false);
    // The elimination switch is off and rosters have been chopped anyway.
    state.chopped = true;
    expect(
      await readPlayoffBracket({ ...chopped, settings: { type: 3, disable_elimination: 1 } }),
    ).toBe(false);
  });

  it("answers null, not yes, when the week or the chopped read fails", async () => {
    state.week = null;
    expect(await readPlayoffBracket(league)).toBeNull();
    state.chopped = "failed";
    expect(
      await readPlayoffBracket({ ...league, settings: { type: 3, disable_elimination: 1 } }),
    ).toBeNull();
  });
});

describe("the masthead facts", () => {
  const row = (settings: Record<string, unknown>): MastheadLeague => ({
    id: "row",
    name: "A league",
    metadata: { settings },
    season: 2026,
    total_rosters: 12,
    status: "complete",
    roster_positions: [],
    scoring_settings: {},
    last_pulsed_at: null,
  });
  const context = { coverage: "none", derived: {} } as never;

  it("carries them only for a league with a playoff start week", () => {
    expect(
      leagueMastheadProps(row({ type: 2, playoff_week_start: 15 }), context, true).bracketLeague,
    ).toMatchObject({ leagueRowId: "row", season: 2026, status: "complete", playoffWeekStart: 15 });
    expect(
      leagueMastheadProps(row({ playoff_week_start: 0 }), context, true).bracketLeague,
    ).toBeUndefined();
  });
});

describe("the Playoff Brackets entry", () => {
  const nav = (currentSection: LeagueTabId, playoffBracket: boolean) =>
    renderToStaticMarkup(
      <LeagueSectionNav
        sleeperLeagueId="55"
        currentSection={currentSection}
        viewer={null}
        playoffBracket={playoffBracket}
      />,
    );

  it("joins the This Week row only once the league has a bracket", () => {
    expect(nav("matchups", false)).not.toContain("Playoff Brackets");
    expect(nav("matchups", true)).toContain(
      'href="/leagues/55/matchups?view=bracket#league-section-nav"',
    );
    expect(nav("lineups", true)).toContain('href="/leagues/55/matchups?view=bracket"');
    expect(jobForTab("bracket")).toBe("week");
  });

  it("is the one marked current on the bracket view", () => {
    const html = nav("bracket", true);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="page"[^>]*>Playoff Brackets</);
  });

  it("is in the menu under This Week too, carrying the username", () => {
    const week = (playoffBracket: boolean) =>
      leagueRailRows({
        sleeperLeagueId: "55",
        viewer: { source: "url", username: "dana" } as never,
        jobs: true,
        guest: false,
        playoffBracket,
      }).find((r) => r.id === "league-job-week")!.children!;
    expect(week(false).map((c) => c.label)).toEqual(["Matchups", "Lineups"]);
    expect(week(true).at(-1)).toMatchObject({
      label: "Playoff Brackets",
      href: "/leagues/55/matchups?view=bracket&username=dana",
    });
  });
});
