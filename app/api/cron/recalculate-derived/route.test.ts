/**
 * The saved waiver board step: skipped on failed inputs, and a week's board
 * that was not saved marks the run failed (audit 89).
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  trendsOk: true,
  rates: [] as Array<{ season: number; written: number; error: string | null }>,
  ratesError: null as string | null,
  boards: { week: 3, saved: 24, deferred: 0, incomplete: 0, failed: 0 },
  save: vi.fn(),
  prune: vi.fn(),
  pruneHashes: vi.fn(),
}));

vi.mock("@/lib/visitor-hash-retention", () => ({
  pruneVisitorHashes: state.pruneHashes,
}));

vi.mock("@/lib/signal-scout/counter-retention", () => ({
  pruneScoutActivityCounters: state.prune,
}));

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: () => {},
}));
vi.mock("next/cache", () => ({ revalidateTag: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    rpc: async () => ({ data: null, error: null }),
    from: () => ({ delete: () => ({ lt: async () => ({ count: 0, error: null }) }) }),
  }),
}));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => ({ ok: true }) }));
vi.mock("@/lib/seed-rankings", () => ({ runSeedRankings: async () => ({ ok: true }) }));
vi.mock("@/lib/calculate-trends", () => ({
  runCalculateTrends: async () => ({ ok: state.trendsOk }),
}));
vi.mock("@/lib/cron-runs", () => ({
  recordCronRun: (_: unknown, __: string, job: () => Promise<unknown>) => job(),
}));
vi.mock("@/lib/on-the-clock/settings", () => ({
  loadOnTheClockSettings: async () => ({ cache: { projectionRetentionHours: 24 } }),
}));
vi.mock("@/lib/source", () => ({ getActiveFormats: async () => [] }));
vi.mock("@/lib/indexnow", () => ({ submitIndexNow: async () => {} }));
vi.mock("@/lib/waiver-wire/roster-rates", () => ({
  refreshRosterRates: async () => {
    if (state.ratesError) throw new Error(state.ratesError);
    return state.rates;
  },
}));
vi.mock("@/lib/waiver-wire/save-boards", () => ({
  START_BUDGET_MS: 120_000,
  saveWaiverBoards: state.save,
}));

import { GET } from "./route";

async function run() {
  const response = await GET(new Request("http://localhost/api/cron/recalculate-derived"));
  return { status: response.status, body: await response.json() };
}

describe("recalculate-derived and the saved waiver board", () => {
  beforeEach(() => {
    state.trendsOk = true;
    state.ratesError = null;
    state.rates = [{ season: 2026, written: 100, error: null }];
    state.save.mockReset();
    state.save.mockResolvedValue(state.boards);
    state.prune.mockReset();
    state.prune.mockResolvedValue({ deleted: 196, finished: true });
    state.pruneHashes.mockReset();
    state.pruneHashes.mockResolvedValue(25);
  });

  it("saves the boards when every input was rebuilt", async () => {
    const { status, body } = await run();
    expect(status).toBe(200);
    expect(body.waiverBoards).toEqual(state.boards);
  });

  it.each([
    ["the rate rebuild threw", () => (state.ratesError = "x")],
    ["no season was rebuilt", () => (state.rates = [])],
    ["trends failed", () => (state.trendsOk = false)],
  ])("skips them and fails the run when %s", async (_, arrange) => {
    arrange();
    const { status, body } = await run();
    expect(state.save).not.toHaveBeenCalled();
    expect(body.waiverBoards.skipped).toBe("inputs-failed");
    expect(body.failedSteps.join(" ")).toContain("waiverBoards");
    expect(status).toBe(500);
  });

  it("records a failed rate rebuild as a failed step", async () => {
    state.ratesError = "rpc down";
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { status, body } = await run();
    log.mockRestore();
    expect(body.failedSteps.join(" ")).toContain("rosterRates");
    expect(status).toBe(500);
  });

  it("reports the counter rows deleted, ahead of the large fields the ledger cuts", async () => {
    const { body } = await run();
    expect(body.scoutCounterRowsDeleted).toBe(196);
    const keys = Object.keys(body);
    expect(keys.indexOf("scoutCounterRowsDeleted")).toBeLessThan(keys.indexOf("rankings"));
  });

  it("says the counter delete stopped at the time limit", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    state.prune.mockResolvedValue({ deleted: 0, finished: false });
    await run();
    expect(info).toHaveBeenCalledWith(
      "[cron/recalculate-derived] Signal Scout counter rows deleted: 0, stopped at the time limit",
    );
    info.mockRestore();
  });

  it("stays a success when the counter delete fails", async () => {
    state.prune.mockRejectedValue(new Error("statement timeout"));
    const { status, body } = await run();
    expect(status).toBe(200);
    expect(body.failedSteps).toEqual([]);
    expect(body.scoutCounterRowsDeleted).toBeNull();
  });

  it("reports the visitor hashes cleared, and stays a success when that fails", async () => {
    expect((await run()).body.visitorHashRowsCleared).toBe(25);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.pruneHashes.mockRejectedValue(new Error("down"));
    const { status, body } = await run();
    log.mockRestore();
    expect(status).toBe(200);
    expect(body.visitorHashRowsCleared).toBeNull();
  });

  it("fails the run when a board was not saved", async () => {
    state.save.mockResolvedValue({ ...state.boards, saved: 23, incomplete: 1 });
    const { status, body } = await run();
    expect(body.failedSteps.join(" ")).toContain("waiverBoards");
    expect(status).toBe(500);
  });
});
