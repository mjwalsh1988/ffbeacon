/** The league page ad: a team with no Game Plan to open is not offered one. */

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";

const h = vi.hoisted(() => ({
  roster: { sleeperRosterId: 1, eliminatedWeek: null as number | null, playerSleeperIds: ["a"] },
  leagueError: null as null | { message: string },
}));

vi.mock("@/lib/membership/ad-state", () => ({
  loadAdWindow: async () => ({ state: "on", startDate: "February 1, 2027" }),
  loadAdReader: async () => "sell",
  loadCheapestReview: async () => null,
}));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadViewerCandidates: async () => [
    { sleeperRosterId: 1, ownerSleeperUsername: "sam", ownerSleeperUserId: "s1", coOwnerIds: [], coOwnerUsernames: [] },
  ],
}));
vi.mock("@/lib/power-pulse/load", () => ({ loadRosters: async () => [h.roster] }));
vi.mock("@/lib/supabase/server", () => {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({
      data: h.leagueError ? null : { id: "row", settings: { type: 3 } },
      error: h.leagueError,
    }),
  };
  return { createAdminClient: () => ({}), createClient: async () => ({ from: () => query }) };
});

import { LeaguePlusSlot } from "./league-plus-slot";

const viewer = { username: "sam", sleeperUserId: "s1", source: "saved" } as unknown as SleeperViewer;
const render = async (who: SleeperViewer | null = viewer) => {
  const slot = await LeaguePlusSlot({ tab: "power-pulse", sleeperLeagueId: "1", viewer: who, rosterId: null });
  return slot ? renderToStaticMarkup(slot) : "";
};

beforeEach(() => {
  h.roster = { sleeperRosterId: 1, eliminatedWeek: null, playerSleeperIds: ["a"] };
  h.leagueError = null;
});

describe("LeaguePlusSlot", () => {
  it("shows the membership note for a team still in it, and with no team known", async () => {
    expect(await render()).toContain("What to do about your ranking");
    expect(await render(null)).toContain("What to do about your ranking");
  });

  it("shows nothing for a chopped team or an empty roster", async () => {
    h.roster.eliminatedWeek = 5;
    expect(await render()).toBe("");
    h.roster = { sleeperRosterId: 1, eliminatedWeek: null, playerSleeperIds: [] };
    expect(await render()).toBe("");
  });

  it("shows nothing when the league cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.leagueError = { message: "down" };
    expect(await render()).toBe("");
  });
});
