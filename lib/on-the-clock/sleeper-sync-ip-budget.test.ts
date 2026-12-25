import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The per-IP budget and the unhinted Sleeper lookup.
 *
 * A draft with no cached row reaches performDraftSync with no league hint, and
 * the hint is then read from Sleeper BEFORE the per-draft claim. That request
 * has to be counted against the caller's network first, or a caller walking
 * made-up draft ids spends one Sleeper request per id with nothing limiting it.
 */

vi.mock("server-only", () => ({}));

const sleeper = vi.hoisted(() => ({
  getSleeperDraft: vi.fn(),
  getSleeperDraftAutopickers: vi.fn(async () => null),
  getSleeperDraftPicksOrNull: vi.fn(async () => null),
  lookupSleeperLeague: vi.fn(async () => ({ status: "failed" })),
  getSleeperLeagueUsersOrNull: vi.fn(async () => []),
  getSleeperRostersOrNull: vi.fn(async () => []),
  getSleeperTradedPicksOrNull: vi.fn(async () => []),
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

const admin = {} as Parameters<typeof performDraftSync>[0];
const base = { draftId: "123456", cooldownSeconds: 30, lockSeconds: 20 };

beforeEach(() => {
  vi.clearAllMocks();
  cache.readDraftCache.mockResolvedValue(null);
  cache.claimIpBudget.mockResolvedValue(true);
  cache.claimSync.mockResolvedValue({
    claimed: false,
    lockedByOther: false,
    lastSyncedAt: null,
    cooldownRemainingSeconds: 10,
  });
  sleeper.getSleeperDraft.mockResolvedValue(null);
});

describe("performDraftSync, the per-IP budget", () => {
  it("refuses an unhinted lookup from a network over budget, with no Sleeper request", async () => {
    cache.claimIpBudget.mockResolvedValue(false);
    const outcome = await performDraftSync(admin, { ...base, ipKey: "ip:1" });
    expect(outcome.status).toBe("rate-limited");
    expect(sleeper.getSleeperDraft).not.toHaveBeenCalled();
    expect(cache.claimSync).not.toHaveBeenCalled();
    // No lock was taken, so there is none to release.
    expect(cache.releaseSync).not.toHaveBeenCalled();
  });

  it("fails closed when the budget check itself throws", async () => {
    cache.claimIpBudget.mockRejectedValue(new Error("down"));
    const outcome = await performDraftSync(admin, { ...base, ipKey: "ip:1" });
    expect(outcome.status).toBe("rate-limited");
    expect(sleeper.getSleeperDraft).not.toHaveBeenCalled();
  });

  it("charges the budget once, then makes the unhinted lookup", async () => {
    const outcome = await performDraftSync(admin, { ...base, ipKey: "ip:1" });
    expect(cache.claimIpBudget).toHaveBeenCalledTimes(1);
    expect(sleeper.getSleeperDraft).toHaveBeenCalledTimes(1);
    // An unknown draft id: Sleeper has nothing, and nothing is claimed.
    expect(outcome.status).toBe("error");
    expect(cache.claimSync).not.toHaveBeenCalled();
  });

  it("does not charge twice when the unhinted lookup goes on to win the claim", async () => {
    sleeper.getSleeperDraft.mockResolvedValue({
      draft_id: "123456",
      league_id: "999",
      season: "2026",
    });
    cache.claimSync.mockResolvedValue({
      claimed: true,
      lockedByOther: false,
      lastSyncedAt: null,
      cooldownRemainingSeconds: 0,
    });
    await performDraftSync(admin, { ...base, ipKey: "ip:1" }).catch(() => undefined);
    expect(cache.claimSync).toHaveBeenCalledTimes(1);
    expect(cache.claimIpBudget).toHaveBeenCalledTimes(1);
  });

  it("charges nothing for a hinted call that the cooldown denies", async () => {
    const outcome = await performDraftSync(admin, {
      ...base,
      leagueId: "999",
      season: "2026",
      ipKey: "ip:1",
    });
    expect(outcome.status).toBe("cooldown");
    expect(cache.claimIpBudget).not.toHaveBeenCalled();
    expect(sleeper.getSleeperDraft).not.toHaveBeenCalled();
  });

  it("makes the unhinted lookup uncounted when no ipKey is given", async () => {
    await performDraftSync(admin, base);
    expect(cache.claimIpBudget).not.toHaveBeenCalled();
    expect(sleeper.getSleeperDraft).toHaveBeenCalledTimes(1);
  });
});
