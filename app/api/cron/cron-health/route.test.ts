import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  abandon: vi.fn(),
  ledger: vi.fn(),
  prune: vi.fn(),
  freshness: vi.fn(),
  send: vi.fn(),
  missed: [] as unknown[],
}));

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => ({ ok: true }) }));
vi.mock("@/lib/cron-runs", () => ({
  CRON_JOBS: [],
  recordCronRun: async (_admin: unknown, _name: string, fn: () => Promise<unknown>) => fn(),
}));
vi.mock("@/lib/cron-health", () => ({
  closeAbandonedRuns: h.abandon,
  findFailingJobs: () => [],
  findMissedJobs: () => h.missed,
  loadCronLedgerState: h.ledger,
  pruneCronRuns: h.prune,
}));
vi.mock("@/lib/email/cron-health-emails", () => ({ sendCronHealthEmail: h.send }));
vi.mock("@/lib/data-freshness", async (original) => ({
  ...(await original<typeof import("@/lib/data-freshness")>()),
  checkDataFreshness: h.freshness,
}));

import { GET } from "./route";

const table = (over: object) => ({
  label: "Player stats",
  table: "player_stats",
  level: "fresh",
  ageHours: 1,
  maxAgeHours: 48,
  ...over,
});

const run = async () => (await GET(new Request("https://ffbeacon.com/api/cron/cron-health"))).json();

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.missed = [];
  h.abandon.mockResolvedValue([]);
  h.ledger.mockResolvedValue({ lastRunByJob: new Map(), recentByJob: new Map() });
  h.prune.mockResolvedValue({ deleted: 0, capped: false, byWindow: [] });
  h.freshness.mockResolvedValue([table({})]);
  h.send.mockResolvedValue({ ok: true, id: "e1" });
});

describe("cron-health route", () => {
  it("reports no failed step on a clean day, and an empty table is not one", async () => {
    h.freshness.mockResolvedValue([table({ level: "unknown", ageHours: null })]);
    const result = await run();
    expect(result).toMatchObject({ failedSteps: [], unreadTables: [], emailed: false });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("names a table it could not read and records it as a failed step", async () => {
    h.freshness.mockResolvedValue([table({ level: "unknown", ageHours: null, readFailed: true })]);
    const result = await run();
    expect(result.unreadTables).toEqual(["Player stats"]);
    expect(result.tablesChecked).toBe(0);
    expect(result.failedSteps).toEqual(["tables that could not be read: Player stats"]);
  });

  it("records a thrown freshness check and a failed close of abandoned runs", async () => {
    h.freshness.mockRejectedValue(new Error("state down"));
    h.abandon.mockRejectedValue(new Error("timeout"));
    const result = await run();
    expect(result.freshnessError).toBe("state down");
    expect(result.failedSteps).toEqual([
      "closing abandoned runs: timeout",
      "freshness check: state down",
    ]);
  });

  it("says emailed only when the mail service accepted the digest", async () => {
    h.missed = [{ name: "sync-ktc", hoursSince: 40 }];
    expect(await run()).toMatchObject({ emailed: true, failedSteps: [] });

    h.send.mockResolvedValue({ ok: false, skipped: false, error: "Resend error 500" });
    expect(await run()).toMatchObject({
      emailed: false,
      failedSteps: ["email: the digest was not sent"],
    });
  });

  it("answers 500 when the run throws, which is what records it as failed", async () => {
    h.ledger.mockRejectedValue(new Error("ledger down"));
    const response = await GET(new Request("https://ffbeacon.com/api/cron/cron-health"));
    expect(response.status).toBe(500);
  });
});
