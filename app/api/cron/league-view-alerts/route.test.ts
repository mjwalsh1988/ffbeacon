import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ prune: vi.fn(async () => 0), quiet: false }));

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => ({ ok: true }) }));
vi.mock("@/lib/cron-runs", () => ({
  recordCronRun: async (
    _admin: unknown,
    _name: string,
    job: () => Promise<unknown>,
    opts: { quietWhen: (r: unknown) => boolean },
  ) => {
    const result = await job();
    h.quiet = opts.quietWhen(result);
    return result;
  },
}));
vi.mock("@/lib/league-view-alert-store", () => ({
  loadAlertSends: async () => new Map(),
  loadLeagueNames: async () => new Map(),
  loadLeagueViewAlertSettings: async () => ({
    refusalsPerHourThreshold: 10,
    cooldownHours: 6,
    recipient: null,
  }),
  loadRecentRefusals: async () => [],
  pruneRefusals: async () => 0,
  recordAlertSend: async () => {},
}));
vi.mock("@/lib/account-tracking/store", () => ({
  loadMostActiveAccounts: async () => [],
  pruneLoginEvents: async () => 0,
}));
vi.mock("@/lib/client-errors/prune", () => ({ pruneClientErrorReports: h.prune }));

import { GET } from "./route";

const run = async () => (await GET(new Request("https://ffbeacon.com/api/cron/league-view-alerts"))).json();

beforeEach(() => {
  h.prune.mockReset();
});

describe("league view alerts cron, error report retention", () => {
  it("counts what it pruned and records the run", async () => {
    h.prune.mockResolvedValue(3);
    expect(await run()).toMatchObject({ prunedClientErrorReports: 3 });
    expect(h.quiet).toBe(false);
  });

  it("stays quiet when nothing went", async () => {
    h.prune.mockResolvedValue(0);
    await run();
    expect(h.quiet).toBe(true);
  });

  it("records a failed prune as a failed step", async () => {
    h.prune.mockRejectedValue(new Error("down"));
    expect((await run()).failedSteps).toEqual(["prune client errors: down"]);
    expect(h.quiet).toBe(false);
  });
});
