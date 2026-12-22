import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * LeagueBar, state by state. The stored reads are stood in for below, and
 * `reads` records which ran, so the "no bar" states can be shown to stop
 * before the reads they do not need.
 */
const state = vi.hoisted(() => ({
  switchOn: true,
  jobsOn: false,
  handle: { username: "beacon", sleeperUserId: "111" } as {
    username: string;
    sleeperUserId: string | null;
  } | null,
  league: {
    sleeperLeagueId: "1048",
    leagueRowId: "row-1",
    name: "Dynasty Degens",
    status: "in_season",
    season: 2026,
  } as Record<string, unknown> | null,
  candidates: [
    {
      sleeperRosterId: 4,
      ownerSleeperUsername: "Beacon",
      ownerSleeperUserId: "111",
      coOwnerIds: [] as string[],
    },
  ],
  reads: [] as string[],
}));

vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({
    cockpit: {
      memberHome: state.switchOn,
      leagueJobs: state.jobsOn,
      oneBuilder: (state as { builderOn?: boolean }).builderOn === true,
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ marker: "client" }),
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSavedSleeperHandle: async () => {
    state.reads.push("handle");
    return state.handle;
  },
}));
vi.mock("@/lib/cockpit/current-league", () => ({
  loadCurrentLeague: async () => {
    state.reads.push("league");
    return state.league;
  },
}));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadViewerCandidates: async (_client: unknown, leagueRowId: string) => {
    state.reads.push(`candidates:${leagueRowId}`);
    return state.candidates;
  },
}));
vi.mock("@/components/cockpit/league-bar-strip", () => ({
  LeagueBarStrip: ({ view }: { view: unknown }) => (
    <div data-stub="strip">{JSON.stringify(view)}</div>
  ),
}));

import { LeagueBar } from "./league-bar";

async function html(props: Parameters<typeof LeagueBar>[0] = {}): Promise<string> {
  return renderToStaticMarkup(await LeagueBar(props));
}

beforeEach(() => {
  state.switchOn = true;
  state.jobsOn = false;
  state.handle = { username: "beacon", sleeperUserId: "111" };
  state.league = {
    sleeperLeagueId: "1048",
    leagueRowId: "row-1",
    name: "Dynasty Degens",
    status: "in_season",
    season: 2026,
  };
  state.candidates = [
    {
      sleeperRosterId: 4,
      ownerSleeperUsername: "Beacon",
      ownerSleeperUserId: "111",
      coOwnerIds: [],
    },
  ];
  state.reads.length = 0;
});

describe("LeagueBar", () => {
  it("shows the league for a member whose stored roster is in it", async () => {
    const out = await html();
    expect(out).toContain('data-stub="strip"');
    expect(out).toContain("Dynasty Degens");
    expect(state.reads).toEqual(["handle", "league", "candidates:row-1"]);
  });

  it("shows the league for a co-owner", async () => {
    state.candidates = [
      {
        sleeperRosterId: 4,
        ownerSleeperUsername: "Other",
        ownerSleeperUserId: "222",
        coOwnerIds: ["111"],
      },
    ];
    expect(await html()).toContain('data-stub="strip"');
  });

  it("shows nothing once the member no longer holds a roster in the league", async () => {
    state.candidates = [
      {
        sleeperRosterId: 4,
        ownerSleeperUsername: "Other",
        ownerSleeperUserId: "222",
        coOwnerIds: [],
      },
    ];
    expect(await html()).toBe("");
    state.candidates = [];
    expect(await html()).toBe("");
  });

  it("never matches on a display name, only the Sleeper user id", async () => {
    state.handle = { username: "Beacon", sleeperUserId: "999" };
    expect(await html()).toBe("");
  });

  it("shows nothing for a handle with no Sleeper user id, without reading the rosters", async () => {
    state.handle = { username: "beacon", sleeperUserId: null };
    expect(await html()).toBe("");
    expect(state.reads).toEqual(["handle", "league"]);
  });

  it("shows nothing with the switch off, and reads nothing", async () => {
    state.switchOn = false;
    expect(await html()).toBe("");
    expect(state.reads).toEqual([]);
  });

  it("shows nothing with no saved handle or no current league", async () => {
    state.handle = null;
    expect(await html()).toBe("");
    state.handle = { username: "beacon", sleeperUserId: "111" };
    state.league = null;
    expect(await html()).toBe("");
    expect(state.reads).not.toContain("candidates:row-1");
  });

  it("hands the page's resolver the rosters it already read", async () => {
    const resolveAction = vi.fn(() => ({ label: "Use Dynasty Degens", href: "/x#y" }));
    const out = await html({ resolveAction });
    expect(resolveAction).toHaveBeenCalledTimes(1);
    expect(resolveAction.mock.calls[0]).toEqual([state.league, state.handle, state.candidates]);
    expect(out).toContain("Use Dynasty Degens");
    // One roster read, shared.
    expect(state.reads.filter((r) => r.startsWith("candidates"))).toHaveLength(1);
  });

  it("adds the trade line only when the page asks and league jobs is on", async () => {
    state.jobsOn = true;
    const on = await html({ tradeLine: true });
    expect(on).toContain("tradeLine");
    expect(on).toContain("/leagues/1048/trade-ideas?mode=build");
    // A page that does not ask, such as the other tools, gets the plain strip.
    expect(await html()).not.toContain("tradeLine");
    state.jobsOn = false;
    const off = await html({ tradeLine: true });
    expect(off).toContain('data-stub="strip"');
    expect(off).not.toContain("tradeLine");
  });

  it("drops the trade line when the one trade builder is on", async () => {
    state.jobsOn = true;
    (state as { builderOn?: boolean }).builderOn = true;
    try {
      const out = await html({ tradeLine: true });
      expect(out).toContain('data-stub="strip"');
      expect(out).not.toContain("tradeLine");
    } finally {
      (state as { builderOn?: boolean }).builderOn = false;
    }
  });

  it("shows no trade line for a guest, even with league jobs on", async () => {
    state.jobsOn = true;
    state.handle = null;
    expect(await html({ tradeLine: true })).toBe("");
  });

  it("keeps the plain strip when the resolver throws", async () => {
    const out = await html({
      resolveAction: () => {
        throw new Error("boom");
      },
    });
    expect(out).toContain('data-stub="strip"');
    expect(out).not.toContain("Use ");
  });
});
