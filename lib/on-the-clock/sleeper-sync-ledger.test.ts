import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The ledger takes only new picks while a draft is live and the whole list once,
 * on the first sync that sees it complete. A failed sync says why in the log.
 */

vi.mock("server-only", () => ({}));

const sleeper = vi.hoisted(() => ({
  getSleeperDraft: vi.fn(),
  getSleeperDraftAutopickers: vi.fn(async () => null),
  getSleeperDraftPicksOrNull: vi.fn(),
  lookupSleeperLeague: vi.fn(async () => ({ status: "found", league: { league_id: "999" } })),
  getSleeperLeagueUsersOrNull: vi.fn(async () => []),
  getSleeperRostersOrNull: vi.fn(async () => []),
  getSleeperTradedPicksOrNull: vi.fn(async () => []),
}));
vi.mock("@/lib/sleeper", () => sleeper);

const cache = vi.hoisted(() => ({
  claimSync: vi.fn(async () => ({ claimed: true, lockedByOther: false, lastSyncedAt: null, cooldownRemainingSeconds: 0 })),
  completeSync: vi.fn(async () => undefined),
  releaseSync: vi.fn(async () => undefined),
  readDraftCache: vi.fn(async () => null),
  claimIpBudget: vi.fn(),
  IP_BUDGET_WINDOW_SECONDS: 60,
}));
vi.mock("./cache", () => cache);

const ledger = vi.hoisted(() => ({ selections: vi.fn(), observations: vi.fn() }));
vi.mock("@/lib/players/sleeper-map", () => ({ mapSleeperToPlayerIds: vi.fn(async () => new Map()) }));
vi.mock("@/lib/draft-selections", () => ({ recordDraftSelections: ledger.selections }));
vi.mock("./pick-observations", () => ({ recordPickObservations: ledger.observations }));
vi.mock("./format-detect", () => ({
  ffbeaconFormatCandidates: vi.fn(async () => []),
  detectLeagueFormat: vi.fn(() => null),
}));

import { performDraftSync } from "./sleeper-sync";

let prior: { pick_count: number; draft_status: string } | null = null;
const admin = {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: prior }) }) }),
    upsert: async () => ({ error: null }),
    delete: () => ({ eq: () => ({ gt: async () => ({ error: null }) }) }),
  }),
} as unknown as Parameters<typeof performDraftSync>[0];

const run = () =>
  performDraftSync(admin, { draftId: "123456", leagueId: "999", season: "2026", cooldownSeconds: 30, lockSeconds: 20 });
const numbers = (mock: typeof ledger.selections) => (mock.mock.calls[0][1] as { pick_no: number }[]).map((p) => p.pick_no);

beforeEach(() => {
  vi.clearAllMocks();
  prior = { pick_count: 2, draft_status: "drafting" };
  sleeper.getSleeperDraft.mockResolvedValue({ draft_id: "123456", league_id: "999", season: "2026", status: "drafting" });
  sleeper.getSleeperDraftPicksOrNull.mockResolvedValue([1, 2, 3].map((n) => ({ pick_no: n, player_id: String(n) })));
});
afterEach(() => vi.restoreAllMocks());

describe("performDraftSync, the pick ledgers", () => {
  it("sends only new picks while the draft is live", async () => {
    await run();
    expect(numbers(ledger.selections)).toEqual([3]);
  });

  it("sends every pick once when the draft first reads complete", async () => {
    sleeper.getSleeperDraft.mockResolvedValue({ draft_id: "123456", league_id: "999", season: "2026", status: "complete" });
    await run();
    expect(numbers(ledger.selections)).toEqual([1, 2, 3]);
    // Pick times are never resent: the timing ledger stays on new picks.
    expect((ledger.observations.mock.calls[0][1] as { picks: unknown[] }).picks).toHaveLength(1);
  });

  it("does not resend a draft already stored as complete", async () => {
    sleeper.getSleeperDraft.mockResolvedValue({ draft_id: "123456", league_id: "999", season: "2026", status: "complete" });
    prior = { pick_count: 3, draft_status: "complete" };
    await run();
    expect(ledger.selections).not.toHaveBeenCalled();
  });

  it("tries the completion send once more and names the draft in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    sleeper.getSleeperDraft.mockResolvedValue({ draft_id: "123456", league_id: "999", season: "2026", status: "complete" });
    ledger.selections.mockResolvedValue({ ok: false, rowsWritten: 0, error: "timeout" });
    await run();
    expect(ledger.selections).toHaveBeenCalledTimes(2);
    expect(log.mock.calls[0][0]).toBe("[on-the-clock/sync] draft-selections write failed for draft 123456");
  });

  it("logs an unanswered first draft lookup", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    sleeper.getSleeperDraft.mockResolvedValue(null);
    await performDraftSync(admin, { draftId: "123456", cooldownSeconds: 30, lockSeconds: 20 });
    expect(log.mock.calls[0][0]).toBe("[on-the-clock/sync] Sleeper draft request failed for draft 123456");
  });

  it("logs why a sync failed, with the draft id", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    sleeper.getSleeperDraftPicksOrNull.mockResolvedValue(null);
    cache.releaseSync.mockRejectedValueOnce(new Error("release broke"));
    expect((await run()).status).toBe("error");
    expect(log.mock.calls.map((c) => c[0])).toEqual([
      "[on-the-clock/sync] sync failed for draft 123456",
      "[on-the-clock/sync] lock release failed for draft 123456",
    ]);
  });
});
