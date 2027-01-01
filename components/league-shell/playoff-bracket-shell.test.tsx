/** LeagueShell on the bracket view, with and without the entry. */

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rail = vi.hoisted(() => ({ props: null as unknown }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({ cockpit: { leagueJobs: true } }),
}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: async () => true }));
vi.mock("./read-draft-job", () => ({ readDraftJobState: async () => "none" }));
vi.mock("./read-plus-mark", () => ({ readPlusMark: async () => ({ paywallOn: false }) }));
vi.mock("@/components/app-shell/rail-sections", () => ({
  RegisterRailSections: (props: unknown) => {
    rail.props = props;
    return null;
  },
}));
vi.mock("@/lib/use-league-refresh", () => ({
  useLeagueRefresh: () => ({ pending: false, status: { kind: "idle" } }),
}));
vi.mock("@/components/league-breadcrumb", () => ({ LeagueBreadcrumb: () => null }));
vi.mock("@/components/league-header-actions", () => ({ LeagueHeaderActions: () => null }));
vi.mock("@/components/bookmarks/bookmark-slots", () => ({ BookmarkToggleSlot: () => null }));
vi.mock("@/components/cockpit/remember-league-slot", () => ({ RememberLeagueSlot: () => null }));
vi.mock("@/components/membership/league-plus-slot", () => ({ LeaguePlusSlot: () => null }));
vi.mock("./masthead-team-slot", () => ({ MastheadTeamSlot: () => null }));
vi.mock("./league-masthead", () => ({ LeagueMasthead: () => null }));

import { leagueSectionRowId } from "./league-rail-sections";
import { LeagueShell } from "./league-shell";

const bracketLeague = {
  leagueRowId: "row",
  season: 2026,
  status: "complete",
  playoffWeekStart: 15,
  settings: { type: 2 },
};

async function draw(entry: boolean) {
  const html = renderToStaticMarkup(
    await LeagueShell({
      sleeperLeagueId: "55",
      activeTab: "matchups",
      activeSection: "bracket",
      viewer: null,
      homeHref: "/",
      crumbs: [],
      copyHref: null,
      copyAriaLabel: "Copy link",
      otherLeagues: [],
      masthead: { leagueName: "League", ...(entry ? { bracketLeague } : {}) } as never,
      noOffer: true,
      children: null,
    }),
  );
  const current = /aria-current="page"[^>]*>([^<]*)</.exec(html)?.[1];
  return { html, current, rail: JSON.stringify(rail.props), props: rail.props };
}

const grandchild = (props: unknown) =>
  (props as { active: { grandchildId: string | null } }).active.grandchildId;

beforeEach(() => {
  rail.props = null;
});

describe("LeagueShell on the bracket view", () => {
  it("marks Playoff Brackets in the row and the rail when the league has one", async () => {
    const shown = await draw(true);
    expect(shown.current).toBe("Playoff Brackets");
    expect(shown.rail).toContain("Playoff Brackets");
    expect(grandchild(shown.props)).toBe(leagueSectionRowId("bracket"));
  });

  it("stays under Matchups when there is no entry to mark", async () => {
    const hidden = await draw(false);
    expect(hidden.current).toBe("Matchups");
    expect(hidden.html).not.toContain("Playoff Brackets");
    expect(hidden.rail).not.toContain("Playoff Brackets");
    expect(grandchild(hidden.props)).toBe(leagueSectionRowId("matchups"));
  });
});
