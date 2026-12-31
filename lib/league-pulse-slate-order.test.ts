/**
 * The matchup sync inside the shared derived pass: once per pass that pulls,
 * handed to Power Pulse, and awaited by neither the rankings nor the capture's
 * transaction request.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { currentNflSeason } from "@/lib/nfl-season";

const slate = { ok: true, failedWeeks: [], recheckFailedWeeks: [], finalWeeksChanged: [] };

vi.mock("@/lib/league-matchups", async (load) => ({
  ...(await load<typeof import("@/lib/league-matchups")>()),
  syncLeagueSlate: vi.fn(),
}));
vi.mock("@/lib/league-power-pulse", async (load) => ({
  ...(await load<typeof import("@/lib/league-power-pulse")>()),
  refreshPowerPulse: vi.fn(),
}));
vi.mock("@/lib/league-power-rankings", async (load) => ({
  ...(await load<typeof import("@/lib/league-power-rankings")>()),
  calculateLeaguePowerRankings: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/league-activity/project", () => ({
  projectTransactionActivity: vi.fn(async () => 0),
  projectResultActivity: vi.fn(async () => 0),
}));
vi.mock("@/lib/league-draft-selections", () => ({
  captureLeagueDraftSelections: vi.fn(async () => ({ fetchFailures: 0, saveFailures: 0 })),
}));
vi.mock("@/lib/sleeper", async (load) => ({
  ...(await load<typeof import("@/lib/sleeper")>()),
  getAllSleeperTransactions: vi.fn(async () => []),
}));

import { pulseLeagueDerived } from "@/lib/league-pulse";
import { syncLeagueSlate } from "@/lib/league-matchups";
import { refreshPowerPulse } from "@/lib/league-power-pulse";
import { projectResultActivity } from "@/lib/league-activity/project";
import { getAllSleeperTransactions } from "@/lib/sleeper";
import { captureLeagueDraftSelections } from "@/lib/league-draft-selections";
import { calculateLeaguePowerRankings } from "@/lib/league-power-rankings";

const fresh = () => new Date().toISOString();

/** Every read answers with the one league row; transactions reads find none. */
function fakeClient(row: Record<string, unknown> = {}) {
  const league = {
    id: "lg",
    sleeper_league_id: "sl",
    season: Number(currentNflSeason()),
    status: "in_season",
    frozen_at: null,
    last_pulsed_at: fresh(),
    capture_completed_at: fresh(),
    capture_attempted_at: null,
    ...row,
  };
  return {
    from(table: string) {
      const data = table === "leagues" ? league : null;
      const builder: unknown = new Proxy(
        {},
        {
          get: (_target, name: string) =>
            name === "then"
              ? (resolve: (value: unknown) => unknown) => resolve({ data, count: 0, error: null })
              : () => builder,
        },
      );
      return builder;
    },
  } as never;
}

const run = (id: string, options: { resynced?: boolean; force?: boolean }, row = {}) =>
  pulseLeagueDerived(fakeClient(row), id, { includePositionalWar: false, ...options });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(syncLeagueSlate).mockResolvedValue(slate as never);
});

describe("the derived pass and the matchup slate", () => {
  it("syncs once on a real resync and gives Power Pulse the result", async () => {
    await run("resync", { resynced: true });
    expect(syncLeagueSlate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(refreshPowerPulse).mock.calls[0][2]).toMatchObject({ slate });
    expect(vi.mocked(projectResultActivity).mock.calls[0][4]).toMatchObject({ compareAll: true });
  });

  it("holds Power Pulse for the slate, and not the transaction request", async () => {
    let finish: () => void = () => {};
    vi.mocked(syncLeagueSlate).mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(slate as never);
      }),
    );
    const done = run("slow", { resynced: true });
    await vi.waitFor(() => expect(getAllSleeperTransactions).toHaveBeenCalled());
    expect(refreshPowerPulse).not.toHaveBeenCalled();
    finish();
    await done;
    expect(refreshPowerPulse).toHaveBeenCalledTimes(1);
  });

  it("does not sync on a cached view", async () => {
    await run("cached", {});
    expect(syncLeagueSlate).not.toHaveBeenCalled();
    expect(vi.mocked(refreshPowerPulse).mock.calls[0][2]).toMatchObject({ slate: null });
    expect(vi.mocked(projectResultActivity).mock.calls[0][4]).toMatchObject({ compareAll: false });
  });

  it("does not sync a frozen league, and still compares its results", async () => {
    await run("frozen", { resynced: true }, { frozen_at: fresh() });
    expect(syncLeagueSlate).not.toHaveBeenCalled();
    expect(vi.mocked(projectResultActivity).mock.calls[0][4]).toMatchObject({ compareAll: true });
  });

  it.each([
    ["every week landed", slate, false],
    ["a week did not answer", { ...slate, ok: false, failedWeeks: [3] }, true],
    ["only a recheck failed", { ...slate, recheckFailedWeeks: [3] }, false],
  ])("reports scoresFailed when %s", async (label, result, scoresFailed) => {
    vi.mocked(syncLeagueSlate).mockResolvedValue(result as never);
    expect((await run(`scores ${label}`, { resynced: true })).scoresFailed).toBe(scoresFailed);
  });

  it("syncs a past season's slate once, forced and whole", async () => {
    await run("past", { resynced: true }, { season: Number(currentNflSeason()) - 1 });
    expect(syncLeagueSlate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(syncLeagueSlate).mock.calls[0][2]).toEqual({ force: true, past: true });
  });

  it("syncs when a capture is still owed", async () => {
    await run("owed", {}, { capture_completed_at: null });
    expect(syncLeagueSlate).toHaveBeenCalledTimes(1);
  });
});

describe("onCaptured", () => {
  const hold = () => {
    let release: () => void = () => {};
    const promise = new Promise<never>((resolve) => {
      release = () => resolve({ ok: true, fetchFailures: 0, saveFailures: 0 } as never);
    });
    return { promise, release };
  };
  const start = (id: string, options: { resynced?: boolean }, row = {}) => {
    const onCaptured = vi.fn();
    const done = pulseLeagueDerived(fakeClient(row), id, {
      includePositionalWar: false,
      onCaptured,
      ...options,
    });
    return { done, onCaptured };
  };

  it("fires after the capture, and before the rankings and Power Pulse finish", async () => {
    const draftPicks = hold();
    const rankings = hold();
    const powerPulse = hold();
    vi.mocked(captureLeagueDraftSelections).mockReturnValueOnce(draftPicks.promise);
    vi.mocked(calculateLeaguePowerRankings).mockReturnValueOnce(rankings.promise);
    vi.mocked(refreshPowerPulse).mockReturnValueOnce(powerPulse.promise);

    const { done, onCaptured } = start("captured order", { resynced: true });
    await vi.waitFor(() => {
      expect(captureLeagueDraftSelections).toHaveBeenCalled();
      expect(calculateLeaguePowerRankings).toHaveBeenCalled();
      expect(refreshPowerPulse).toHaveBeenCalled();
    });
    expect(onCaptured).not.toHaveBeenCalled();

    draftPicks.release();
    // The rankings and Power Pulse are both still held here.
    await vi.waitFor(() => expect(onCaptured).toHaveBeenCalledTimes(1));
    expect(onCaptured).toHaveBeenCalledWith("ok");

    rankings.release();
    powerPulse.release();
    await done;
    expect(onCaptured).toHaveBeenCalledTimes(1);
  });

  it("says failed when the transactions did not come back", async () => {
    vi.mocked(getAllSleeperTransactions).mockRejectedValueOnce(new Error("no answer"));
    const { done, onCaptured } = start("captured no transactions", { resynced: true });
    await done;
    expect(onCaptured).toHaveBeenCalledWith("failed");
  });

  it("says failed when a draft did not come back", async () => {
    vi.mocked(captureLeagueDraftSelections).mockResolvedValueOnce({
      fetchFailures: 1,
      saveFailures: 0,
    } as never);
    const { done, onCaptured } = start("captured no draft", { resynced: true });
    await done;
    expect(onCaptured).toHaveBeenCalledWith("failed");
  });

  it("does not count missing matchup scores as missing moves", async () => {
    vi.mocked(syncLeagueSlate).mockResolvedValue({ ...slate, ok: false, failedWeeks: [3] } as never);
    const { done, onCaptured } = start("captured no scores", { resynced: true });
    await done;
    expect(onCaptured).toHaveBeenCalledWith("ok");
  });

  it("says when the pass had nothing to pull", async () => {
    const { done, onCaptured } = start("captured warm", {});
    await done;
    expect(onCaptured).toHaveBeenCalledWith("not_pulled");
  });
});
