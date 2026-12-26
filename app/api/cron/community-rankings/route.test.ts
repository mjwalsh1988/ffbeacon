import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ build: vi.fn(), watch: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => ({ ok: true }) }));
vi.mock("@/lib/cron-runs", () => ({
  errMsg: (err: Error) => err.message,
  recordCronRun: async (_admin: unknown, _name: string, fn: () => Promise<unknown>) => fn(),
}));
vi.mock("@/lib/ranking-boards/settings", () => ({ loadRankingBuilderSettings: async () => ({}) }));
vi.mock("@/lib/community-rankings/build", () => ({ buildCommunityRankings: h.build }));
vi.mock("@/lib/cron-health-watch", () => ({
  WATCH_MARKER_KEY: "healthWatchAlertedAt",
  watchHealthCheck: h.watch,
}));

import { GET } from "./route";

const call = () => GET(new Request("https://ffbeacon.com/api/cron/community-rankings"));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.build.mockResolvedValue([]);
  h.watch.mockResolvedValue({ alertedAt: null, error: null });
});

describe("community rankings route and the health watch", () => {
  it("adds nothing to the result when all is well", async () => {
    expect(await (await call()).json()).toEqual({ buildFailed: false, formats: [] });
    expect(h.watch).toHaveBeenCalledTimes(1);
  });

  it("stores when the watch alerted", async () => {
    h.watch.mockResolvedValue({ alertedAt: "2026-12-26T10:45:00.000Z", error: null });
    expect(await (await call()).json()).toEqual({
      healthWatchAlertedAt: "2026-12-26T10:45:00.000Z",
      buildFailed: false,
      formats: [],
    });
  });

  it("records a watch that could not do its work as a failed step", async () => {
    h.watch.mockResolvedValue({ alertedAt: null, error: "down" });
    expect(await (await call()).json()).toMatchObject({
      failedSteps: ["health check watch: down"],
    });
  });

  it("keeps the alert record when the rankings build throws", async () => {
    h.build.mockRejectedValue(new Error("no boards"));
    h.watch.mockResolvedValue({ alertedAt: "2026-12-26T10:45:00.000Z", error: null });
    const response = await call();
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      healthWatchAlertedAt: "2026-12-26T10:45:00.000Z",
      failedSteps: ["rankings build: no boards"],
    });
  });

  it("names both failures when the build throws and the watch fails", async () => {
    h.build.mockRejectedValue(new Error("no boards"));
    h.watch.mockResolvedValue({ alertedAt: null, error: "down" });
    expect(await (await call()).json()).toMatchObject({
      failedSteps: ["rankings build: no boards", "health check watch: down"],
    });
  });
});
