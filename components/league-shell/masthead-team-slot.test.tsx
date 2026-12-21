import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({
  switchOn: true,
  fail: false,
  statuses: new Map<string, unknown>(),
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
    { sleeperRosterId: 4, ownerSleeperUsername: "Beacon", ownerSleeperUserId: "111", coOwnerIds: [] },
  ],
}));
vi.mock("@/lib/league-team-status-data", () => ({
  loadSearchedTeamStatuses: async () => state.statuses,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.maybeSingle = async () => {
        if (table === "leagues") return { data: { id: "row-1", season: 2026, league_type: "0" } };
        if (table === "rosters")
          return { data: { owner_user_id: "111", wins: 2, losses: 12, ties: 0 } };
        return { data: { team_name: "Show Me The Money", display_name: "Beacon" } };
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

async function html(v: typeof viewer | null = viewer): Promise<string> {
  return renderToStaticMarkup(await MastheadTeamSlot({ sleeperLeagueId: "1048", viewer: v }));
}

beforeEach(() => {
  state.switchOn = true;
  state.fail = false;
  state.statuses = new Map();
});

describe("MastheadTeamSlot", () => {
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
