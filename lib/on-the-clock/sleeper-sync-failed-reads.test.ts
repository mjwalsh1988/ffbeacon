import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A failed Sleeper request is not an empty answer: it never overwrites the stored
 * members, rosters or traded picks, and a finished draft is never stamped
 * complete from a partial read.
 */

vi.mock("server-only", () => ({}));

const sleeper = vi.hoisted(() => ({
  getSleeperDraft: vi.fn(),
  getSleeperDraftAutopickers: vi.fn(async () => null),
  getSleeperDraftPicksOrNull: vi.fn(),
  lookupSleeperLeague: vi.fn(),
  getSleeperLeagueUsersOrNull: vi.fn(),
  getSleeperRostersOrNull: vi.fn(),
  getSleeperTradedPicksOrNull: vi.fn(),
}));
vi.mock("@/lib/sleeper", () => sleeper);

const cache = vi.hoisted(() => ({
  claimSync: vi.fn(),
  completeSync: vi.fn(async () => undefined),
  releaseSync: vi.fn(async () => undefined),
  readDraftCache: vi.fn(async () => null),
  claimIpBudget: vi.fn(),
  IP_BUDGET_WINDOW_SECONDS: 60,
}));
vi.mock("./cache", () => cache);

vi.mock("@/lib/players/sleeper-map", () => ({ mapSleeperToPlayerIds: vi.fn(async () => new Map()) }));
vi.mock("@/lib/draft-selections", () => ({ recordDraftSelections: vi.fn(async () => undefined) }));
vi.mock("./pick-observations", () => ({ recordPickObservations: vi.fn(async () => undefined) }));
vi.mock("./format-detect", () => ({
  ffbeaconFormatCandidates: vi.fn(async () => []),
  detectLeagueFormat: vi.fn(() => null),
}));

import { performDraftSync } from "./sleeper-sync";

const upsert = vi.fn(async (_row: Record<string, unknown>) => ({ error: null }));
const admin = {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
    upsert,
    delete: () => ({ eq: () => ({ gt: async () => ({ error: null }) }) }),
  }),
} as unknown as Parameters<typeof performDraftSync>[0];

const params = {
  draftId: "123456",
  leagueId: "999",
  season: "2026",
  cooldownSeconds: 30,
  lockSeconds: 20,
};

const LEAGUE_READS = [
  ["members", sleeper.getSleeperLeagueUsersOrNull, "league_users"],
  ["rosters", sleeper.getSleeperRostersOrNull, "rosters"],
  ["traded picks", sleeper.getSleeperTradedPicksOrNull, "traded_picks"],
] as const;

function draft(status: string) {
  sleeper.getSleeperDraft.mockResolvedValue({ draft_id: "123456", league_id: "999", season: "2026", status });
}

beforeEach(() => {
  vi.clearAllMocks();
  cache.claimSync.mockResolvedValue({
    claimed: true,
    lockedByOther: false,
    lastSyncedAt: null,
    cooldownRemainingSeconds: 0,
  });
  draft("drafting");
  sleeper.getSleeperDraftPicksOrNull.mockResolvedValue([]);
  sleeper.lookupSleeperLeague.mockResolvedValue({ status: "found", league: { league_id: "999" } });
  sleeper.getSleeperLeagueUsersOrNull.mockResolvedValue([{ user_id: "u1" }]);
  sleeper.getSleeperRostersOrNull.mockResolvedValue([{ roster_id: 1 }]);
  sleeper.getSleeperTradedPicksOrNull.mockResolvedValue([]);
});

describe("performDraftSync, failed league reads", () => {
  it.each(LEAGUE_READS)("leaves the stored %s alone when only that read fails", async (_n, read, column) => {
    read.mockResolvedValue(null);
    const outcome = await performDraftSync(admin, params);
    expect(outcome.status).toBe("synced");
    const row = upsert.mock.calls[0][0];
    expect(row).not.toHaveProperty(column);
    for (const [, , other] of LEAGUE_READS) {
      if (other !== column) expect(row).toHaveProperty(other);
    }
  });

  it("writes none of the league columns when every league read fails", async () => {
    for (const [, read] of LEAGUE_READS) read.mockResolvedValue(null);
    sleeper.lookupSleeperLeague.mockResolvedValue({ status: "failed" });
    await performDraftSync(admin, params);
    const row = upsert.mock.calls[0][0];
    for (const column of ["league_users", "rosters", "traded_picks", "league_metadata"]) {
      expect(row).not.toHaveProperty(column);
    }
  });

  it("stores a real empty answer as empty", async () => {
    for (const [, read] of LEAGUE_READS) read.mockResolvedValue([]);
    await performDraftSync(admin, params);
    expect(upsert.mock.calls[0][0]).toMatchObject({ league_users: [], rosters: [], traded_picks: [] });
  });

  it.each([
    ...LEAGUE_READS.map(([n, read]) => [n, read, null] as const),
    ["league", sleeper.lookupSleeperLeague, { status: "failed" }] as const,
  ])(
    "does not stamp a finished draft complete when the %s read fails",
    async (_n, read, failure) => {
      draft("complete");
      read.mockResolvedValue(failure);
      const outcome = await performDraftSync(admin, params);
      expect(outcome.status).toBe("error");
      expect(upsert).not.toHaveBeenCalled();
      expect(cache.completeSync).not.toHaveBeenCalled();
      expect(cache.releaseSync).toHaveBeenCalledTimes(1);
    },
  );

  it("stores the board of a removed league and leaves the league columns alone", async () => {
    draft("complete");
    sleeper.lookupSleeperLeague.mockResolvedValue({ status: "not_found" });
    sleeper.getSleeperRostersOrNull.mockResolvedValue([]);
    sleeper.getSleeperDraftPicksOrNull.mockResolvedValue([{ pick_no: 1, player_id: "4046" }]);
    const outcome = await performDraftSync(admin, params);
    expect(outcome.status).toBe("synced");
    // Picks first, then the draft row that stamps the draft complete.
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert.mock.calls[0][0]).toHaveLength(1);
    const row = upsert.mock.calls[1][0];
    expect(row).toMatchObject({ draft_status: "complete", pick_count: 1 });
    for (const column of ["league_users", "rosters", "traded_picks", "league_metadata"]) {
      expect(row).not.toHaveProperty(column);
    }
  });

  it("does not stamp the draft when the pick write fails", async () => {
    draft("complete");
    sleeper.getSleeperDraftPicksOrNull.mockResolvedValue([{ pick_no: 1, player_id: "4046" }]);
    upsert.mockResolvedValueOnce({ error: { message: "no" } } as never);
    expect((await performDraftSync(admin, params)).status).toBe("error");
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it("stamps a finished draft complete when every read answered", async () => {
    draft("complete");
    const outcome = await performDraftSync(admin, params);
    expect(outcome.status).toBe("synced");
    expect(upsert.mock.calls[0][0]).toMatchObject({ draft_status: "complete" });
  });
});
