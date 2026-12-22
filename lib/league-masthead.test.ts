/**
 * Characterization for merge M8 (cockpit spec Part 5, CK-T202): every league
 * page builds its masthead through leagueMastheadProps.
 *
 * Ten league pages assembled the masthead by hand before the merge. The four
 * shapes those hand-built copies took are written out below, exactly as the
 * pages had them, and the helper is compared with each over the same inputs.
 * The helper must give the same answer for every field, with three exceptions
 * the owner decided on 2026-12-21:
 *
 *   1. A missing source or format reads "Not available" where seven pages
 *      wrote "N/A". The masthead never paints either when coverage is "none"
 *      (pinned at the bottom), so no reader sees this one.
 *   2. The last update reads through lib/datetime ("just now", "yesterday")
 *      where eight pages had a private formatter ("12 seconds ago",
 *      "1 day ago").
 *   3. A league never updated reads "never" on every page, where Lineups had
 *      no fallback and read "n/a".
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LeagueMasthead, type LeagueMastheadProps } from "@/components/league-shell";
import { formatRelative } from "@/lib/datetime";
import {
  describeDerived,
  type LeagueContext,
  type LeagueContextEmpty,
} from "@/lib/league-format-resolution";
import { buildLeagueFormatTags, buildLeagueScoringTags } from "@/lib/league-format-tags";
import { leagueMastheadProps, type MastheadLeague } from "@/lib/league-masthead";

const NOW = Date.parse("2026-12-21T18:00:00.000Z");

/** The private formatter eight pages carried, copied as it was. */
function pageFormatRelative(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const secs = Math.round(diffMs / 1000);
  if (secs < 60) return `${secs} seconds ago`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/**
 * The four hand-built shapes, by which relative time and which placeholder
 * each used:
 *   local-na       overview, positional-war, power-pulse, trade-ideas,
 *                  transactions
 *   local-words    matchups, matchups/[week]/[roster_id]
 *   site-na        decisions, teams/[roster_id]
 *   site-words     lineups (and no "never" fallback)
 */
type Shape = "local-na" | "local-words" | "site-na" | "site-words";
const SHAPES: Shape[] = ["local-na", "local-words", "site-na", "site-words"];

function handBuilt(
  shape: Shape,
  league: MastheadLeague,
  context: LeagueContext | LeagueContextEmpty,
  cached: boolean,
): LeagueMastheadProps {
  const sleeperLeague = league.metadata as { avatar?: string | null };
  const coverageOk = context.coverage !== "none";
  const placeholder = shape === "local-na" || shape === "site-na" ? "N/A" : "Not available";
  const lastPulsed = league.last_pulsed_at ? new Date(league.last_pulsed_at) : null;
  const lastUpdatedLabel =
    shape === "local-na" || shape === "local-words"
      ? lastPulsed
        ? pageFormatRelative(lastPulsed)
        : "never"
      : shape === "site-na"
        ? league.last_pulsed_at
          ? formatRelative(league.last_pulsed_at)
          : "never"
        : formatRelative(league.last_pulsed_at);
  return {
    leagueName: league.name,
    avatarId: sleeperLeague.avatar ?? null,
    season: league.season ?? null,
    teamCount: league.total_rosters ?? null,
    status: league.status ?? null,
    formatTags: buildLeagueFormatTags({
      rosterPositions: league.roster_positions,
      scoringSettings: league.scoring_settings,
      teamCount: league.total_rosters,
    }),
    scoringTags: buildLeagueScoringTags(league.scoring_settings),
    lastUpdatedLabel,
    cached,
    coverage: context.coverage,
    sourceDisplay: coverageOk ? context.sourceDisplay : placeholder,
    formatDisplay: coverageOk ? context.formatDisplay : placeholder,
    derivedLabel: describeDerived(context.derived),
    fallbackDisplay:
      context.coverage === "fallback" ? (context.fallback?.derivedDisplay ?? null) : null,
    pickSourceDisplay:
      coverageOk && context.pickSource && context.pickSource.slug !== context.sourceSlug
        ? context.pickSource.display
        : null,
  };
}

const DERIVED = {
  league_type: "dynasty",
  scoring_type: "ppr",
  is_superflex: true,
  is_tep: false,
} as const;

function league(over: Partial<MastheadLeague> = {}): MastheadLeague {
  return {
    name: "Price Check Army",
    metadata: { avatar: "abc123", settings: { type: 2 } },
    season: "2026",
    total_rosters: 12,
    status: "in_season",
    roster_positions: ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "SUPER_FLEX", "BN", "BN"],
    scoring_settings: { rec: 1, pass_td: 4 },
    last_pulsed_at: new Date(NOW - 5 * 60_000).toISOString(),
    ...over,
  };
}

function exact(over: Partial<LeagueContext> = {}): LeagueContext {
  return {
    formatSlug: "dynasty-sf-ppr",
    formatDisplay: "Dynasty Superflex PPR",
    formatConfigId: "00000000-0000-0000-0000-000000000001",
    sourceSlug: "ffbeacon",
    sourceDisplay: "FF Beacon",
    coverage: "exact",
    fallback: null,
    derived: DERIVED,
    pickSource: null,
    ...over,
  };
}

const NONE: LeagueContextEmpty = {
  formatSlug: null,
  formatConfigId: null,
  sourceSlug: "ffbeacon",
  sourceDisplay: "FF Beacon",
  coverage: "none",
  derived: DERIVED,
};

const CONTEXTS: Array<[string, LeagueContext | LeagueContextEmpty]> = [
  ["an exact format", exact()],
  [
    "a fallback format",
    exact({
      coverage: "fallback",
      fallback: { derivedSlug: "dynasty-sf-tep", derivedDisplay: "Dynasty Superflex TEP" },
    }),
  ],
  ["a fallback with no fallback row", exact({ coverage: "fallback", fallback: null })],
  ["picks from another source", exact({ pickSource: { slug: "ktc", display: "KeepTradeCut" } })],
  ["picks from the same source", exact({ pickSource: { slug: "ffbeacon", display: "FF Beacon" } })],
  ["no coverage", NONE],
];

const LEAGUES: Array<[string, MastheadLeague]> = [
  ["a league updated five minutes ago", league()],
  ["a league never updated", league({ last_pulsed_at: null })],
  [
    "a league with no avatar, season, team count or status",
    league({ metadata: {}, season: null, total_rosters: null, status: null }),
  ],
  ["a league with no metadata at all", league({ metadata: null })],
];

/** The three fields the owner's decision lets differ. */
const DECIDED = ["lastUpdatedLabel", "sourceDisplay", "formatDisplay"] as const;

function withoutDecided(props: LeagueMastheadProps): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...props };
  for (const key of DECIDED) delete rest[key];
  return rest;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("leagueMastheadProps against the hand-built mastheads", () => {
  for (const shape of SHAPES) {
    for (const [leagueName, row] of LEAGUES) {
      for (const [contextName, context] of CONTEXTS) {
        // A league row with no metadata object could not reach the hand-built
        // pages: they read `.avatar` off it directly. The helper guards it.
        if (row.metadata === null) continue;
        for (const cached of [true, false]) {
          it(`${shape}: ${leagueName}, ${contextName}, cached ${cached}: every other field is the same`, () => {
            const before = handBuilt(shape, row, context, cached);
            const after = leagueMastheadProps(row, context, cached);
            expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
            expect(withoutDecided(after)).toEqual(withoutDecided(before));
          });
        }
      }
    }
  }

  it("a league row with no metadata gives a null avatar and does not throw", () => {
    expect(leagueMastheadProps(league({ metadata: null }), exact(), true).avatarId).toBeNull();
  });

  it("an avatar that is not a string is treated as none", () => {
    expect(
      leagueMastheadProps(league({ metadata: { avatar: 7 } }), exact(), true).avatarId,
    ).toBeNull();
  });
});

describe("teamSlotLeague", () => {
  it("is set from the row id, season and settings type when the row has an id", () => {
    const props = leagueMastheadProps(league({ id: "row-9" }), exact(), true);
    expect(props.teamSlotLeague).toEqual({ leagueRowId: "row-9", season: "2026", leagueType: 2 });
  });

  it("is absent when the row has no id or an empty one", () => {
    expect("teamSlotLeague" in leagueMastheadProps(league(), exact(), true)).toBe(false);
    expect(leagueMastheadProps(league({ id: "" }), exact(), true).teamSlotLeague).toBeUndefined();
  });

  it("reads type 0 when the settings carry none", () => {
    const props = leagueMastheadProps(league({ id: "r", metadata: {} }), exact(), true);
    expect(props.teamSlotLeague?.leagueType).toBe(0);
  });
});

describe("the source and format placeholders (decision 1)", () => {
  it("are the source's and the format's own names whenever there is coverage, as on every page", () => {
    for (const shape of SHAPES) {
      for (const [, context] of CONTEXTS) {
        if (context.coverage === "none") continue;
        const before = handBuilt(shape, league(), context, true);
        const after = leagueMastheadProps(league(), context, true);
        expect(after.sourceDisplay).toBe(before.sourceDisplay);
        expect(after.formatDisplay).toBe(before.formatDisplay);
      }
    }
  });

  it("read Not available with no coverage, where seven pages wrote N/A", () => {
    const after = leagueMastheadProps(league(), NONE, true);
    expect(after.sourceDisplay).toBe("Not available");
    expect(after.formatDisplay).toBe("Not available");
    expect(handBuilt("local-na", league(), NONE, true).sourceDisplay).toBe("N/A");
    expect(handBuilt("site-na", league(), NONE, true).formatDisplay).toBe("N/A");
    expect(handBuilt("local-words", league(), NONE, true).sourceDisplay).toBe("Not available");
    expect(handBuilt("site-words", league(), NONE, true).formatDisplay).toBe("Not available");
  });
});

describe("the last update label (decisions 2 and 3)", () => {
  const ago = (ms: number) => league({ last_pulsed_at: new Date(NOW - ms).toISOString() });
  const SECOND = 1000;
  const MINUTE = 60 * SECOND;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  // [age, what the private page formatter said, what every page says now]
  const ROWS: Array<[string, number, string, string]> = [
    ["12 seconds", 12 * SECOND, "12 seconds ago", "just now"],
    ["0 seconds", 0, "0 seconds ago", "just now"],
    ["59 seconds", 59 * SECOND, "59 seconds ago", "just now"],
    ["1 minute", MINUTE, "1 minute ago", "1 minute ago"],
    ["5 minutes", 5 * MINUTE, "5 minutes ago", "5 minutes ago"],
    ["45 minutes", 45 * MINUTE, "45 minutes ago", "45 minutes ago"],
    ["1 hour", HOUR, "1 hour ago", "1 hour ago"],
    ["3 hours", 3 * HOUR, "3 hours ago", "3 hours ago"],
    ["23 hours", 23 * HOUR, "23 hours ago", "23 hours ago"],
    ["1 day", DAY, "1 day ago", "yesterday"],
    ["2 days", 2 * DAY, "2 days ago", "2 days ago"],
    ["9 days", 9 * DAY, "9 days ago", "9 days ago"],
  ];

  for (const [name, age, pageSaid, nowSays] of ROWS) {
    it(`${name}: the page formatter said "${pageSaid}", the helper says "${nowSays}"`, () => {
      const row = ago(age);
      expect(handBuilt("local-na", row, exact(), true).lastUpdatedLabel).toBe(pageSaid);
      expect(handBuilt("local-words", row, exact(), true).lastUpdatedLabel).toBe(pageSaid);
      expect(leagueMastheadProps(row, exact(), true).lastUpdatedLabel).toBe(nowSays);
      // Decisions, Team and Lineups already read through lib/datetime.
      expect(handBuilt("site-na", row, exact(), true).lastUpdatedLabel).toBe(nowSays);
      expect(handBuilt("site-words", row, exact(), true).lastUpdatedLabel).toBe(nowSays);
    });
  }

  it("a league never updated reads never, where Lineups read n/a", () => {
    const row = league({ last_pulsed_at: null });
    expect(leagueMastheadProps(row, exact(), true).lastUpdatedLabel).toBe("never");
    expect(handBuilt("local-na", row, exact(), true).lastUpdatedLabel).toBe("never");
    expect(handBuilt("local-words", row, exact(), true).lastUpdatedLabel).toBe("never");
    expect(handBuilt("site-na", row, exact(), true).lastUpdatedLabel).toBe("never");
    expect(handBuilt("site-words", row, exact(), true).lastUpdatedLabel).toBe("n/a");
  });
});

describe("what the masthead paints", () => {
  const render = (props: LeagueMastheadProps) =>
    renderToStaticMarkup(createElement(LeagueMasthead, props));

  it("never paints the source or format placeholder when there is no coverage", () => {
    const withWords = render(leagueMastheadProps(league(), NONE, true));
    const withLetters = render(handBuilt("local-na", { ...league() }, NONE, true));
    expect(withWords).not.toContain("Not available");
    expect(withLetters).not.toContain("N/A");
    // With the same last update label, the two mastheads are the same markup,
    // so decision 1 changes nothing a reader meets.
    const label = "5 minutes ago";
    expect(render({ ...leagueMastheadProps(league(), NONE, true), lastUpdatedLabel: label })).toBe(
      render({ ...handBuilt("local-na", league(), NONE, true), lastUpdatedLabel: label }),
    );
  });

  it("paints the last update label once, after the words Last updated", () => {
    const markup = render(leagueMastheadProps(league(), exact(), true));
    expect(markup).toContain("Last updated 5 minutes ago");
    expect(markup.split("5 minutes ago")).toHaveLength(2);
  });
});

describe("every league page builds its masthead through the helper", () => {
  /** Every page.tsx under app/leagues/[league_id]. */
  function leaguePages(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return leaguePages(full);
      return entry.name === "page.tsx" ? [full] : [];
    });
  }

  const pages = leaguePages(join(process.cwd(), "app", "leagues", "[league_id]"));

  it("finds all fifteen pages", () => {
    // Fourteen since the Waivers route (CK-T231) joined the thirteen, fifteen
    // since the Draft route (CK-T305).
    expect(pages.length).toBe(15);
  });

  for (const page of pages) {
    const name = page.slice(page.indexOf("[league_id]"));
    const source = readFileSync(page, "utf8");

    it(`${name} calls leagueMastheadProps`, () => {
      expect(source).toContain("leagueMastheadProps(");
    });

    it(`${name} has no private relative-time formatter`, () => {
      expect(source).not.toContain("function formatRelative(");
    });

    it(`${name} does not set the last updated label by hand`, () => {
      expect(source).not.toContain("lastUpdatedLabel:");
    });
  }
});
