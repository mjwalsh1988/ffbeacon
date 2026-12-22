import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({
  switchOn: true,
  fail: false,
  statuses: new Map<string, unknown>(),
  tables: [] as string[],
  coOwned: false,
  statusAskedFor: null as string | null,
  owner: { team_name: "Show Me The Money", display_name: "Beacon" } as {
    team_name: string | null;
    display_name: string | null;
  } | null,
}));

vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => {
    if (state.fail) throw new Error("boom");
    return { cockpit: { leagueJobs: state.switchOn } };
  },
}));
vi.mock("@/lib/preferences", () => ({
  resolveSourceSlug: async () => ({ slug: "ffbeacon" }),
}));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadViewerCandidates: async () => [
    state.coOwned
      ? { sleeperRosterId: 4, ownerSleeperUsername: "Main", ownerSleeperUserId: "999", coOwnerIds: ["111"] }
      : { sleeperRosterId: 4, ownerSleeperUsername: "Beacon", ownerSleeperUserId: "111", coOwnerIds: [] },
  ],
}));
vi.mock("@/lib/league-team-status-data", () => ({
  loadSearchedTeamStatuses: async (_client: unknown, _ids: unknown, userId: string) => {
    state.statusAskedFor = userId;
    return state.statuses;
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      state.tables.push(table);
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.maybeSingle = async () => {
        if (table === "leagues") return { data: { id: "row-1", season: 2026, league_type: "0" } };
        if (table === "rosters") {
          const who = state.coOwned
            ? { owner_user_id: null, co_owners: ["999", "111"] }
            : { owner_user_id: "111", co_owners: [] };
          return { data: { ...who, wins: 2, losses: 12, ties: 0 } };
        }
        return { data: state.owner };
      };
      return chain;
    },
  }),
}));

import { MastheadTeamSlot } from "./masthead-team-slot";

const viewer = {
  username: "beacon",
  sleeperUserId: "111",
  displayName: null,
  avatar: null,
  source: "saved" as const,
};

const known = { leagueRowId: "row-1", season: 2026, leagueType: 0 };

async function html(
  v: typeof viewer | null = viewer,
  league?: typeof known,
): Promise<string> {
  return renderToStaticMarkup(
    await MastheadTeamSlot({ sleeperLeagueId: "1048", viewer: v, league }),
  );
}

beforeEach(() => {
  state.tables = [];
  state.owner = { team_name: "Show Me The Money", display_name: "Beacon" };
  state.switchOn = true;
  state.fail = false;
  state.statuses = new Map();
  state.coOwned = false;
  state.statusAskedFor = null;
});

describe("MastheadTeamSlot", () => {
  it("shows a co-owner their status, asked for with their own id", async () => {
    state.coOwned = true;
    state.statuses = new Map([["1048", { sleeperRosterId: 4, status: { label: "Contender" } }]]);
    const out = await html();
    expect(out).toContain("Contender");
    expect(state.statusAskedFor).toBe("111");
  });

  it("shows the team, record and status", async () => {
    state.statuses = new Map([
      ["1048", { sleeperRosterId: 4, status: { label: "Longshot" } }],
    ]);
    const out = await html();
    expect(out).toContain("Your team");
    expect(out).toContain("Show Me The Money");
    expect(out).toContain(">Record 2-12<");
    expect(out).toContain("Longshot");
  });

  it("leaves the status out when the cache holds none", async () => {
    const out = await html();
    expect(out).toContain(">Record 2-12<");
    expect(out).not.toContain("ss-tag");
  });

  it("does not read the leagues table when the page passes its league", async () => {
    const out = await html(viewer, known);
    expect(out).toContain("Show Me The Money");
    expect(state.tables).not.toContain("leagues");
  });

  it("reads the leagues table when no league is passed", async () => {
    await html();
    expect(state.tables).toContain("leagues");
  });

  it("names the team by team_name, then display_name, then Team N", async () => {
    state.owner = { team_name: null, display_name: "Beacon" };
    expect(await html()).toContain(">Beacon<");
    state.owner = { team_name: null, display_name: null };
    expect(await html()).toContain(">Team 4<");
    state.owner = null;
    expect(await html()).toContain(">Team 4<");
  });

  it("renders nothing with the switch off", async () => {
    state.switchOn = false;
    expect(await html()).toBe("");
  });

  it("renders nothing with no viewer", async () => {
    expect(await html(null)).toBe("");
  });

  it("renders nothing when a read fails", async () => {
    state.fail = true;
    expect(await html()).toBe("");
  });
});
