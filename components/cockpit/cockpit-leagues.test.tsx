import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/tools/league-pulse/league-results", () => ({
  LeagueResults: (props: Record<string, unknown>) => (
    <div data-stub="league-results">{JSON.stringify(props)}</div>
  ),
}));

// Records what it was given and draws nothing, so the table is alone in the html.
const refreshOutcomes = vi.hoisted(() => [] as string[]);
vi.mock("@/components/league-list-refresh", () => ({
  LeagueListRefresh: ({ outcome }: { outcome: string }) => {
    refreshOutcomes.push(outcome);
    return null;
  },
}));

vi.mock("@/components/sleeper-handle/identity-card", () => ({
  SleeperIdentityCard: ({
    children,
    ...props
  }: {
    children?: React.ReactNode;
  } & Record<string, unknown>) => (
    <div data-stub="identity-card">
      {JSON.stringify(props)}
      {children}
    </div>
  ),
}));

vi.mock("@/components/sleeper-handle/save-handle-form", () => ({
  SaveHandleForm: (props: Record<string, unknown>) => (
    <div data-stub="save-handle-form">{JSON.stringify(props)}</div>
  ),
}));

const layout = vi.hoisted(() => ({
  cockpit: {} as Record<string, boolean>,
}));

vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({ cockpit: layout.cockpit }),
}));

vi.mock("@/lib/season-schedule", () => ({
  loadSeasonScheduleCached: vi.fn(async () => ({
    kickoffs: {},
    weeksCovered: [],
  })),
}));

const LIMIT = { firstSave: false, nextChangeAt: "2027-01-22T15:00:00.000Z" };
const limitRead = vi.hoisted(() => vi.fn());
vi.mock("@/lib/sleeper-handle/limit", () => ({ loadSleeperSaveLimit: limitRead }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  signedInUserId: async () => "user-1",
  loadSavedSleeperHandle: vi.fn(),
  ensureSleeperUserId: vi.fn(),
}));
beforeEach(() => {
  refreshOutcomes.length = 0;
  limitRead.mockReset().mockImplementation(async (id: string) => (id === "user-1" ? LIMIT : null));
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

import type { MemberLeagues } from "@/lib/cockpit/member-leagues";
import { loadSeasonScheduleCached } from "@/lib/season-schedule";
import { CockpitLeagues } from "./cockpit-leagues";
import { CockpitLeagueCount } from "./cockpit-league-count";
import { CockpitLeagueArea } from "./cockpit-league-area";
import {
  COCKPIT_SAVED_LINE,
  COCKPIT_SAVE_HEADING_ID,
} from "@/lib/cockpit/member-home";

const handle = {
  username: "beacon",
  sleeperUserId: "111",
  displayName: "Beacon",
  avatar: null,
  verifiedAt: null,
};

const league = {
  league_id: "900",
  name: "Dynasty One",
  season: "2026",
  sport: "nfl",
  status: "in_season",
  total_rosters: 12,
};

function result(over: Partial<MemberLeagues> = {}): MemberLeagues {
  return {
    handle,
    sleeperUserId: "111",
    handleLookupFailed: false,
    season: "2026",
    leagues: [league],
    leaguesFailed: false,
    teamStatuses: {},
    teamStatusesFailed: false,
    sourceSlug: "source-a",
    bulkSync: { marker: "bulk" },
    exposure: {},
    ...over,
  } as unknown as MemberLeagues;
}

async function leaguesHtml(value: MemberLeagues | null): Promise<string> {
  return renderToStaticMarkup(
    await CockpitLeagues({ data: Promise.resolve(value) }),
  );
}

async function countHtml(
  data: Promise<MemberLeagues | null>,
): Promise<string> {
  return renderToStaticMarkup(await CockpitLeagueCount({ data }));
}

function unescape(html: string): string {
  return html.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}

describe("CockpitLeagues", () => {
  it("shows the league table for a list, dashboard variant with Sync all and clean links", async () => {
    const html = await leaguesHtml(result());
    const props = JSON.parse(
      unescape(html).replace(/^<div[^>]*>/, "").replace(/<\/div>$/, ""),
    );
    expect(props.variant).toBe("dashboard");
    expect(props.sleeperUsername).toBeNull();
    expect(props.leagues).toEqual([league]);
    expect(props.season).toBe("2026");
    expect(props.bulkSync).toEqual({ marker: "bulk" });
    expect(props.sourceSlug).toBe("source-a");
    // in_season with no week has no phase label, so the map is empty.
    expect(props.phaseLabels).toEqual({});
    expect(html.match(/data-stub="league-results"/g)).toHaveLength(1);
  });

  it("shows one league as a list of one, with no redirect", async () => {
    const html = await leaguesHtml(result({ leagues: [league] }));
    expect(html).toContain('data-stub="league-results"');
  });

  it("hands the league table a phase label per league", async () => {
    const html = await leaguesHtml(
      result({
        leagues: [
          { ...league, league_id: "1", settings: { leg: 7 } },
          { ...league, league_id: "2", status: "drafting" },
          { ...league, league_id: "3", status: "pre_draft" },
          { ...league, league_id: "4", status: "complete" },
          { ...league, league_id: "5" },
        ],
      }),
    );
    const props = JSON.parse(
      unescape(html).replace(/^<div[^>]*>/, "").replace(/<\/div>$/, ""),
    );
    expect(props.phaseLabels).toEqual({
      "1": "Week 7",
      "2": "Drafting now",
      "3": "Draft not started",
      "4": "Season complete",
    });
  });

  describe("the week on each row", () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.mocked(loadSeasonScheduleCached).mockClear();
    });

    /** Weeks 1 to 16 of 2026, week 15 ending Monday Dec 21. */
    const fifteenth = Date.parse("2026-12-22T01:15:00Z");
    const kickoffs = Object.fromEntries(
      Array.from({ length: 16 }, (_, i) => [
        `${i + 1}|KC`,
        new Date(fifteenth + (i + 1 - 15) * 7 * 86400000).toISOString(),
      ]),
    );
    const late = result({
      leagues: [
        { ...league, settings: { leg: 15, playoff_week_start: 16 } },
      ] as unknown as MemberLeagues["leagues"],
    });
    const propsOf = (html: string) =>
      JSON.parse(
        unescape(html).replace(/^<div[^>]*>/, "").replace(/<\/div>$/, ""),
      );

    it("is the kickoff calendar's, not the league's late one", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
      vi.mocked(loadSeasonScheduleCached).mockResolvedValueOnce({
        kickoffs,
        weeksCovered: [],
      });
      const props = propsOf(await leaguesHtml(late));
      expect(props.phaseLabels).toEqual({ "900": "Week 16" });
      expect(props.playoffFlags).toEqual({ "900": true });
    });

    it("is the league's own when the schedule read fails", async () => {
      vi.mocked(loadSeasonScheduleCached).mockRejectedValueOnce(new Error("no"));
      const props = propsOf(await leaguesHtml(late));
      expect(props.leagues).toHaveLength(1);
      expect(props.phaseLabels).toEqual({ "900": "Week 15" });
    });

    it("reads the schedule once for the rows and the attention list", async () => {
      layout.cockpit = { attentionList: true };
      await leaguesHtml(result());
      layout.cockpit = {};
      expect(loadSeasonScheduleCached).toHaveBeenCalledTimes(1);
      expect(loadSeasonScheduleCached).toHaveBeenCalledWith(2026);
    });
  });

  it("hands the league table the leagues that are in their playoffs", async () => {
    const html = await leaguesHtml(
      result({
        leagues: [
          { ...league, league_id: "1", settings: { leg: 7 } },
          {
            ...league,
            league_id: "2",
            settings: { leg: 15, playoff_week_start: 15 },
          },
          { ...league, league_id: "3", status: "post_season" },
          { ...league, league_id: "4", status: "complete" },
        ],
      }),
    );
    const props = JSON.parse(
      unescape(html).replace(/^<div[^>]*>/, "").replace(/<\/div>$/, ""),
    );
    expect(props.playoffFlags).toEqual({ "2": true, "3": true });
  });

  it("shows a failed Sleeper league request as a retry, never an empty list", async () => {
    const html = await leaguesHtml(result({ leagues: [], leaguesFailed: true }));
    expect(html).toContain("Sleeper did not send your league list just now.");
    expect(html).toContain(
      "That usually clears within a minute. Nothing about your leagues has changed.",
    );
    expect(html).toMatch(/<a href="\/"[^>]*>.*Try again<\/a>/);
    expect(html).not.toContain("No active leagues found");
    expect(html).not.toContain("league-results");
  });

  it("shows an empty answer in words", async () => {
    const html = await leaguesHtml(result({ leagues: [] }));
    expect(html).toContain("No active leagues found for 2026.");
    expect(html).not.toContain("Sleeper did not send");
    expect(html).not.toContain("league-results");
  });

  it("says the handle could not be confirmed, never that the account is gone, and keeps the form", async () => {
    const html = unescape(
      await leaguesHtml(
        result({
          handle: { ...handle, sleeperUserId: null },
          sleeperUserId: null,
          handleLookupFailed: true,
          leagues: [],
        }),
      ),
    );
    expect(html).toContain('data-stub="identity-card"');
    expect(html).toContain('"status":"failed"');
    expect(html).toContain(
      'We could not confirm \\"beacon\\" with Sleeper just now. If you have changed your Sleeper username, save the new one here. If not, Sleeper may be slow, so reload the page in a minute.',
    );
    // The lookup may only have timed out.
    expect(html).not.toContain("no longer has an account");
    expect(html).toContain('data-stub="save-handle-form"');
    expect(html).toContain('"defaultUsername":"beacon"');
    // A saved username is a first save already made, so the real standing is said.
    expect(html).toContain(`"limit":${JSON.stringify(LIMIT)}`);
    expect(html).not.toContain("league-results");
  });

  it("still shows the form when the standing cannot be read", async () => {
    limitRead.mockRejectedValue(new Error("down"));
    const html = unescape(await leaguesHtml(result({ handle: null, sleeperUserId: null, leagues: [] })));
    expect(html).toContain('"limit":null');
  });

  it("does not read the standing when no save form is shown", async () => {
    await leaguesHtml(result());
    expect(limitRead).not.toHaveBeenCalled();
  });

  it("shows the one-step form when nothing is saved", async () => {
    const html = unescape(
      await leaguesHtml(result({ handle: null, sleeperUserId: null, leagues: [] })),
    );
    expect(html).toContain("One step and your Signal is ready");
    expect(html).toContain('"label":"Your own Sleeper username"');
    expect(html).toContain('"submitLabel":"Save and open my Signal"');
    expect(html).toContain(`"limit":${JSON.stringify(LIMIT)}`);
    expect(html).toContain(
      "We ask once. After this, every tool opens with your leagues loaded.",
    );
    expect(html).not.toContain("league-results");
  });

  it("says the session ended, with a link back through sign in, when the session is gone", async () => {
    const html = await leaguesHtml(null);
    expect(html).toContain("Your session has ended.");
    expect(html).toMatch(/<a href="\/login\?next=%2F"[^>]*>Sign in again<\/a>/);
    expect(html).toContain("min-h-11");
    expect(html).toContain("min-w-11");
    expect(html).not.toContain("league-results");
  });

  it("shows the retry block, not the error page, when the load throws", async () => {
    const html = renderToStaticMarkup(
      await CockpitLeagues({ data: Promise.reject(new Error("boom")) }),
    );
    expect(html).toContain("Sleeper did not send your league list just now.");
    expect(html).toMatch(/<a href="\/"[^>]*>.*Try again<\/a>/);
    expect(html).not.toContain("No active leagues found");
    expect(html).not.toContain("league-results");
  });
});

describe("the refresh button on the home page", () => {
  const LAYOUTS: [string, () => Promise<MemberLeagues | null>][] = [
    ["listed", async () => result()],
    ["empty", async () => result({ leagues: [] })],
    ["failed", async () => result({ leagues: [], leaguesFailed: true })],
    ["failed", async () => Promise.reject(new Error("boom"))],
  ];

  it.each(LAYOUTS)("is there when the list is %s, always in the same place", async (outcome, load) => {
    const tree = (await CockpitLeagues({ data: load() })) as React.ReactElement<{
      children: React.ReactElement<{ outcome: string }>[];
    }>;
    // The same slot of the same fragment keeps it mounted, and so focused.
    expect(tree.props.children).toHaveLength(3);
    expect(tree.props.children[1]!.props.outcome).toBe(outcome);
  });

  it("is absent with no saved account or no session", async () => {
    await leaguesHtml(result({ handle: null, sleeperUserId: null, leagues: [] }));
    await leaguesHtml(null);
    expect(refreshOutcomes).toEqual([]);
  });
});

describe("the attention list above the league table", () => {
  /** The table alone: the whole area as it was before CK-T431. */
  const TABLE_ONLY = /^<div data-stub="league-results">[^<]*<\/div>$/;
  const nothingToSay = result({
    teamStatuses: {
      "900": { status: { label: "Contender" } },
    } as unknown as MemberLeagues["teamStatuses"],
  });

  /** One league with a standing and one with none, which is listed. */
  const oneUnchecked = result({
    leagues: [league, { ...league, league_id: "901" }],
    teamStatuses: nothingToSay.teamStatuses,
  });

  afterEach(() => {
    layout.cockpit = {};
    vi.mocked(loadSeasonScheduleCached).mockClear();
  });

  it("is absent with the switch off", async () => {
    // One league has no stored standing, so it would be listed with it on.
    const html = await leaguesHtml(oneUnchecked);
    expect(html).toMatch(TABLE_ONLY);
  });

  it("leaves the area exactly as before when on with nothing to say", async () => {
    const off = await leaguesHtml(nothingToSay);
    layout.cockpit = { attentionList: true };
    const on = await leaguesHtml(nothingToSay);
    expect(on).toBe(off);
    expect(on).toMatch(TABLE_ONLY);
  });

  it("sits above the table when a league needs the reader", async () => {
    const off = await leaguesHtml(oneUnchecked);
    layout.cockpit = { attentionList: true };
    const on = await leaguesHtml(oneUnchecked);
    expect(on).toContain("Needs your attention");
    expect(on).toContain("Not checked yet.");
    expect(on.indexOf("Needs your attention")).toBeLessThan(
      on.indexOf('data-stub="league-results"'),
    );
    expect(on).toContain(off);
    expect(loadSeasonScheduleCached).toHaveBeenCalledWith(2026);
  });

  it("lists a member with nothing synced, and not when the read failed", async () => {
    layout.cockpit = { attentionList: true };
    expect(await leaguesHtml(result())).toContain("Not checked yet.");
    expect(
      await leaguesHtml(result({ teamStatusesFailed: true })),
    ).toMatch(TABLE_ONLY);
  });

  it("is left out, not an error, when the schedule read fails", async () => {
    layout.cockpit = { attentionList: true };
    vi.mocked(loadSeasonScheduleCached).mockRejectedValueOnce(new Error("no"));
    expect(await leaguesHtml(oneUnchecked)).toMatch(TABLE_ONLY);
  });
});

describe("the league area around the list", () => {
  it("renders its children and no saved line before any save", () => {
    const html = renderToStaticMarkup(
      <CockpitLeagueArea>
        <p>inside</p>
      </CockpitLeagueArea>,
    );
    expect(html).toBe("<div><p>inside</p></div>");
    expect(html).not.toContain(COCKPIT_SAVED_LINE);
  });

  it("shares the form heading id the area watches for", async () => {
    const html = await leaguesHtml(
      result({ handle: null, sleeperUserId: null, leagues: [] }),
    );
    expect(html).toContain(`<h2 id="${COCKPIT_SAVE_HEADING_ID}"`);
    expect(html).toContain(`aria-labelledby="${COCKPIT_SAVE_HEADING_ID}"`);
  });
});

describe("CockpitLeagueCount", () => {
  it("gives the count once the list is known", async () => {
    expect(await countHtml(Promise.resolve(result()))).toBe(
      "<p>1 league this season.</p>",
    );
    expect(
      await countHtml(Promise.resolve(result({ leagues: [league, league] }))),
    ).toBe("<p>2 leagues this season.</p>");
  });

  it("renders nothing when the lookup failed, the session is gone or the load threw", async () => {
    expect(
      await countHtml(Promise.resolve(result({ leagues: [], leaguesFailed: true }))),
    ).toBe("");
    expect(await countHtml(Promise.resolve(null))).toBe("");
    expect(await countHtml(Promise.reject(new Error("boom")))).toBe("");
  });
});

describe("CockpitLeagues, what a failed read may say", () => {
  it("says the saved account could not be read, with no save form", async () => {
    const html = await leaguesHtml(result({ handle: null, sleeperUserId: null, leagues: [], handleReadFailed: true }));
    expect(html).toContain('role="alert"');
    expect(html).toContain("We could not read your saved Sleeper account right now. Reload the page.");
    expect(html).not.toContain("save-handle-form");
    expect(limitRead).not.toHaveBeenCalled();
  });

  it("points to contact only when another account holds the Sleeper account", async () => {
    const failed = { sleeperUserId: null, handleLookupFailed: true, leagues: [] };
    expect(await leaguesHtml(result(failed))).not.toContain('href="/contact"');
    const html = await leaguesHtml(result({ ...failed, handleTaken: true }));
    expect(html).toContain("If it is yours, contact us.");
    expect(html).toContain('href="/contact"');
  });
});
