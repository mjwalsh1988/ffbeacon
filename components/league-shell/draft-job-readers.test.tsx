/**
 * The Draft job in every reader of the job table, for the three states
 * (CK-T306), and the shell that hands the state to them.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { NavNode } from "@/lib/nav-types";

const state = vi.hoisted(() => ({
  pathname: "/",
  extra: [] as unknown[],
  registered: null as null | { sections: unknown[]; active: { childId: string | null } | null },
  bookmark: "",
  cockpit: { leagueJobs: true, draftTab: true },
  feature: true,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/components/app-shell/sidebar-state", () => ({
  useMobileNav: () => ({
    mobileOpen: false,
    setMobileOpen: () => {},
    menuTriggerRef: { current: null },
  }),
}));
vi.mock("@/components/app-shell/rail-sections", () => ({
  useRailSections: () => ({ extra: state.extra }),
  RegisterRailSections: (props: NonNullable<typeof state.registered>) => {
    state.registered = props;
    return null;
  },
}));
vi.mock("@/lib/use-league-refresh", () => ({
  useLeagueRefresh: () => ({ refresh: () => {}, pending: false, status: { kind: "idle" } }),
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/on-the-clock/settings", () => ({
  loadOnTheClockSettings: async () => ({ feature: { enabled: state.feature } }),
}));
vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({ cockpit: state.cockpit }),
}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: async () => true }));
vi.mock("@/components/league-breadcrumb", () => ({ LeagueBreadcrumb: () => null }));
vi.mock("@/components/league-header-actions", () => ({ LeagueHeaderActions: () => null }));
vi.mock("@/components/bookmarks/bookmark-slots", () => ({
  BookmarkToggleSlot: ({ pageLabel }: { pageLabel: string }) => {
    state.bookmark = pageLabel;
    return null;
  },
}));
vi.mock("@/components/cockpit/remember-league-slot", () => ({ RememberLeagueSlot: () => null }));
vi.mock("./masthead-team-slot", () => ({ MastheadTeamSlot: () => null }));
vi.mock("./league-masthead", () => ({
  LeagueMasthead: ({ actions }: { actions: React.ReactNode }) => <div>{actions}</div>,
}));

import { MobileTabBar } from "@/components/mobile-tab-bar";
import { registeredDraftJob } from "@/components/mobile-league-job-tabs";
import type { DraftJobState } from "./draft-job";
import { LEAGUE_JOBS, jobForLeaguePath, jobForTab, jobLinkLabel, leagueJobsFor } from "./jobs";
import { leagueRailActiveChildId, leagueRailRows } from "./league-rail-sections";
import { LeagueSectionNav } from "./league-section-nav";
import { LeagueShell } from "./league-shell";
import type { LeagueTabId } from "./nav-items";

function links(html: string) {
  return [...html.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)].map((m) => ({
    href: /href="([^"]*)"/.exec(m[1])?.[1],
    text: m[2],
    current: m[1].includes('aria-current="page"'),
  }));
}

const rows = (draft: DraftJobState, guest = false, jobs = true) =>
  leagueRailRows({ sleeperLeagueId: "55", viewer: null, jobs, guest, draft });

const sectionNav = (currentSection: LeagueTabId, draft: DraftJobState) =>
  renderToStaticMarkup(
    <LeagueSectionNav
      sleeperLeagueId="55"
      currentSection={currentSection}
      viewer={null}
      draft={draft}
    />,
  );

beforeEach(() => {
  state.pathname = "/";
  state.extra = [];
  state.registered = null;
  state.bookmark = "";
  state.cockpit = { leagueJobs: true, draftTab: true };
  state.feature = true;
});

describe("the job table by draft state", () => {
  it("none is the five jobs, job adds Draft last, recap adds a League section last", () => {
    expect(leagueJobsFor("none")).toBe(LEAGUE_JOBS);
    expect(leagueJobsFor()).toBe(LEAGUE_JOBS);
    const job = leagueJobsFor("job");
    expect(job.slice(0, 5)).toEqual(LEAGUE_JOBS);
    expect(job.slice(5).map((j) => [j.id, j.label, j.sections])).toEqual([
      ["draft", "Draft", ["draft"]],
    ]);
    const recap = leagueJobsFor("recap");
    expect(recap.map((j) => j.id)).toEqual(LEAGUE_JOBS.map((j) => j.id));
    expect(recap[3].sections).toEqual([...LEAGUE_JOBS[3].sections, "draft"]);
  });

  it("puts the Draft page in the job that links to it", () => {
    expect(jobForTab("draft", "job")).toBe("draft");
    expect(jobForTab("draft", "recap")).toBe("league");
    expect(jobForTab("draft", "none")).toBe("league");
    expect(jobForLeaguePath("/leagues/1/draft", null, "job")).toBe("draft");
    expect(jobForLeaguePath("/leagues/1/draft", null, "recap")).toBe("league");
    expect(jobForLeaguePath("/leagues/1/draft", null, "none")).toBe("league");
  });

  it("tells a guest that Draft needs a free account", () => {
    expect(jobLinkLabel(leagueJobsFor("job")[5], true)).toBe("Draft, free account");
  });
});

describe("the menu", () => {
  it("has a Draft row in the job state only", () => {
    expect(rows("job")[5]).toMatchObject({
      id: "league-job-draft",
      label: "Draft",
      href: "/leagues/55/draft",
    });
    expect(rows("recap")).toEqual(rows("none"));
    expect(rows("none")).toHaveLength(5);
  });

  it("marks Draft, or League for a recap", () => {
    expect(leagueRailActiveChildId("draft", true, "job")).toBe("league-job-draft");
    expect(leagueRailActiveChildId("draft", true, "recap")).toBe("league-job-league");
    expect(leagueRailActiveChildId("draft", true, "none")).toBe("league-job-league");
  });

  it("with the jobs switch off is the flat list in every state, Overview marked", () => {
    for (const draft of ["job", "recap", "none"] as const) {
      expect(rows(draft, false, false)).toEqual(rows("none", false, false));
      expect(leagueRailActiveChildId("draft", false, draft)).toBe("league-overview");
    }
  });
});

describe("the section row", () => {
  it("is not drawn on the Draft page in the job state or with nothing linking to it", () => {
    expect(sectionNav("draft", "job")).toBe("");
    expect(sectionNav("draft", "none")).toBe("");
  });

  it("ends the League row in Draft recap, current on the Draft page", () => {
    const onDraft = links(sectionNav("draft", "recap"));
    expect(onDraft).toHaveLength(8);
    expect(onDraft.filter((l) => l.current).map((l) => l.text)).toEqual(["Draft recap"]);
    expect(links(sectionNav("teams", "recap")).at(-1)).toEqual({
      text: "Draft recap",
      href: "/leagues/55/draft",
      current: false,
    });
  });

  it("leaves the League row alone in the job state, and other jobs in a recap", () => {
    expect(sectionNav("teams", "job")).toBe(sectionNav("teams", "none"));
    expect(sectionNav("matchups", "recap")).toBe(sectionNav("matchups", "none"));
  });
});

describe("the phone bar", () => {
  const registration = (draft: DraftJobState, id = "55") => [
    {
      id: "league-sections",
      label: "A league",
      children: leagueRailRows({
        sleeperLeagueId: id,
        viewer: null,
        jobs: true,
        guest: false,
        draft,
      }),
    } as unknown as NavNode,
  ];
  const bar = () => links(renderToStaticMarkup(<MobileTabBar leagueJobs />));

  it("reads the Draft job from this league's menu rows only", () => {
    expect(registeredDraftJob(registration("job"), "55")).toBe(true);
    expect(registeredDraftJob(registration("recap"), "55")).toBe(false);
    expect(registeredDraftJob(registration("job"), "5")).toBeNull();
    expect(registeredDraftJob([], "55")).toBeNull();
  });

  it("adds Draft last and marks it on the Draft page", () => {
    state.pathname = "/leagues/55/draft";
    state.extra = registration("job");
    expect(bar()).toHaveLength(6);
    expect(bar()[5]).toEqual({ text: "Draft", href: "/leagues/55/draft", current: true });
    expect(bar().filter((l) => l.current)).toHaveLength(1);
  });

  it("stays at five jobs for a recap, League marked on the Draft page", () => {
    state.pathname = "/leagues/55/draft";
    state.extra = registration("recap");
    expect(bar()).toHaveLength(5);
    expect(bar().filter((l) => l.current).map((l) => l.text)).toEqual(["League"]);
  });
});

describe("LeagueShell", () => {
  async function shell(activeTab: LeagueTabId, status: string, scored?: number) {
    const html = renderToStaticMarkup(
      await LeagueShell({
        sleeperLeagueId: "55",
        activeTab,
        viewer: null,
        homeHref: "/tools/league-pulse",
        crumbs: [],
        copyHref: "/leagues/55",
        copyAriaLabel: "Copy",
        otherLeagues: [],
        masthead: {
          leagueName: "A league",
          draftLeague: { status, draft_id: "9", settings: { last_scored_leg: scored } },
        } as never,
        children: null,
      }),
    );
    const children = (state.registered?.sections as NavNode[])[0].children ?? [];
    return {
      html,
      ids: children.map((c) => c.id),
      active: state.registered?.active?.childId,
      bookmark: state.bookmark,
    };
  }

  it("a drafting league: Draft in the menu and marked, no section row, the bookmark named", async () => {
    const page = await shell("draft", "drafting");
    expect(page.ids).toContain("league-job-draft");
    expect(page.active).toBe("league-job-draft");
    expect(page.html).not.toContain("<nav");
    expect(page.bookmark).toBe("A league: Draft");
  });

  it("a league with a week played: Draft recap in the League row", async () => {
    const page = await shell("draft", "in_season", 3);
    expect(page.ids).not.toContain("league-job-draft");
    expect(page.active).toBe("league-job-league");
    expect(links(page.html).at(-1)).toMatchObject({ text: "Draft recap", current: true });
    expect(page.bookmark).toBe("A league: Draft");
  });

  it("On The Clock off, or the Draft switch off: the five jobs and no Draft link", async () => {
    state.feature = false;
    const featureOff = await shell("teams", "in_season", 3);
    state.feature = true;
    state.cockpit = { leagueJobs: true, draftTab: false };
    const switchOff = await shell("teams", "in_season", 3);
    for (const page of [featureOff, switchOff]) {
      expect(page.ids).not.toContain("league-job-draft");
      expect(page.html).not.toContain("Draft");
      expect(links(page.html)).toHaveLength(7);
    }
  });

  it("league jobs off: the flat list, Overview marked on the Draft page, no section row", async () => {
    state.cockpit = { leagueJobs: false, draftTab: true };
    const page = await shell("draft", "drafting");
    expect(page.ids).toHaveLength(12);
    expect(page.ids).not.toContain("league-draft");
    expect(page.active).toBe("league-overview");
    expect(page.html).not.toContain("<nav");
  });
});
