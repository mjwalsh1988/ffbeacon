import { describe, expect, it, vi } from "vitest";

/** Recompute passes on what the values job and rankings seeding could not replace. */

const values = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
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

describe("recomputeBeacon", () => {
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
