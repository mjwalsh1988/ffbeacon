import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";

let db = fakeDb();

/** Recompute passes on what the values job and rankings seeding could not replace. */

const values = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db.client }));
vi.mock("@/lib/calculate-beacon-values", () => ({ runCalculateBeaconValues: values }));
vi.mock("@/lib/seed-rankings", () => ({
  runSeedRankings: async () => ({ failedSteps: ["rankings kept"] }),
}));
vi.mock("@/lib/calculate-trends", () => ({ runCalculateTrends: async () => ({}) }));
vi.mock("@/lib/cron-runs", async (original) => ({
  ...(await original<typeof import("@/lib/cron-runs")>()),
  recordCronRun: async (_client: unknown, _job: string, fn: () => Promise<unknown>) => fn(),
}));

const { recomputeBeacon } = await import("./actions");

const run = (job: string, ageMs: number) =>
  fakeDb({
    cron_runs: [
      { id: "r", job_name: job, status: "running", started_at: new Date(Date.now() - ageMs).toISOString() },
    ],
  });

beforeEach(() => {
  db = fakeDb();
  values.mockReset();
});

describe("recomputeBeacon", () => {
  it.each(["recalculate-beacon", "recalculate-derived"])("does not start beside a %s run", async (job) => {
    db = run(job, 60_000);
    expect((await recomputeBeacon()).ok).toBe(false);
    expect(values).not.toHaveBeenCalled();
  });

  it("starts past a run too old to be alive", async () => {
    db = run("recalculate-beacon", 400_000);
    values.mockResolvedValueOnce({ failedSteps: [] });
    expect((await recomputeBeacon()).ok).toBe(true);
  });

  it("does not start when the run list cannot be read", async () => {
    db.failNext("cron_runs", "select");
    expect((await recomputeBeacon()).ok).toBe(false);
    expect(values).not.toHaveBeenCalled();
  });

  it("returns the values job's failed steps with the kept boards", async () => {
    values.mockResolvedValueOnce({ failedSteps: ["values empty"] });
    expect(await recomputeBeacon()).toEqual({ ok: true, kept: ["values empty", "rankings kept"] });
  });

  it("shows a database error object in words", async () => {
    values.mockRejectedValueOnce({ message: "permission denied", code: "42501" });
    const result = await recomputeBeacon();
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).toContain("permission denied");
  });
});
