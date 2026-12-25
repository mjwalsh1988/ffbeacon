import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "./default-settings";

/** A snapshot is permanent, so it is only ever built from a complete read. */

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  readDraftCache: vi.fn(),
  performDraftSync: vi.fn(),
  lookupSleeperLeague: vi.fn(),
  getAllSleeperTransactions: vi.fn(),
  formatCandidates: vi.fn(),
}));
vi.mock("@/lib/sleeper", () => ({
  lookupSleeperLeague: mocks.lookupSleeperLeague,
  getAllSleeperTransactions: mocks.getAllSleeperTransactions,
}));
vi.mock("./cache", () => ({ readDraftCache: mocks.readDraftCache }));
vi.mock("./sleeper-sync", () => ({ performDraftSync: mocks.performDraftSync }));
vi.mock("./history-lookup", () => ({
  EMPTY_ADP: {},
  deriveSnapshotConfidence: () => "low",
  pickValueFormatWithData: async () => null,
  resolveHistoricalBoard: async () => ({ players: [], pickValues: [], source: "current", capturedAt: null }),
  resolveAdpSnapshot: async () => ({ adpBySleeperId: {}, adpKey: null, snapshotDate: null, source: null }),
}));
vi.mock("./pulse-service", () => ({
  getDraftPulseWithVintage: async () => ({ pulse: null, projectionComputedAt: null }),
}));
vi.mock("./injury-since-draft", () => ({ loadInjuryBySleeperId: async () => ({}) }));
vi.mock("./format-detect", () => ({
  ffbeaconFormatCandidatesOrNull: mocks.formatCandidates,
  detectLeagueFormat: () => null,
}));

import { getOrCreateDraftSnapshot } from "./draft-snapshot";

const upsert = vi.fn(async () => ({ error: null }));
let cacheRowError: { message: string } | null = null;
const admin = {
  from: (table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: null,
          error: table === "on_the_clock_draft_cache" ? cacheRowError : null,
        }),
      }),
    }),
    upsert,
  }),
} as unknown as Parameters<typeof getOrCreateDraftSnapshot>[0];

function draftCache(status: string | null, withTeams = true) {
  return {
    draft: {
      draftStatus: status,
      sleeperLeagueId: "999",
      season: "2026",
      settings: { teams: 1, rounds: 1 },
      slotToRosterId: {},
      rosterPositions: withTeams ? ["QB"] : [],
      pickCount: 0,
    },
    users: withTeams ? [{ userId: "u1", displayName: "A", username: "a", teamName: null, avatar: null }] : [],
    rosters: withTeams ? [{ rosterId: 1, ownerId: "u1", coOwners: [], players: [] }] : [],
    picks: [],
    tradedPicks: [],
  };
}

const run = (formatSlug: string | null = "ppr") =>
  getOrCreateDraftSnapshot(admin, { draftId: "123456", formatSlug, settings: DEFAULT_ON_THE_CLOCK_SETTINGS });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.performDraftSync.mockResolvedValue({ status: "error" });
  mocks.readDraftCache.mockResolvedValue(draftCache("complete"));
  mocks.getAllSleeperTransactions.mockResolvedValue([]);
  mocks.lookupSleeperLeague.mockResolvedValue({ status: "found", league: { league_id: "999", name: "L" } });
  mocks.formatCandidates.mockResolvedValue([]);
  cacheRowError = null;
});

describe("getOrCreateDraftSnapshot, finalizing", () => {
  it("saves a finished draft from a complete read, with no trades", async () => {
    const outcome = await run();
    expect(outcome.status).toBe("ready");
    expect(upsert).toHaveBeenCalled();
    expect(mocks.performDraftSync).not.toHaveBeenCalled();
  });

  it("syncs again, and saves nothing, when a complete draft has no teams", async () => {
    mocks.readDraftCache.mockResolvedValue(draftCache("complete", false));
    const outcome = await run();
    expect(mocks.performDraftSync).toHaveBeenCalledTimes(1);
    expect(outcome.status).toBe("error");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("saves once the retried sync brings the teams back", async () => {
    mocks.readDraftCache.mockResolvedValueOnce(draftCache("complete", false));
    mocks.performDraftSync.mockResolvedValue({ status: "synced" });
    expect((await run()).status).toBe("ready");
  });

  it("saves nothing when the final sync failed", async () => {
    mocks.readDraftCache.mockResolvedValue(draftCache("drafting"));
    expect((await run()).status).toBe("error");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("reports a draft still running as not complete", async () => {
    mocks.readDraftCache.mockResolvedValue(draftCache("drafting"));
    mocks.performDraftSync.mockResolvedValue({ status: "synced" });
    expect((await run()).status).toBe("not-complete");
  });

  it("saves nothing when the trade walk fails", async () => {
    mocks.getAllSleeperTransactions.mockRejectedValue(new Error("no answer"));
    expect((await run()).status).toBe("error");
    expect(upsert).not.toHaveBeenCalled();
  });

  it.each(["failed", "not_found"])("saves nothing when the league lookup answers %s", async (status) => {
    mocks.lookupSleeperLeague.mockResolvedValue({ status });
    expect((await run()).status).toBe("error");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("saves nothing when the format list cannot be read and there is no hint", async () => {
    mocks.formatCandidates.mockResolvedValue(null);
    expect((await run(null)).status).toBe("error");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("saves nothing when the board is shorter than the pick count", async () => {
    const short = draftCache("complete");
    short.draft.pickCount = 2;
    mocks.readDraftCache.mockResolvedValue({ ...short, picks: [{ pickNo: 1 }] });
    expect((await run()).status).toBe("error");
    expect(mocks.performDraftSync).toHaveBeenCalledTimes(1);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("syncs again when the stored league has no roster positions", async () => {
    const blank = draftCache("complete");
    blank.draft.rosterPositions = [];
    mocks.readDraftCache.mockResolvedValue(blank);
    expect((await run()).status).toBe("error");
    expect(mocks.performDraftSync).toHaveBeenCalledTimes(1);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("does not finalize a full board whose stored status is still drafting", async () => {
    mocks.readDraftCache.mockResolvedValue({ ...draftCache("drafting"), picks: [{ pickNo: 1 }] });
    mocks.performDraftSync.mockResolvedValue({ status: "cooldown" });
    expect((await run()).status).toBe("not-complete");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("saves nothing when the draft cache row cannot be read", async () => {
    cacheRowError = { message: "timeout" };
    expect((await run()).status).toBe("error");
    expect(upsert).not.toHaveBeenCalled();
  });
});
