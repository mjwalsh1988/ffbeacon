import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/league-pulse", async (importOriginal) => ({
  captureIsOwed: (await importOriginal<typeof import("@/lib/league-pulse")>()).captureIsOwed,
  scoresAreMissing: (await importOriginal<typeof import("@/lib/league-pulse")>()).scoresAreMissing,
  readCaptureState: vi.fn(async () => null),
  isLeaguePulseFresh: vi.fn(() => false),
  pulseLeagueCore: vi.fn(),
  pulseLeagueDerived: vi.fn(async () => ({ transactions: 0, scoresFailed: false })),
}));

vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: vi.fn(async () => true),
}));

import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import {
  isLeaguePulseFresh,
  pulseLeagueCore,
  pulseLeagueDerived,
  readCaptureState,
} from "@/lib/league-pulse";
import { refreshStaleLeagues, syncLeagueOnDemand } from "./league-on-demand-sync";

/** Stored row for the freshness check, a claim that always succeeds, and a release. */
function fakeAdmin(stored: Record<string, unknown> | null, rows: Array<Record<string, unknown>> = []) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: stored, error: null }) }),
        in: async () => ({ data: rows, error: null }),
      }),
    }),
    rpc: async (name: string) =>
      name === "try_claim_league_sync" ? { data: { claimed: true }, error: null } : { data: null, error: null },
  } as never;
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("syncLeagueOnDemand", () => {
  it("asks for a finished league to be synced once it is stale", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValue({
      ok: false,
      error: "Sleeper league fetch failed",
      sleeperLeagueId: "L1",
      reason: "sleeper_failed",
    });
    const admin = fakeAdmin({ last_pulsed_at: null, pulse_status: "complete", frozen_at: null });
    await syncLeagueOnDemand(admin, "L1", "actor");
    expect(pulseLeagueCore).toHaveBeenCalledWith(admin, "L1", { resyncSettled: true });
  });

  it("answers a frozen league from storage without syncing", async () => {
    const outcome = await syncLeagueOnDemand(fakeAdmin({ frozen_at: "2026-11-13T00:00:00Z" }), "L1", "actor");
    expect(outcome).toEqual({ ok: true, cached: true });
    expect(pulseLeagueCore).not.toHaveBeenCalled();
  });

  it("calls a Sleeper timeout a temporary failure, not a missing league", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValue({
      ok: false,
      error: "Sleeper league fetch failed",
      sleeperLeagueId: "L1",
      reason: "sleeper_failed",
    });
    const outcome = await syncLeagueOnDemand(fakeAdmin(null), "L1", "actor");
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe("failed");
    expect(outcome.retryInSeconds).toBeGreaterThan(0);
    expect(outcome.error).not.toMatch(/could not find/i);
  });

  it("still reports a real not-found as not found", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValue({
      ok: false,
      error: "Sleeper league not found",
      sleeperLeagueId: "L1",
      reason: "not_found",
    });
    const outcome = await syncLeagueOnDemand(fakeAdmin(null), "L1", "actor");
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe("not_found");
  });

  it("honors syncFailed: no derived pass, and a temporary failure", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValue({
      ok: true,
      leagueRowId: "row",
      sleeperLeagueId: "L1",
      season: 2026,
      cached: true,
      counts: { rosters: 0, users: 0 },
      league: null,
      syncFailed: "Sleeper did not answer for: rosters",
    });
    const outcome = await syncLeagueOnDemand(fakeAdmin(null), "L1", "actor");
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe("failed");
    expect(pulseLeagueDerived).not.toHaveBeenCalled();
  });
});

describe("releasing the slot", () => {
  it("names the claim it was given, so it cannot free a newer one", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValue({
      ok: false,
      error: "Sleeper league not found",
      sleeperLeagueId: "L1",
      reason: "not_found",
    });
    const claimedAt = "2026-12-30T12:00:00.123456+00:00";
    const admin = fakeAdmin(null);
    const rpc = vi.spyOn(admin as { rpc: (name: string, args: unknown) => unknown }, "rpc");
    rpc.mockResolvedValueOnce({ data: { claimed: true, claimed_at: claimedAt }, error: null });
    await syncLeagueOnDemand(admin, "L1", "user:u1");
    expect(rpc.mock.calls[1]).toEqual([
      "release_league_sync_claim",
      { p_actor_key: "user:u1", p_claimed_at: claimedAt },
    ]);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});

describe("the budget signed-out callers share", () => {
  const failed = {
    ok: false as const,
    error: "Sleeper league fetch failed",
    sleeperLeagueId: "L1",
    reason: "sleeper_failed" as const,
  };

  it("refuses a guest once it is used up, and releases their slot", async () => {
    vi.mocked(claimRateLimitSlot).mockResolvedValueOnce(false);
    const admin = fakeAdmin(null);
    const rpc = vi.spyOn(admin as { rpc: (name: string) => unknown }, "rpc");
    const outcome = await syncLeagueOnDemand(admin, "L1", "ip:abc");
    expect(outcome).toMatchObject({ ok: false, reason: "busy", retryInSeconds: 300 });
    expect(pulseLeagueCore).not.toHaveBeenCalled();
    expect(rpc.mock.calls.map((call) => call[0])).toEqual([
      "try_claim_league_sync",
      "release_league_sync",
    ]);
  });

  it("never counts a signed-in member", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValue(failed);
    await syncLeagueOnDemand(fakeAdmin(null), "L1", "user:u1");
    expect(claimRateLimitSlot).not.toHaveBeenCalled();
  });

  it("costs a guest nothing for a frozen league", async () => {
    await syncLeagueOnDemand(fakeAdmin({ frozen_at: "2026-11-13T00:00:00Z" }), "L1", "ip:abc");
    expect(claimRateLimitSlot).not.toHaveBeenCalled();
  });
});

describe("syncLeagueOnDemand on a fresh stored copy", () => {
  const press = async (
    status: string | null,
    calculateIfMissing = true,
    attemptedAt: string | null = null,
  ) => {
    vi.mocked(isLeaguePulseFresh).mockReturnValueOnce(true);
    const admin = fakeAdmin({
      id: "row",
      frozen_at: null,
      last_pulsed_at: null,
      power_pulse_status: status,
      power_pulse_attempted_at: attemptedAt,
    });
    const rpc = vi.spyOn(admin as { rpc: (name: string) => unknown }, "rpc");
    const outcome = await syncLeagueOnDemand(admin, "L1", "actor", { calculateIfMissing });
    expect(outcome).toEqual({ ok: true, cached: true });
    expect(pulseLeagueCore).not.toHaveBeenCalled();
    return { admin, claims: rpc.mock.calls.map((call) => call[0]) };
  };

  it.each([null, "error", "skipped"])(
    "runs only the derived step, under the claim, when the status is %s",
    async (status) => {
      const { admin, claims } = await press(status);
      expect(pulseLeagueDerived).toHaveBeenCalledWith(admin, "row", { resynced: false });
      expect(claims).toEqual(["try_claim_league_sync", "release_league_sync"]);
    },
  );

  it.each(["error", "skipped"])(
    "does nothing while a %s run is inside its retry window",
    async (status) => {
      const { claims } = await press(status, true, new Date().toISOString());
      expect(pulseLeagueDerived).not.toHaveBeenCalled();
      expect(claims).toEqual([]);
    },
  );

  it.each(["error", "skipped"])("runs again once the %s retry window has passed", async (status) => {
    const { admin } = await press(status, true, new Date(Date.now() - 60 * 60 * 1000).toISOString());
    expect(pulseLeagueDerived).toHaveBeenCalledWith(admin, "row", { resynced: false });
  });

  it.each(["ok", "settled"])("does nothing when the status is %s", async (status) => {
    const { claims } = await press(status);
    expect(pulseLeagueDerived).not.toHaveBeenCalled();
    expect(claims).toEqual([]);
  });

  it.each([
    ["draft pending with empty rosters", "pre_draft", 60_000, true],
    ["no published schedule", "drafting", 60_000, true],
    ["draft pending with empty rosters", "pre_draft", -60_000, false],
    ["no published schedule", "complete", 60_000, false],
    ["no regular season games remaining from week 17", "in_season", 60_000, false],
  ])(
    "for a settled '%s' on a %s league synced %i ms after the run, calculates: %s",
    async (reason, leagueStatus, syncedAfterMs, runs) => {
      vi.mocked(isLeaguePulseFresh).mockReturnValueOnce(true);
      const attempted = Date.now() - 120_000;
      const admin = fakeAdmin({
        id: "row",
        status: leagueStatus,
        frozen_at: null,
        last_pulsed_at: new Date(attempted + syncedAfterMs).toISOString(),
        power_pulse_status: "settled",
        power_pulse_detail: `${reason} [settled season=2026 week=1 playoffStart=15]`,
        power_pulse_attempted_at: new Date(attempted).toISOString(),
      });
      await syncLeagueOnDemand(admin, "L1", "actor", { calculateIfMissing: true });
      expect(vi.mocked(pulseLeagueDerived).mock.calls.length).toBe(runs ? 1 : 0);
    },
  );

  const owedState = (attemptedAt: string | null) => ({
    last_pulsed_at: new Date(Date.now() - 60_000).toISOString(),
    capture_completed_at: null,
    capture_attempted_at: attemptedAt,
    frozen_at: null,
  });

  it("takes a capture the league is still owed before saying it synced", async () => {
    vi.mocked(readCaptureState).mockResolvedValueOnce(owedState(null));
    const { admin } = await press("ok");
    expect(pulseLeagueDerived).toHaveBeenCalledWith(admin, "row", { resynced: false });
  });

  it("leaves an owed capture alone inside the retry gap", async () => {
    vi.mocked(readCaptureState).mockResolvedValueOnce(owedState(new Date().toISOString()));
    const { claims } = await press("ok");
    expect(pulseLeagueDerived).not.toHaveBeenCalled();
    expect(claims).toEqual([]);
  });

  it("does not calculate for a caller that did not ask", async () => {
    const { claims } = await press(null, false);
    expect(pulseLeagueDerived).not.toHaveBeenCalled();
    expect(claims).toEqual([]);
  });
});

describe("refreshStaleLeagues", () => {
  it("asks for a finished league to be synced once it is stale", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValue({
      ok: false,
      error: "Sleeper league fetch failed",
      sleeperLeagueId: "L1",
      reason: "sleeper_failed",
    });
    const admin = fakeAdmin(null, [
      { sleeper_league_id: "L1", last_pulsed_at: null, pulse_status: "complete", frozen_at: null },
    ]);
    await refreshStaleLeagues(admin, ["L1"], { derived: false, max: 5, concurrency: 1 });
    expect(pulseLeagueCore).toHaveBeenCalledWith(admin, "L1", { resyncSettled: true });
  });

  it("counts a league Sleeper did not fully answer for as failed", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValue({
      ok: true,
      leagueRowId: "row",
      sleeperLeagueId: "L1",
      season: 2026,
      cached: true,
      counts: { rosters: 0, users: 0 },
      league: null,
      syncFailed: "Sleeper did not answer for: rosters",
    });
    const admin = fakeAdmin(null, [
      { sleeper_league_id: "L1", last_pulsed_at: null, pulse_status: "error", frozen_at: null },
    ]);
    const result = await refreshStaleLeagues(admin, ["L1"], { derived: true, max: 5, concurrency: 1 });
    expect(result).toEqual({
      refreshed: 0,
      failed: 1,
      outdated: [{ name: undefined, lastSyncedAt: null }],
      checkFailed: false,
    });
    expect(pulseLeagueDerived).not.toHaveBeenCalled();
  });

  it("never refreshes a frozen league", async () => {
    const admin = fakeAdmin(null, [
      { sleeper_league_id: "L1", last_pulsed_at: null, pulse_status: "complete", frozen_at: "2026-11-13T00:00:00Z" },
    ]);
    const result = await refreshStaleLeagues(admin, ["L1"], { derived: false, max: 5, concurrency: 1 });
    expect(result).toEqual({ refreshed: 0, failed: 0, outdated: [], checkFailed: false });
    expect(pulseLeagueCore).not.toHaveBeenCalled();
  });
});

describe("refreshStaleLeagues, what it could not bring up to date", () => {
  const stale = (id: string, name: string, at: string) => ({
    sleeper_league_id: id,
    name,
    last_pulsed_at: at,
    pulse_status: "complete",
    frozen_at: null,
  });

  it("names the stale leagues past the cap", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValue({
      ok: true,
      leagueRowId: "row",
      sleeperLeagueId: "L1",
      season: 2026,
      cached: false,
      counts: { rosters: 0, users: 0 },
      league: null,
    });
    const admin = fakeAdmin(null, [
      stale("L2", "Newer", "2026-09-02T00:00:00Z"),
      stale("L1", "Older", "2026-09-01T00:00:00Z"),
    ]);
    const result = await refreshStaleLeagues(admin, ["L1", "L2"], { derived: false, max: 1, concurrency: 1 });
    expect(result.outdated).toEqual([{ name: "Newer", lastSyncedAt: "2026-09-02T00:00:00Z" }]);
  });

  it("says the check failed when the stored leagues cannot be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const admin = {
      from: () => ({ select: () => ({ in: async () => ({ data: null, error: { message: "down" } }) }) }),
    } as never;
    const result = await refreshStaleLeagues(admin, ["L1"], { derived: false, max: 5, concurrency: 1 });
    expect(result.checkFailed).toBe(true);
  });
});

describe("syncLeagueOnDemand when the scores did not come back", () => {
  it("is a temporary failure, not a sync that worked", async () => {
    vi.mocked(pulseLeagueCore).mockResolvedValue({
      ok: true,
      leagueRowId: "row",
      sleeperLeagueId: "L1",
      season: 2026,
      cached: false,
      counts: { rosters: 0, users: 0 },
      league: null,
    });
    vi.mocked(pulseLeagueDerived).mockResolvedValueOnce({ transactions: 0, scoresFailed: true });
    const outcome = await syncLeagueOnDemand(fakeAdmin(null), "L1", "user:u1");
    expect(outcome).toMatchObject({ ok: false, reason: "failed" });
  });
});

describe("a press after the scores were missed", () => {
  const capture = (capture_error: string | null) => ({
    last_pulsed_at: new Date().toISOString(),
    capture_completed_at: null,
    // Tried just now, so the page-view retry gap would say wait.
    capture_attempted_at: new Date().toISOString(),
    frozen_at: null,
    capture_error,
  });
  const press = () => {
    vi.mocked(isLeaguePulseFresh).mockReturnValueOnce(true);
    const admin = fakeAdmin({ id: "row", frozen_at: null, power_pulse_status: "ok" });
    const rpc = vi.spyOn(admin as { rpc: (name: string) => unknown }, "rpc");
    return { admin, rpc, outcome: syncLeagueOnDemand(admin, "L1", "user:u1", { calculateIfMissing: true }) };
  };

  it("pulls again at once, and says so when the scores fail again", async () => {
    vi.mocked(readCaptureState).mockResolvedValueOnce(capture("incomplete: matchups"));
    vi.mocked(pulseLeagueDerived).mockResolvedValueOnce({ transactions: 0, scoresFailed: true });
    const { admin, outcome } = press();
    expect(await outcome).toMatchObject({ ok: false, reason: "failed" });
    expect(pulseLeagueDerived).toHaveBeenCalledWith(admin, "row", { resynced: true });
  });

  it("answers from storage with no claim when nothing is recorded", async () => {
    vi.mocked(readCaptureState).mockResolvedValueOnce(capture(null));
    const { rpc, outcome } = press();
    expect(await outcome).toEqual({ ok: true, cached: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(pulseLeagueDerived).not.toHaveBeenCalled();
  });
});
