import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * Pins what the league table renders, for both variants, as static markup.
 *
 * Committed BEFORE the phase tag prop was added (CK-T133), passing against the
 * component as it was. The snapshots must keep passing unchanged: with no
 * phase prop the public and dashboard output is exactly what it was.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import type { SleeperLeague } from "@/lib/sleeper";
import { IDLE_BULK_SYNC_STATE } from "@/lib/league-bulk-sync-types";
import { LeagueResults } from "./league-results";

const leagues: SleeperLeague[] = [
  {
    league_id: "101",
    name: "Dynasty In Season",
    season: "2026",
    sport: "nfl",
    status: "in_season",
    total_rosters: 12,
    settings: { leg: 7, type: 2 },
  },
  {
    league_id: "102",
    name: "Redraft Drafting",
    season: "2026",
    sport: "nfl",
    status: "drafting",
    total_rosters: 10,
    settings: { type: 0 },
  },
  {
    league_id: "103",
    name: "Keeper Pre Draft",
    season: "2026",
    sport: "nfl",
    status: "pre_draft",
    total_rosters: 14,
    settings: { type: 1 },
  },
  {
    league_id: "104",
    name: "Finished League",
    season: "2026",
    sport: "nfl",
    status: "complete",
    total_rosters: 8,
  },
  {
    league_id: "105",
    name: "Playoff League",
    season: "2026",
    sport: "nfl",
    status: "post_season",
    total_rosters: 12,
    settings: { leg: 16 },
  },
  {
    league_id: "106",
    name: "Odd Status League",
    season: "2026",
    sport: "nfl",
    status: "something_else",
    total_rosters: 12,
  },
];

describe("LeagueResults without a phase prop", () => {
  it("renders the public variant as it always has", () => {
    const html = renderToStaticMarkup(
      <LeagueResults leagues={leagues} season="2026" sleeperUsername="beacon" />,
    );
    expect(html).toContain("Dynasty In Season");
    expect(html).toContain("In Season");
    expect(html).toMatchSnapshot();
  });

  it("renders the dashboard variant as it always has", () => {
    const html = renderToStaticMarkup(
      <LeagueResults
        variant="dashboard"
        leagues={leagues}
        season="2026"
        sleeperUsername="beacon"
        bulkSync={IDLE_BULK_SYNC_STATE}
      />,
    );
    expect(html).toContain("Dynasty In Season");
    expect(html).toContain("In Season");
    expect(html).toMatchSnapshot();
  });

  it("renders the dashboard variant with clean links as it always has", () => {
    const html = renderToStaticMarkup(
      <LeagueResults
        variant="dashboard"
        leagues={leagues}
        season="2026"
        sleeperUsername={null}
        bulkSync={IDLE_BULK_SYNC_STATE}
      />,
    );
    expect(html).toMatchSnapshot();
  });
});

const phaseLabels = {
  "101": "Week 7",
  "102": "Drafting now",
  "103": "Draft not started",
  "104": "Season complete",
  // 105 has no entry and 106 has a null one: both keep the Sleeper status.
  "106": null,
};

function count(html: string, needle: string): number {
  return html.split(needle).length - 1;
}

describe("LeagueResults with a phase prop", () => {
  const publicBefore = renderToStaticMarkup(
    <LeagueResults leagues={leagues} season="2026" sleeperUsername="beacon" />,
  );
  const publicAfter = renderToStaticMarkup(
    <LeagueResults
      leagues={leagues}
      season="2026"
      sleeperUsername="beacon"
      phaseLabels={phaseLabels}
    />,
  );
  const dashboardBefore = renderToStaticMarkup(
    <LeagueResults
      variant="dashboard"
      leagues={leagues}
      season="2026"
      sleeperUsername={null}
      bulkSync={IDLE_BULK_SYNC_STATE}
    />,
  );
  const dashboardAfter = renderToStaticMarkup(
    <LeagueResults
      variant="dashboard"
      leagues={leagues}
      season="2026"
      sleeperUsername={null}
      bulkSync={IDLE_BULK_SYNC_STATE}
      phaseLabels={phaseLabels}
    />,
  );

  it("is the same markup with an empty phase map as with none", () => {
    expect(
      renderToStaticMarkup(
        <LeagueResults
          leagues={leagues}
          season="2026"
          sleeperUsername="beacon"
          phaseLabels={{}}
        />,
      ),
    ).toBe(publicBefore);
  });

  it("shows the phase label as the status tag text, tone unchanged", () => {
    for (const html of [publicAfter, dashboardAfter]) {
      expect(html).toContain('<span class="ss-tag ss-tag-ink">Week 7</span>');
      expect(html).toContain(
        '<span class="ss-tag ss-tag-lamp">Drafting now</span>',
      );
      expect(html).toContain(
        '<span class="ss-tag ss-tag-dashed">Draft not started</span>',
      );
      expect(html).toContain('<span class="ss-tag ">Season complete</span>');
    }
  });

  it("replaces the Sleeper status words on those rows everywhere they were", () => {
    for (const [before, after] of [
      [publicBefore, publicAfter],
      [dashboardBefore, dashboardAfter],
    ]) {
      // "In Season" is also part of the first league's name, so what is
      // counted is the status words on their own: once the label is in, the
      // only "In Season" left on the page is the name.
      expect(count(before, "In Season")).toBeGreaterThan(
        count(before, "Dynasty In Season"),
      );
      expect(count(after, "In Season")).toBe(count(after, "Dynasty In Season"));
      expect(count(after, "Dynasty In Season")).toBe(
        count(before, "Dynasty In Season"),
      );
      expect(count(after, "Week 7")).toBe(
        count(before, "In Season") - count(before, "Dynasty In Season"),
      );
      expect(count(after, ", Week 7, ")).toBe(count(before, ", In Season, "));
      expect(count(after, ", Drafting now, ")).toBe(
        count(before, ", Drafting, "),
      );
      expect(count(after, ", Draft not started, ")).toBe(
        count(before, ", Pre Draft, "),
      );
      expect(count(after, ", Season complete, ")).toBe(
        count(before, ", Complete, "),
      );
    }
  });

  it("puts the phase words in the accessible name of the phone rows", () => {
    expect(publicAfter).toContain(
      "Open details for Dynasty In Season, Week 7, 12 teams",
    );
    expect(dashboardAfter).toContain(
      "Open details for Dynasty In Season, Week 7, 12 teams",
    );
    expect(dashboardAfter).toContain(
      "Open details for Redraft Drafting, Drafting now, 10 teams",
    );
  });

  it("keeps the Sleeper status tag on a league with no label or a null one", () => {
    for (const html of [publicAfter, dashboardAfter]) {
      expect(html).toContain(
        '<span class="ss-tag ss-tag-wash">Playoffs</span>',
      );
      expect(html).toContain(
        '<span class="ss-tag ss-tag-dotted">Something Else</span>',
      );
      expect(html).toContain("Open details for Playoff League, Playoffs, ");
    }
  });
});

describe("LeagueResults with a playoff flag", () => {
  const flags = { "101": true, "104": true, "106": true };
  const render = (variant: "public" | "dashboard") =>
    renderToStaticMarkup(
      <LeagueResults
        variant={variant}
        leagues={leagues}
        season="2026"
        sleeperUsername={variant === "public" ? "beacon" : null}
        bulkSync={variant === "dashboard" ? IDLE_BULK_SYNC_STATE : undefined}
        phaseLabels={phaseLabels}
        playoffFlags={flags}
      />,
    );

  it("keeps the week tag and adds a separate Playoffs flag after it", () => {
    for (const variant of ["public", "dashboard"] as const) {
      const html = render(variant);
      expect(html).toContain(
        '<span class="ss-tag ss-tag-ink">Week 7</span><span class="ss-tag ss-tag-lamp">Playoffs</span>',
      );
    }
  });

  it("puts Playoffs in the accessible name of the phone rows", () => {
    for (const variant of ["public", "dashboard"] as const) {
      expect(render(variant)).toContain(
        "Open details for Dynasty In Season, Week 7, Playoffs, 12 teams",
      );
    }
  });

  it("does not repeat Playoffs on a league whose status already says it", () => {
    const html = render("dashboard");
    expect(html).not.toContain("Playoffs</span><span");
    expect(html).toContain("Open details for Playoff League, Playoffs, ");
  });

  it("is the same markup with no flags as with an empty map", () => {
    const none = renderToStaticMarkup(
      <LeagueResults
        leagues={leagues}
        season="2026"
        sleeperUsername="beacon"
        phaseLabels={phaseLabels}
      />,
    );
    const empty = renderToStaticMarkup(
      <LeagueResults
        leagues={leagues}
        season="2026"
        sleeperUsername="beacon"
        phaseLabels={phaseLabels}
        playoffFlags={{}}
      />,
    );
    expect(empty).toBe(none);
  });
});

describe("LeagueResults table link to a draft room", () => {
  const render = (draftJobLeagueIds: string[]) =>
    renderToStaticMarkup(
      <LeagueResults
        variant="dashboard"
        leagues={leagues}
        season="2026"
        sleeperUsername={null}
        bulkSync={IDLE_BULK_SYNC_STATE}
        phaseLinks
        draftJobLeagueIds={draftJobLeagueIds}
      />,
    );

  it("names the draft room on a row whose Draft job shows, and no other row", () => {
    const html = render(["102"]);
    expect(html).toContain('aria-label="Open Redraft Drafting draft room"');
    expect(html).not.toContain("Open Redraft Drafting deep view");
    expect(html).toContain('aria-label="Open Keeper Pre Draft deep view"');
  });

  it("keeps the deep view name without the Draft job", () => {
    const html = render([]);
    expect(html).toContain('aria-label="Open Redraft Drafting deep view"');
    expect(html).not.toContain("draft room");
  });
});

describe("LeagueResults with a standing state", () => {
  const chopped = {
  sleeperLeagueId: "101",
  sleeperRosterId: 1,
  status: null,
  state: { kind: "chopped" as const, week: 12 },
  projectedSeed: null,
  rankedTeamCount: null,
  valueRank: null,
  totalValue: null,
  valueIsExact: false,
};
  const one = leagues.slice(0, 1);
  const render = (variant: "public" | "dashboard", props: Record<string, unknown>) =>
    renderToStaticMarkup(
      <LeagueResults variant={variant} leagues={one} season="2026" sleeperUsername={null} {...props} />,
    );

  it("says the state, with no Sync button and no talk of one", () => {
    for (const variant of ["public", "dashboard"] as const) {
      const html = render(variant, { teamStatuses: { "101": chopped } });
      expect(html).toContain("Chopped in week 12</span>");
      expect(html).toContain('aria-label="Chopped in week 12. Your team was chopped');
      expect(html).not.toContain("Use the Sync button");
      expect(html).not.toContain("Sync Dynasty In Season");
    }
  });

  it("keeps the Sync button where a sync can help", () => {
    for (const [kind, label] of [
      ["no-projection", "Not calculated yet"],
      ["no-team", "No team in this league"],
    ] as const) {
      for (const variant of ["public", "dashboard"] as const) {
        const html = render(variant, {
          teamStatuses: { "101": { ...chopped, state: { kind } } },
        });
        expect(html).toContain(`${label}</span>`);
        expect(html).toContain("Sync Dynasty In Season");
      }
    }
  });

  it("says the standing is unavailable after a failed read", () => {
    const html = render("public", { teamStatusesFailed: true });
    expect(html).toContain("Standing unavailable</span>");
    expect(html).not.toContain("Use the Sync button");
    expect(html).not.toContain("Sync Dynasty In Season");
  });

  it("still offers Sync for a league never synced", () => {
    const html = render("public", {});
    expect(html).toContain("Not yet synced</span>");
    expect(html).toContain("Use the Sync button");
    expect(html).toContain("Sync Dynasty In Season");
  });
});

describe("LeagueResults and Sync all", () => {
  const render = (bulkSync: typeof IDLE_BULK_SYNC_STATE | null) =>
    renderToStaticMarkup(
      <LeagueResults
        variant="dashboard"
        leagues={[leagues[0]]}
        season="2026"
        sleeperUsername={null}
        bulkSync={bulkSync}
      />,
    );

  it("marks a failed row in words and keeps a Sync button on it", () => {
    const failed = render({ ...IDLE_BULK_SYNC_STATE, requestId: "r", failed: 1, jobStatuses: { "101": "failed" } });
    expect(failed).toContain("Sync failed");
    expect(render(IDLE_BULK_SYNC_STATE)).not.toContain("Sync failed");
  });

  it("says so, with no button, when the last batch could not be read", () => {
    const html = render(null);
    expect(html).toContain("Sync all is not available because we could not check your last one.");
    expect(html).not.toContain("Sync all leagues");
  });
});

describe("LeagueResults, a tagged league Sync all did not finish", () => {
  it("says so and offers that row's Sync button", () => {
    const tagged = {
      sleeperLeagueId: "101",
      status: { key: "competitor", variant: "dynasty", label: "Contender", short: "Contend", reason: "Strong roster." },
      state: null,
      sleeperRosterId: 1,
      projectedSeed: 2,
      rankedTeamCount: 12,
      valueRank: 3,
      totalValue: 1000,
      valueIsExact: true,
    };
    const render = (jobStatuses: Record<string, "failed">) =>
      renderToStaticMarkup(
        <LeagueResults
          variant="dashboard"
          leagues={[leagues[0]]}
          season="2026"
          sleeperUsername={null}
          teamStatuses={{ "101": tagged as never }}
          bulkSync={{ ...IDLE_BULK_SYNC_STATE, requestId: "r", jobStatuses }}
        />,
      );
    const button = `Sync ${leagues[0].name} now`;
    const failed = render({ "101": "failed" });
    expect(failed).toContain("Contender");
    expect(failed).toContain("Sync failed");
    expect(failed).toContain(button);
    expect(render({})).not.toContain(button);
  });
});
