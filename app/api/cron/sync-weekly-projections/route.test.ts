import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const runSync = vi.fn(async (..._args: unknown[]) => ({ skipped: true, totalStored: 0 }));

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => ({ ok: true }) }));
vi.mock("@/lib/cron-runs", async () => ({
  withTimeBudget: (await vi.importActual<typeof import("@/lib/cron-runs")>("@/lib/cron-runs"))
    .withTimeBudget,
  recordCronRun: (_db: unknown, _name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/sync-weekly-projections", () => ({
  REGULAR_SEASON_LAST_WEEK: 18,
  runWeeklyProjectionsSync: (...args: unknown[]) => runSync(...args),
}));
vi.mock("@/lib/sleeper", () => ({
  getNflState: async () => ({ season_type: "regular", week: 16 }),
}));
vi.mock("@/lib/source", () => ({ getActiveFormats: async () => [] }));
vi.mock("@/lib/indexnow", () => ({ submitIndexNow: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

const engine = { enabled: false };
const build = vi.fn(async (..._args: unknown[]) => ({ skipped: false }));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async () => ({ beaconProjections: engine }),
}));
vi.mock("@/lib/build-beacon-projections", () => ({
  runBuildBeaconProjections: (...args: unknown[]) => build(...args),
}));

const injuryHistory = vi.fn(async (..._args: unknown[]) => ({}));
vi.mock("@/lib/injury-history/build", () => ({
  runBuildPlayerInjuryHistory: (...args: unknown[]) => injuryHistory(...args),
}));

import { GET } from "./route";

const call = () => GET(new Request("http://localhost/api/cron/sync-weekly-projections"));

beforeEach(() => {
  vi.useFakeTimers();
  runSync.mockClear();
  build.mockClear();
  engine.enabled = false;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sync-weekly-projections cron", () => {
  it("drops played weeks from the game-day window", async () => {
    vi.setSystemTime(new Date("2026-12-27T16:45:00Z"));
    await call();
    expect(runSync.mock.calls[0][1]).toEqual({ fromWeek: 16, toWeek: 17, skipPlayedWeeks: true });
  });

  it("runs the FF Beacon build after a game-day sync only while the engine is on", async () => {
    runSync.mockResolvedValue({ skipped: false, totalStored: 5 });
    vi.setSystemTime(new Date("2026-12-27T16:45:00Z"));
    await call();
    expect(build).not.toHaveBeenCalled();
    engine.enabled = true;
    await call();
    expect(build).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
    await call();
    expect(build).toHaveBeenCalledTimes(1);
    runSync.mockResolvedValue({ skipped: true, totalStored: 0 });
  });

  it("rebuilds injury history after the daily run only, and a failure does not fail the sync", async () => {
    injuryHistory.mockClear();
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.setSystemTime(new Date("2026-12-27T16:45:00Z"));
    await call();
    expect(injuryHistory).not.toHaveBeenCalled();
    vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
    injuryHistory.mockRejectedValueOnce(new Error("boom"));
    const body = await (await call()).json();
    expect(body.injuryHistory).toEqual({ ok: false, error: "boom" });
    expect(body.failedSteps).toBeUndefined();
  });

  it("stops waiting for a hung injury history build inside the run budget", async () => {
    vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    injuryHistory.mockImplementationOnce(() => new Promise(() => {}));
    const pending = call();
    await vi.advanceTimersByTimeAsync(280_000);
    const res = await pending;
    expect(res.status).toBe(200);
    expect((await res.json()).injuryHistory).toMatchObject({ ok: false });
  });

  it("leaves the daily run to choose its own weeks", async () => {
    vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
    await call();
    expect(runSync.mock.calls[0][1]).toEqual({});
  });
});
