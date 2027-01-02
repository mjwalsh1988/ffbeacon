/** "Mock This League" in the masthead: who gets it, and what it is. */

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const enabled = vi.hoisted(() => vi.fn());
vi.mock("next/link", () => ({
  default: ({ prefetch, children, ...rest }: { prefetch?: boolean; href: string; children: React.ReactNode }) => (
    <a data-prefetch={String(prefetch)} {...rest}>
      {children}
    </a>
  ),
}));
const uncached = vi.hoisted(() => vi.fn());
vi.mock("@/lib/mock-draft/listed", () => ({ isMockDraftListed: enabled }));
vi.mock("@/lib/mock-draft/settings-store", () => ({ isMockDraftEnabled: uncached }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({ cockpit: { leagueJobs: false } }),
}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: async () => false }));
vi.mock("./read-draft-job", () => ({ readDraftJobState: async () => "none" }));
vi.mock("./read-plus-mark", () => ({ readPlusMark: async () => ({ paywallOn: false }) }));
vi.mock("./league-rail-sections", () => ({ LeagueRailSections: () => null }));
vi.mock("@/components/league-breadcrumb", () => ({ LeagueBreadcrumb: () => null }));
vi.mock("@/components/league-header-actions", () => ({ LeagueHeaderActions: () => null }));
vi.mock("@/components/bookmarks/bookmark-slots", () => ({ BookmarkToggleSlot: () => null }));
vi.mock("@/components/cockpit/remember-league-slot", () => ({ RememberLeagueSlot: () => null }));
vi.mock("@/components/membership/league-plus-slot", () => ({ LeaguePlusSlot: () => null }));
vi.mock("./masthead-team-slot", () => ({ MastheadTeamSlot: () => null }));

import type { LeagueMastheadProps } from "./league-masthead";
import { LeagueShell } from "./league-shell";
import type { LeagueTabId } from "./nav-items";

const masthead = (leagueType: number | null): LeagueMastheadProps => ({
  leagueName: "League",
  season: 2026,
  teamCount: 12,
  status: "in_season",
  formatTags: [{ key: "ss", label: "Start 9", tone: "format" }],
  scoringTags: [],
  lastUpdatedLabel: "today",
  cached: true,
  coverage: "exact",
  sourceDisplay: "FF Beacon",
  formatDisplay: "Dynasty PPR SF",
  derivedLabel: "Dynasty PPR Superflex",
  fallbackDisplay: null,
  pickSourceDisplay: null,
  ...(leagueType === null ? {} : { teamSlotLeague: { leagueRowId: "r", season: 2026, leagueType } }),
});

const draw = async (leagueType: number | null, activeTab: LeagueTabId = "overview") =>
  renderToStaticMarkup(
    await LeagueShell({
      sleeperLeagueId: "1312",
      activeTab,
      viewer: null,
      homeHref: "/",
      crumbs: [],
      copyHref: null,
      copyAriaLabel: "Copy link",
      otherLeagues: [],
      masthead: masthead(leagueType),
      noOffer: true,
      children: null,
    }),
  );

// Braces: a function handed back to beforeEach is run as its cleanup.
beforeEach(() => {
  enabled.mockReset().mockResolvedValue(true);
});

describe("Mock This League", () => {
  it.each(["overview", "teams", "draft"] as const)("is one named link to the setup form on the %s page", async (tab) => {
    const html = await draw(2, tab);
    const links = [...html.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)].filter((m) => m[2] === "Mock This League");
    expect(links).toHaveLength(1);
    expect(links[0]![1]).toContain('href="/mock-draft/new?league=1312"');
    expect(links[0]![1]).toContain('data-prefetch="false"');
    const help = /aria-describedby="([^"]*)"/.exec(links[0]![1]!)![1];
    expect(html).toMatch(new RegExp(`<p id="${help}"[^>]*>Practice a startup draft with this league&#x27;s settings.</p>`));
  });

  it("comes after the league facts", async () => {
    const html = await draw(2);
    expect(html.indexOf("Mock This League")).toBeGreaterThan(html.indexOf("Standard scoring."));
    expect(html.indexOf("Mock This League")).toBeLessThan(html.indexOf("Last updated"));
  });

  it.each([0, 1, 3, null])("is not on a league of type %s, and costs it no read", async (type) => {
    expect(await draw(type)).not.toContain("Mock This League");
    expect(enabled).not.toHaveBeenCalled();
  });

  it("is hidden with mock drafts off", async () => {
    // isMockDraftListed answers false for a failed read too.
    enabled.mockResolvedValue(false);
    expect(await draw(2)).not.toContain("Mock This League");
  });

  it("asks the cached switch, never the database", async () => {
    await draw(2);
    expect(enabled).toHaveBeenCalledOnce();
    expect(uncached).not.toHaveBeenCalled();
  });

  it("keeps the last updated line once, and the old layout for other leagues", async () => {
    for (const type of [2, 0]) expect((await draw(type)).split("Last updated")).toHaveLength(2);
    expect(await draw(0)).toContain("mt-6 grid gap-6 md:grid-cols-2");
    // The third column waits for a page wide enough for it.
    expect(await draw(2)).not.toMatch(/ lg:grid-cols/);
  });
});
