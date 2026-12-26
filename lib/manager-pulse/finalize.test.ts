import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/*
 * finalize.ts orchestrates four pure/impure collaborators: load, engine,
 * tendencies and fingerprint. Mocking them here means these tests exercise
 * ONLY the orchestration MPS-T040 describes (the write, the close, the delete, and the never-throws
 * guarantee), not the engine's own arithmetic, which is covered elsewhere.
 */
vi.mock("./load", () => ({ loadManagerPulseInput: vi.fn() }));
vi.mock("./engine", () => ({ computeFootprint: vi.fn() }));
vi.mock("./tendencies", () => ({
  buildTendency: vi.fn(),
  tendencySamples: vi.fn(() => ({ dynasty: 0, redraft: 0 })),
}));
vi.mock("./fingerprint", () => ({ managerPulseFingerprint: vi.fn() }));

import { loadManagerPulseInput } from "./load";
import { computeFootprint } from "./engine";
import { buildTendency } from "./tendencies";
import { managerPulseFingerprint } from "./fingerprint";
import { finalizeManagerPulseRun, sweepAbandonedPendingRuns, PENDING_RUN_ABANDON_MS } from "./finalize";
import { getManagerFootprint } from "./service";
import { DEFAULT_MANAGER_PULSE_SETTINGS } from "./default-settings";
import type { ManagerPulseInput } from "./input-types";
import type { ManagerReport, ManagerTendency } from "./types";

const mockLoad = vi.mocked(loadManagerPulseInput);
const mockCompute = vi.mocked(computeFootprint);
const mockBuildTendency = vi.mocked(buildTendency);
const mockFingerprint = vi.mocked(managerPulseFingerprint);

/* -------------------------------------------------------------------------- */
/* A minimal fake PostgREST client, keyed by table and operation              */
/* -------------------------------------------------------------------------- */

type FakeResponse = { data: unknown; error: { message: string } | null };
type TableHandlers = {
  select?: () => FakeResponse;
  upsert?: (payload: unknown, opts?: unknown) => FakeResponse;
  update?: (payload: unknown) => FakeResponse;
  delete?: () => FakeResponse;
};
type RecordedCall = { table: string; op: "select" | "upsert" | "update" | "delete"; args: unknown[] };

function makeFakeAdmin(handlers: Record<string, TableHandlers>) {
  const calls: RecordedCall[] = [];

  class Chain implements PromiseLike<FakeResponse> {
    constructor(private readonly resolve: () => FakeResponse) {}
    select() {
      return this;
    }
    eq() {
      return this;
    }
    in() {
      return this;
    }
    lt() {
      return this;
    }
    range() {
      return this;
    }
    order() {
      return this;
    }
    limit() {
      return this;
    }
    maybeSingle() {
      return Promise.resolve(this.resolve());
    }
    then<A, B>(
      onOk?: ((value: FakeResponse) => A | PromiseLike<A>) | null,
      onErr?: ((reason: unknown) => B | PromiseLike<B>) | null,
    ): PromiseLike<A | B> {
      return Promise.resolve(this.resolve()).then(onOk, onErr);
    }
  }

  const admin = {
    calls,
    from(table: string) {
      const h = handlers[table];
      if (!h) throw new Error(`fake admin: no handler for table ${table}`);
      return {
        select: (...args: unknown[]) => {
          calls.push({ table, op: "select", args });
          return new Chain(() => (h.select ? h.select() : { data: null, error: null }));
        },
        upsert: (payload: unknown, opts?: unknown) => {
          calls.push({ table, op: "upsert", args: [payload, opts] });
          return new Chain(() => (h.upsert ? h.upsert(payload, opts) : { data: null, error: null }));
        },
        update: (payload: unknown) => {
          calls.push({ table, op: "update", args: [payload] });
          return new Chain(() => (h.update ? h.update(payload) : { data: null, error: null }));
        },
        delete: () => {
          calls.push({ table, op: "delete", args: [] });
          return new Chain(() => (h.delete ? h.delete() : { data: null, error: null }));
        },
      };
    },
  };

  return { admin: admin as unknown as SupabaseClient<Database>, calls };
}

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const RUN_ROW = {
  sleeper_user_id: "u1",
  sleeper_handle: "someone",
  season_from: 2023,
  season_to: 2026,
};

function runLeagueRows(statuses: string[]) {
  return {
    data: statuses.map((status, i) => ({
      sleeper_league_id: `L${i}`,
      season: 2026,
      league_name: `League ${i}`,
      league_category: "dynasty",
      status,
    })),
    error: null,
  };
}

const FAKE_INPUT = {
  leagueSeasons: [{ sleeperLeagueId: "L0", season: 2026 }],
  moves: [],
  drafts: [],
  weeklyMoves: [],
} as unknown as ManagerPulseInput;

function fakeReport(avatarUrl: string | null = null): ManagerReport {
  return {
    identity: {
      sleeperUserId: "u1",
      handle: "someone",
      avatarUrl,
      seasonsCovered: 1,
      leagueSeasonsFound: 1,
      splits: { dynasty: 1, redraft: 0, bestBallDynasty: 0, bestBallRedraft: 0 },
      firstSeasonSeen: 2023,
    },
    counts: { leagueSeasons: 1, dynasty: 1, redraft: 0 },
    generatedAt: "2026-01-01T00:00:00.000Z",
    modelVersion: DEFAULT_MANAGER_PULSE_SETTINGS.modelVersion,
  } as unknown as ManagerReport;
}

const FAKE_TENDENCY = { sleeperUserId: "u1", seasonsCovered: 1 } as unknown as ManagerTendency;

beforeEach(() => {
  mockLoad.mockReset();
  mockCompute.mockReset();
  mockBuildTendency.mockReset();
  mockFingerprint.mockReset();
  mockLoad.mockResolvedValue(FAKE_INPUT);
  mockBuildTendency.mockReturnValue(FAKE_TENDENCY);
});

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("finalizeManagerPulseRun", () => {
  it("stores the rebuild even when the fingerprint matches, so the report is fresh again", async () => {
    mockCompute.mockImplementation((_input, generatedAt) => ({ ...fakeReport(), generatedAt }));
    mockFingerprint.mockReturnValue("same-fingerprint");

    // A stored row long past its TTL, updated by whatever finalize writes.
    let row = {
      report: fakeReport(),
      fingerprint: "same-fingerprint",
      generated_at: "2026-01-01T00:00:00.000Z",
    };
    const { admin, calls } = makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: RUN_ROW, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: {
        select: () => ({ data: row, error: null }),
        upsert: (payload) => {
          row = payload as typeof row;
          return { data: null, error: null };
        },
      },
      manager_pulse_tendencies: { upsert: () => ({ data: null, error: null }) },
      manager_pulse_run_leagues: { select: () => runLeagueRows(["done"]) },
      manager_pulse_live_reports: { delete: () => ({ data: null, error: null }) },
    });

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    const tendencyWrite = calls.find((c) => c.table === "manager_pulse_tendencies" && c.op === "upsert");
    expect((tendencyWrite!.args[0] as { generated_at: string }).generated_at).toBe(row.generated_at);
    expect(calls.some((c) => c.table === "manager_pulse_live_reports" && c.op === "delete")).toBe(true);

    const page = await getManagerFootprint(
      admin,
      "reader",
      { sleeperUserId: "u1", handle: "someone" },
      {
        ...DEFAULT_MANAGER_PULSE_SETTINGS,
        capture: { ...DEFAULT_MANAGER_PULSE_SETTINGS.capture, adminBypassThrottle: false },
      },
    );
    expect(page).toMatchObject({ status: "ready", stale: false, generatedAt: row.generated_at });
  });

  it("closes the run as error when the compute step throws, never propagating", async () => {
    mockLoad.mockRejectedValue(new Error("sleeper is down"));

    const { admin, calls } = makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: RUN_ROW, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: {
        select: () => ({ data: null, error: null }),
      },
      manager_pulse_run_leagues: {
        select: () => runLeagueRows(["done"]),
      },
    });

    await expect(finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS)).resolves.toBeUndefined();

    const runUpdate = calls.find((c) => c.table === "manager_pulse_runs" && c.op === "update");
    expect(runUpdate).toBeDefined();
    const payload = runUpdate!.args[0] as { status: string; detail: string | null };
    expect(payload.status).toBe("error");
    expect(payload.detail).toBe("The report could not be built.");
  });

  it("on success, writes the cache and tendency rows and deletes the live report", async () => {
    const report = fakeReport("http://avatar.example/u1.png");
    mockCompute.mockReturnValue(report);
    mockFingerprint.mockReturnValue("new-fingerprint");

    const { admin, calls } = makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: RUN_ROW, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: {
        select: () => ({ data: null, error: null }),
        upsert: () => ({ data: null, error: null }),
      },
      manager_pulse_tendencies: {
        upsert: () => ({ data: null, error: null }),
      },
      manager_pulse_run_leagues: {
        select: () => runLeagueRows(["done", "fresh"]),
      },
      manager_pulse_live_reports: {
        delete: () => ({ data: null, error: null }),
      },
    });

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    const cacheWrite = calls.find((c) => c.table === "manager_pulse_cache" && c.op === "upsert");
    expect(cacheWrite).toBeDefined();
    expect((cacheWrite!.args[0] as { sleeper_user_id: string }).sleeper_user_id).toBe("u1");

    const tendencyWrite = calls.find((c) => c.table === "manager_pulse_tendencies" && c.op === "upsert");
    expect(tendencyWrite).toBeDefined();

    const runUpdate = calls.find((c) => c.table === "manager_pulse_runs" && c.op === "update");
    expect((runUpdate!.args[0] as { status: string }).status).toBe("complete");

    const liveDelete = calls.find((c) => c.table === "manager_pulse_live_reports" && c.op === "delete");
    expect(liveDelete).toBeDefined();

    // avatarUrl came from null (no prior cache), never a re-resolved handle.
    expect(mockLoad).toHaveBeenCalledWith(
      admin,
      expect.objectContaining({ avatarUrl: null, sleeperUserId: "u1", handle: "someone" }),
    );
  });

  it("resolves avatarUrl from the newest cached report's identity rather than re-resolving the handle", async () => {
    mockCompute.mockReturnValue(fakeReport("http://avatar.example/cached.png"));
    mockFingerprint.mockReturnValue("new-fingerprint");

    const { admin } = makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: RUN_ROW, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: {
        select: () => ({
          data: {
            report: fakeReport("http://avatar.example/cached.png"),
            fingerprint: "old-fingerprint",
            generated_at: "2026-01-01T00:00:00.000Z",
          },
          error: null,
        }),
        upsert: () => ({ data: null, error: null }),
      },
      manager_pulse_tendencies: { upsert: () => ({ data: null, error: null }) },
      manager_pulse_run_leagues: { select: () => runLeagueRows(["done"]) },
      manager_pulse_live_reports: { delete: () => ({ data: null, error: null }) },
    });

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    expect(mockLoad).toHaveBeenCalledWith(
      admin,
      expect.objectContaining({ avatarUrl: "http://avatar.example/cached.png" }),
    );
  });

  it("closes the run as complete, with the empty-window detail, when the run has no league-seasons", async () => {
    const { admin, calls } = makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: RUN_ROW, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: { select: () => ({ data: null, error: null }) },
      manager_pulse_run_leagues: { select: () => ({ data: [], error: null }) },
      manager_pulse_live_reports: { delete: () => ({ data: null, error: null }) },
    });

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    expect(mockLoad).not.toHaveBeenCalled();
    const runUpdate = calls.find((c) => c.table === "manager_pulse_runs" && c.op === "update");
    expect((runUpdate!.args[0] as { detail: string }).detail).toBe("No league-seasons in the window.");
  });

  it("closes the run as error, never throwing, when the run row cannot be read", async () => {
    const { admin, calls } = makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: null, error: { message: "not found" } }),
        update: () => ({ data: null, error: null }),
      },
    });

    await expect(finalizeManagerPulseRun(admin, "missing-run", DEFAULT_MANAGER_PULSE_SETTINGS)).resolves.toBeUndefined();

    const runUpdate = calls.find((c) => c.table === "manager_pulse_runs" && c.op === "update");
    expect((runUpdate!.args[0] as { status: string }).status).toBe("error");
  });
});

describe("finalizeManagerPulseRun coverage", () => {
  it("counts failed league-seasons into the input and withholds the tendency row", async () => {
    mockCompute.mockReturnValue(fakeReport());
    mockFingerprint.mockReturnValue("new-fingerprint");

    const { admin, calls } = makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: { ...RUN_ROW, leagues_skipped: 4 }, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: {
        select: () => ({ data: null, error: null }),
        upsert: () => ({ data: null, error: null }),
      },
      manager_pulse_tendencies: { upsert: () => ({ data: null, error: null }) },
      manager_pulse_run_leagues: { select: () => runLeagueRows(["done", "failed", "failed", "skipped"]) },
      manager_pulse_live_reports: { delete: () => ({ data: null, error: null }) },
    });

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    // Loader asked for the one league it can read, with the cap-dropped count.
    const loadArgs = mockLoad.mock.calls[0][1] as { leagueSeasons: unknown[]; leagueSeasonsSkipped: number };
    expect(loadArgs.leagueSeasons).toHaveLength(1);
    expect(loadArgs.leagueSeasonsSkipped).toBe(4);
    // The engine sees the failures (two failed rows plus one skipped row).
    const computeInput = mockCompute.mock.calls[0][0] as ManagerPulseInput;
    expect(computeInput.leagueSeasonsFailed).toBe(3);

    expect(calls.find((c) => c.table === "manager_pulse_cache" && c.op === "upsert")).toBeDefined();
    expect(calls.find((c) => c.table === "manager_pulse_tendencies")).toBeUndefined();
    expect(mockBuildTendency).not.toHaveBeenCalled();
  });

  it("closes as error, not as an empty window, when every league-season failed", async () => {
    const { admin, calls } = makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: RUN_ROW, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: { select: () => ({ data: null, error: null }) },
      manager_pulse_run_leagues: { select: () => runLeagueRows(["failed", "failed"]) },
      manager_pulse_live_reports: { delete: () => ({ data: null, error: null }) },
    });

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    expect(mockLoad).not.toHaveBeenCalled();
    const runUpdate = calls.find((c) => c.table === "manager_pulse_runs" && c.op === "update");
    expect((runUpdate!.args[0] as { status: string }).status).toBe("error");
  });

  it("records the underlying error server-side while the run keeps the generic detail", async () => {
    mockLoad.mockRejectedValue(new Error("relation does not exist"));

    const { admin, calls } = makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: RUN_ROW, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: { select: () => ({ data: null, error: null }) },
      manager_pulse_run_leagues: { select: () => runLeagueRows(["done"]) },
      manager_pulse_run_errors: { upsert: () => ({ data: null, error: null }) },
    });

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    const errorWrite = calls.find((c) => c.table === "manager_pulse_run_errors" && c.op === "upsert");
    expect(errorWrite).toBeDefined();
    const payload = errorWrite!.args[0] as { run_id: string; message: string };
    expect(payload.run_id).toBe("run-1");
    expect(payload.message).toBe("relation does not exist");

    const runUpdate = calls.find((c) => c.table === "manager_pulse_runs" && c.op === "update");
    expect((runUpdate!.args[0] as { detail: string }).detail).toBe("The report could not be built.");
  });
});

describe("a run that could not load every trade", () => {
  function setup(storedReport: ManagerReport, fingerprint = "old") {
    mockCompute.mockReturnValue(fakeReport());
    mockFingerprint.mockReturnValue("new");
    return makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: RUN_ROW, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: {
        select: () => ({
          data: { report: storedReport, fingerprint, generated_at: "2026-01-01T00:00:00.000Z" },
          error: null,
        }),
      },
      manager_pulse_tendencies: {},
      manager_pulse_run_leagues: { select: () => runLeagueRows(["done"]) },
      manager_pulse_live_reports: {},
    });
  }

  it("keeps the stored complete report, only marking it", async () => {
    mockLoad.mockResolvedValue({ ...FAKE_INPUT, leagueSeasonsTradesFailed: 2 });
    const { admin, calls } = setup({ ...fakeReport("kept"), limits: {} } as unknown as ManagerReport);

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    expect(calls.some((c) => c.op === "upsert")).toBe(false);
    const mark = calls.find((c) => c.table === "manager_pulse_cache" && c.op === "update");
    const payload = mark!.args[0] as { report: ManagerReport; generated_at?: string };
    expect(payload.report.identity.avatarUrl).toBe("kept");
    expect(payload.report.refreshFailedAt).toEqual(expect.any(String));
    expect(payload.generated_at).toBeUndefined();
  });

  it("replaces a stored report that was itself partial", async () => {
    mockLoad.mockResolvedValue({ ...FAKE_INPUT, leagueSeasonsTradesFailed: 2 });
    const { admin, calls } = setup({
      ...fakeReport(),
      limits: { leagueSeasonsTradesFailed: 1 },
    } as unknown as ManagerReport);

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    expect(calls.some((c) => c.table === "manager_pulse_cache" && c.op === "upsert")).toBe(true);
    expect(calls.some((c) => c.table === "manager_pulse_tendencies")).toBe(false);
  });

  it("rewrites a marked report once a run reads everything, even with the same fingerprint", async () => {
    const marked = { ...fakeReport(), refreshFailedAt: "2026-01-02T00:00:00.000Z" };
    const { admin, calls } = setup(marked, "new");

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    expect(calls.some((c) => c.table === "manager_pulse_cache" && c.op === "upsert")).toBe(true);
  });
});

describe("a write that fails", () => {
  function setup(failing: "manager_pulse_cache" | "manager_pulse_tendencies") {
    mockCompute.mockReturnValue(fakeReport());
    mockFingerprint.mockReturnValue("new");
    const upsert = (table: string) => () => ({
      data: null,
      error: table === failing ? { message: "disk full" } : null,
    });
    return makeFakeAdmin({
      manager_pulse_runs: { select: () => ({ data: RUN_ROW, error: null }) },
      manager_pulse_cache: { upsert: upsert("manager_pulse_cache") },
      manager_pulse_tendencies: { upsert: upsert("manager_pulse_tendencies") },
      manager_pulse_run_leagues: { select: () => runLeagueRows(["done"]) },
      manager_pulse_live_reports: {},
      manager_pulse_run_errors: {},
    });
  }
  const closedAs = (calls: { table: string; op: string; args: unknown[] }[]) =>
    calls
      .filter((c) => c.table === "manager_pulse_runs" && c.op === "update")
      .map((c) => (c.args[0] as { status: string }).status);
  const recorded = (calls: { table: string; args: unknown[] }[]) =>
    calls
      .filter((c) => c.table === "manager_pulse_run_errors")
      .map((c) => (c.args[0] as { message: string }).message);

  it("closes the run as error and keeps the live report when the report is not saved", async () => {
    const { admin, calls } = setup("manager_pulse_cache");
    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(closedAs(calls)).toEqual(["error"]);
    expect(recorded(calls)).toEqual(["report not saved: disk full"]);
    expect(calls.some((c) => c.table === "manager_pulse_live_reports")).toBe(false);
    expect(calls.some((c) => c.table === "manager_pulse_tendencies")).toBe(false);
  });

  it("still completes, and records why, when only the tendency row is not saved", async () => {
    const { admin, calls } = setup("manager_pulse_tendencies");
    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(closedAs(calls)).toEqual(["complete"]);
    expect(recorded(calls)).toEqual(["tendency not saved: disk full"]);
  });
});

describe("a partial history", () => {
  const pool = [{ playerId: "p1" }];

  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

  function setup(statuses: string[], stored: ManagerReport | null, skipped = 0, ageDays = 1) {
    mockCompute.mockReturnValue(fakeReport());
    mockFingerprint.mockReturnValue("new");
    mockLoad.mockResolvedValue({ ...FAKE_INPUT, avoidPool: pool } as unknown as ManagerPulseInput);
    return makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: { ...RUN_ROW, leagues_skipped: skipped }, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: {
        select: () => ({
          data: stored ? { report: stored, generated_at: daysAgo(ageDays) } : null,
          error: null,
        }),
      },
      manager_pulse_tendencies: {},
      manager_pulse_run_leagues: { select: () => runLeagueRows(statuses) },
      manager_pulse_live_reports: {},
    });
  }
  const computed = () => mockCompute.mock.calls[0][0] as ManagerPulseInput;

  it.each([
    ["a failed league", ["done", "failed"], 0],
    ["a league past the cap", ["done"], 2],
  ])("gives the engine no avoid pool after %s", async (_label, statuses, skipped) => {
    const { admin } = setup(statuses, null, skipped);
    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(computed().avoidPool).toEqual([]);
  });

  it("keeps the avoid pool when every league was read", async () => {
    const { admin } = setup(["done"], null);
    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(computed().avoidPool).toEqual(pool);
  });

  it("does not replace a complete report when a league failed", async () => {
    const { admin, calls } = setup(["done", "failed"], { ...fakeReport(), limits: {} } as unknown as ManagerReport);
    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(calls.some((c) => c.op === "upsert")).toBe(false);
    expect(calls.some((c) => c.table === "manager_pulse_cache" && c.op === "update")).toBe(true);
  });

  const complete = () => ({ ...fakeReport(), limits: {} }) as unknown as ManagerReport;
  const wroteReport = (calls: { table: string; op: string }[]) =>
    calls.some((c) => c.table === "manager_pulse_cache" && c.op === "upsert");

  it("replaces a complete report 4 days old when a league still fails", async () => {
    const { admin, calls } = setup(["done", "failed"], complete(), 0, 4);
    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(wroteReport(calls)).toBe(true);
    expect(calls.some((c) => c.table === "manager_pulse_tendencies")).toBe(false);
  });

  it("keeps a complete report 4 days old when trades failed to load", async () => {
    const { admin, calls } = setup(["done"], complete(), 0, 4);
    mockLoad.mockResolvedValue({ ...FAKE_INPUT, leagueSeasonsTradesFailed: 1 });
    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(wroteReport(calls)).toBe(false);
  });

  it("writes nothing when the stored report cannot be read", async () => {
    const { admin, calls } = makeFakeAdmin({
      manager_pulse_runs: {
        select: () => ({ data: RUN_ROW, error: null }),
        update: () => ({ data: null, error: null }),
      },
      manager_pulse_cache: { select: () => ({ data: null, error: { message: "timeout" } }) },
      manager_pulse_run_leagues: { select: () => runLeagueRows(["done", "failed"]) },
      manager_pulse_run_errors: {},
    });

    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);

    expect(wroteReport(calls)).toBe(false);
    const update = calls.find((c) => c.table === "manager_pulse_runs" && c.op === "update");
    expect((update!.args[0] as { status: string }).status).toBe("error");
  });

  it("replaces a stored report that had itself missed a league", async () => {
    const stored = { ...fakeReport(), limits: { leagueSeasonsFailed: 1 } } as unknown as ManagerReport;
    const { admin, calls } = setup(["done", "failed"], stored);
    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(calls.some((c) => c.table === "manager_pulse_cache" && c.op === "upsert")).toBe(true);
  });

  it("stores nothing when no roster could be placed", async () => {
    const { admin, calls } = setup(["done"], null);
    mockLoad.mockResolvedValue({ ...FAKE_INPUT, leagueSeasons: [] });
    await finalizeManagerPulseRun(admin, "run-1", DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(calls.some((c) => c.table === "manager_pulse_cache" && c.op === "upsert")).toBe(false);
    const update = calls.find((c) => c.table === "manager_pulse_runs" && c.op === "update");
    expect((update!.args[0] as { status: string }).status).toBe("error");
  });
});

describe("sweepAbandonedPendingRuns", () => {
  it("closes stale pending runs as error and refunds their budget", async () => {
    const { admin, calls } = makeFakeAdmin({
      manager_pulse_runs: {
        update: () => ({ data: [{ id: "stuck-1" }, { id: "stuck-2" }], error: null }),
      },
    });

    const closed = await sweepAbandonedPendingRuns(admin, Date.parse("2026-09-29T12:00:00Z"));

    expect(closed).toBe(2);
    const update = calls.find((c) => c.table === "manager_pulse_runs" && c.op === "update");
    const payload = update!.args[0] as { status: string; counts_against_cooldown: boolean; leagues_charged: number };
    expect(payload.status).toBe("error");
    expect(payload.counts_against_cooldown).toBe(false);
    expect(payload.leagues_charged).toBe(0);
    expect(PENDING_RUN_ABANDON_MS).toBe(15 * 60_000);
  });

  it("never throws when the update fails", async () => {
    const { admin } = makeFakeAdmin({
      manager_pulse_runs: { update: () => ({ data: null, error: { message: "boom" } }) },
    });
    await expect(sweepAbandonedPendingRuns(admin)).resolves.toBe(0);
  });
});
