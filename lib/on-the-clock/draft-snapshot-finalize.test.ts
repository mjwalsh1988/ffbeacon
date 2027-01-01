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
  board: vi.fn(),
  adp: vi.fn(),
  pulse: vi.fn(),
  detect: vi.fn(),
  fromWeek: vi.fn(),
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
  resolveHistoricalBoard: mocks.board,
  resolveAdpSnapshot: mocks.adp,
}));
vi.mock("./pulse-service", () => ({
  getDraftPulseWithVintage: mocks.pulse,
  resolveFromWeek: mocks.fromWeek,
}));
vi.mock("./injury-since-draft", () => ({ loadInjuryBySleeperId: async () => ({}) }));
vi.mock("./format-detect", () => ({
  ffbeaconFormatCandidatesOrNull: mocks.formatCandidates,
  detectLeagueFormat: mocks.detect,
}));

import { getOrCreateDraftSnapshot } from "./draft-snapshot";
import { SnapshotReadError } from "./snapshot-read-error";
import { NflWeekUnknownError } from "./nfl-week-unknown-error";

const upsert = vi.fn(async () => ({ error: null }));
let cacheRowError: { message: string } | null = null;
let cacheRowData: Record<string, unknown> | null = null;
let snapshotRow: Record<string, unknown> | null = null;
const admin = {
  from: (table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: table === "on_the_clock_draft_cache" ? cacheRowData : snapshotRow,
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
  mocks.board.mockResolvedValue({ players: [], pickValues: [], source: "current", capturedAt: null });
  mocks.adp.mockResolvedValue({ adpBySleeperId: {}, adpKey: null, snapshotDate: null, source: null });
  cacheRowError = null;
  cacheRowData = null;
  snapshotRow = null;
  mocks.pulse.mockResolvedValue({ pulse: null, projectionComputedAt: null });
  mocks.detect.mockReturnValue(null);
  mocks.fromWeek.mockResolvedValue(1);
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

  it("saves nothing when the format list cannot be read", async () => {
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

describe("getOrCreateDraftSnapshot, a draft already saved", () => {
  it("reads the letter off the current scale from the stored score, and writes nothing", async () => {
    snapshotRow = {
      sleeper_draft_id: "123456",
      snapshot_version: 2,
      grades: [{ rosterId: 1, score: 50.4, letter: "D+", rank: 5, review: "D+, 5th of 12 in the room. More." }],
    };
    const outcome = await run();
    expect(outcome.status === "ready" && outcome.snapshot.grades).toEqual([
      { rosterId: 1, score: 50.4, letter: "C", rank: 5, review: "C, 5th of 12 in the room. More." },
    ]);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe("getOrCreateDraftSnapshot, what it saves for everyone", () => {
  it("ignores the format and league name the browser sent", async () => {
    const outcome = await getOrCreateDraftSnapshot(admin, {
      draftId: "123456",
      formatSlug: "made-up",
      formatLabel: "Made up",
      leagueName: "Not this league",
      settings: DEFAULT_ON_THE_CLOCK_SETTINGS,
    });
    expect(outcome.status).toBe("ready");
    if (outcome.status !== "ready") return;
    expect(outcome.snapshot.formatSlug).toBe(DEFAULT_ON_THE_CLOCK_SETTINGS.sourceFormat.defaultFormatFallback);
    expect(outcome.snapshot.leagueName).toBe("L");
  });

  it("uses the league stored with the draft ahead of the one just fetched", async () => {
    cacheRowData = { league_metadata: { name: "Stored", roster_positions: ["QB"] } };
    mocks.detect.mockImplementation((league: { name: string }) =>
      league.name === "Stored" ? { slug: "stored-format", label: "Stored format" } : { slug: "fetched", label: "Fetched" },
    );
    const outcome = await run(null);
    expect(outcome.status).toBe("ready");
    if (outcome.status !== "ready") return;
    expect(outcome.snapshot.formatSlug).toBe("stored-format");
    expect(outcome.snapshot.leagueName).toBe("Stored");
  });

  it("saves nothing while the NFL week is unknown, and saves on a later visit", async () => {
    mocks.pulse.mockRejectedValueOnce(new NflWeekUnknownError());
    expect((await run()).status).toBe("error");
    expect(upsert).not.toHaveBeenCalled();
    expect((await run()).status).toBe("ready");
  });

  it("stops before the trade walk while the NFL week is unknown", async () => {
    mocks.fromWeek.mockResolvedValue(null);
    expect((await run()).status).toBe("error");
    expect(mocks.getAllSleeperTransactions).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("still locks when projections fail for another reason", async () => {
    mocks.pulse.mockRejectedValue(new Error("board timeout"));
    expect((await run()).status).toBe("ready");
  });

  it.each(["pick value", "ADP date"])("saves nothing when the %s read fails", async (what) => {
    const failure = new SnapshotReadError(what, "timeout");
    if (what === "pick value") mocks.board.mockRejectedValue(failure);
    else mocks.adp.mockRejectedValue(failure);
    const outcome = await run();
    expect(outcome.status).toBe("error");
    expect(upsert).not.toHaveBeenCalled();
  });
});
