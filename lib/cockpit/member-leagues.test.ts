import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The loader's own contract (CK-T130). What /my-beacon/sleeper-leagues shows
 * from it is pinned in app/my-beacon/sleeper-leagues/page.test.tsx; this file
 * covers what that page does not use: the failed league request kept apart
 * from an empty answer, and the exposure option.
 */

const h = vi.hoisted(() => ({
  prefsRow: null as { sleeper_league_settings: unknown } | null,
  prefsUserIds: [] as string[],
  getSleeperLeaguesOrNull: vi.fn(),
  loadSavedSleeperHandle: vi.fn(),
  ensureSleeperUserId: vi.fn(),
  resolveSourceSlug: vi.fn(),
  loadSearchedTeamStatuses: vi.fn(),
  loadBulkSyncState: vi.fn(),
  loadPlayerExposure: vi.fn(),
}));

vi.mock("@/lib/sleeper", () => ({
  currentNflSeason: () => "2026",
  getSleeperLeaguesOrNull: h.getSleeperLeaguesOrNull,
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSavedSleeperHandle: h.loadSavedSleeperHandle,
  ensureSleeperUserId: h.ensureSleeperUserId,
}));
vi.mock("@/lib/sleeper-to-format", () => ({
  deriveStatusVariant: () => "dynasty",
}));
vi.mock("@/lib/preferences", () => ({
  resolveSourceSlug: h.resolveSourceSlug,
}));
vi.mock("@/lib/league-team-status-data", () => ({
  loadSearchedTeamStatuses: h.loadSearchedTeamStatuses,
}));
vi.mock("@/lib/league-bulk-sync", () => ({
  loadBulkSyncState: h.loadBulkSyncState,
}));
vi.mock("@/lib/player-exposure", () => ({
  EMPTY_PLAYER_EXPOSURE: { totalLeagues: 0, unsyncedLeagues: 0, rows: [] },
  loadPlayerExposure: h.loadPlayerExposure,
}));

import {
  loadMemberLeagues,
  memberRosterMatchName,
} from "./member-leagues";

type LoaderClient = Parameters<typeof loadMemberLeagues>[0];

const supabase = {
  from: () => ({
    select: () => ({
      eq: (_column: string, userId: string) => ({
        maybeSingle: async () => {
          h.prefsUserIds.push(userId);
          return { data: h.prefsRow };
        },
      }),
    }),
  }),
} as unknown as LoaderClient;

const BULK_SYNC = { requestId: null, active: false };
const SAVED = {
  username: "walsh",
  sleeperUserId: "sleeper-9",
  displayName: "Walsh Display",
  avatar: null,
  verifiedAt: null,
};
const LEAGUES = [
  { league_id: "L1", name: "One", season: "2026", status: "in_season" },
];
const EXPOSURE = { totalLeagues: 1, unsyncedLeagues: 0, rows: [{ name: "P" }] };
const EMPTY_EXPOSURE = { totalLeagues: 0, unsyncedLeagues: 0, rows: [] };

beforeEach(() => {
  h.prefsRow = null;
  h.prefsUserIds.length = 0;
  h.getSleeperLeaguesOrNull.mockReset().mockResolvedValue(LEAGUES);
  h.loadSavedSleeperHandle.mockReset().mockResolvedValue(SAVED);
  h.ensureSleeperUserId
    .mockReset()
    .mockImplementation(async (_supabase: unknown, handle: unknown) => handle);
  h.resolveSourceSlug
    .mockReset()
    .mockResolvedValue({ slug: "beacon-source", origin: "db", transient: false });
  h.loadSearchedTeamStatuses
    .mockReset()
    .mockResolvedValue(new Map([["L1", { sleeperLeagueId: "L1" }]]));
  h.loadBulkSyncState.mockReset().mockResolvedValue(BULK_SYNC);
  h.loadPlayerExposure.mockReset().mockResolvedValue(EXPOSURE);
});

describe("loadMemberLeagues", () => {
  it("returns the whole shape for a saved member with leagues", async () => {
    h.prefsRow = {
      sleeper_league_settings: {
        featured_league_id: "L1",
        shown_league_ids: ["L1"],
      },
    };
    const result = await loadMemberLeagues(supabase, "user-1");
    expect(result).toEqual({
      handle: SAVED,
      sleeperUserId: "sleeper-9",
      handleLookupFailed: false,
      season: "2026",
      leagues: LEAGUES,
      leaguesFailed: false,
      teamStatuses: { L1: { sleeperLeagueId: "L1" } },
      teamStatusesFailed: false,
      sourceSlug: "beacon-source",
      bulkSync: BULK_SYNC,
      featuredLeagueId: "L1",
      shownLeagueIds: ["L1"],
      exposure: EMPTY_EXPOSURE,
    });
    expect(h.prefsUserIds).toEqual(["user-1"]);
    expect(h.loadBulkSyncState.mock.calls[0][1]).toBe("user-1");
  });

  it("keeps a failed league request apart from an empty answer", async () => {
    h.getSleeperLeaguesOrNull.mockResolvedValue(null);
    const failed = await loadMemberLeagues(supabase, "user-1");
    expect(failed.leaguesFailed).toBe(true);
    expect(failed.leagues).toEqual([]);
    expect(failed.handleLookupFailed).toBe(false);
    expect(failed.teamStatuses).toEqual({});
    expect(h.loadSearchedTeamStatuses).not.toHaveBeenCalled();

    h.getSleeperLeaguesOrNull.mockResolvedValue([]);
    const empty = await loadMemberLeagues(supabase, "user-1");
    expect(empty.leaguesFailed).toBe(false);
    expect(empty.leagues).toEqual([]);
  });

  it("passes on a failed standings read, apart from an empty one", async () => {
    h.loadSearchedTeamStatuses.mockResolvedValue(new Map());
    const empty = await loadMemberLeagues(supabase, "user-1");
    expect(empty.teamStatuses).toEqual({});
    expect(empty.teamStatusesFailed).toBe(false);

    h.loadSearchedTeamStatuses.mockResolvedValue(
      Object.assign(new Map(), { readFailed: true }),
    );
    const failed = await loadMemberLeagues(supabase, "user-1");
    expect(failed.teamStatuses).toEqual({});
    expect(failed.teamStatusesFailed).toBe(true);
  });

  it("makes one league request, and never a second one after a failure", async () => {
    h.getSleeperLeaguesOrNull.mockResolvedValue(null);
    await loadMemberLeagues(supabase, "user-1");
    expect(h.getSleeperLeaguesOrNull).toHaveBeenCalledTimes(1);
    expect(h.getSleeperLeaguesOrNull).toHaveBeenCalledWith("sleeper-9", "2026");
  });

  it("makes no league request with nothing saved", async () => {
    h.loadSavedSleeperHandle.mockResolvedValue(null);
    const result = await loadMemberLeagues(supabase, "user-1");
    expect(h.getSleeperLeaguesOrNull).not.toHaveBeenCalled();
    expect(h.ensureSleeperUserId).not.toHaveBeenCalled();
    expect(result.handle).toBeNull();
    expect(result.sleeperUserId).toBeNull();
    expect(result.handleLookupFailed).toBe(false);
    expect(result.leaguesFailed).toBe(false);
    expect(result.bulkSync).toEqual(BULK_SYNC);
    expect(result.featuredLeagueId).toBeNull();
    expect(result.shownLeagueIds).toEqual([]);
  });

  it("reports a handle with no confirmed id as a handle failure, not a league failure", async () => {
    h.loadSavedSleeperHandle.mockResolvedValue({ ...SAVED, sleeperUserId: null });
    const result = await loadMemberLeagues(supabase, "user-1");
    expect(h.ensureSleeperUserId).toHaveBeenCalledTimes(1);
    expect(result.handleLookupFailed).toBe(true);
    expect(result.leaguesFailed).toBe(false);
    expect(result.sleeperUserId).toBeNull();
    expect(h.getSleeperLeaguesOrNull).not.toHaveBeenCalled();
  });

  it("leaves player exposure unread unless the option is on", async () => {
    const off = await loadMemberLeagues(supabase, "user-1");
    expect(h.loadPlayerExposure).not.toHaveBeenCalled();
    expect(off.exposure).toEqual(EMPTY_EXPOSURE);

    const explicitOff = await loadMemberLeagues(supabase, "user-1", {
      includeExposure: false,
    });
    expect(h.loadPlayerExposure).not.toHaveBeenCalled();
    expect(explicitOff.exposure).toEqual(EMPTY_EXPOSURE);

    const on = await loadMemberLeagues(supabase, "user-1", {
      includeExposure: true,
    });
    expect(h.loadPlayerExposure).toHaveBeenCalledTimes(1);
    expect(h.loadPlayerExposure.mock.calls[0].slice(1)).toEqual([
      ["L1"],
      "sleeper-9",
    ]);
    expect(on.exposure).toEqual(EXPOSURE);
  });
});

describe("memberRosterMatchName", () => {
  it("leads with the display name, falls back to the username, and is null with no handle", () => {
    expect(memberRosterMatchName(SAVED)).toBe("Walsh Display");
    expect(memberRosterMatchName({ ...SAVED, displayName: null })).toBe("walsh");
    expect(memberRosterMatchName(null)).toBeNull();
  });
});
