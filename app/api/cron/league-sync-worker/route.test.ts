/**
 * A lease request that fails is not "another worker has it".
 */
import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  lease: { data: null as unknown, error: null as { message: string } | null },
  recorded: [] as string[],
  run: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => ({ ok: true }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ rpc: async () => m.lease }) }));
vi.mock("@/lib/cron-runs", () => ({
  recordCronRun: async (_admin: unknown, _job: string, run: () => Promise<unknown>) => {
    try {
      return await run();
    } catch (err) {
      m.recorded.push((err as Error).message);
      throw err;
    }
  },
}));
vi.mock("@/lib/league-bulk-sync", () => ({ runLeagueSyncWorker: m.run }));
vi.mock("@/lib/manager-pulse/settings", () => ({
  loadManagerPulseSettings: async () => ({ sync: { passBudgetSeconds: 60 } }),
}));
vi.mock("@/lib/league-sync-wake", () => ({ wakeLeagueSyncWorker: vi.fn() }));

import { GET, POST } from "./route";

const request = () => new Request("http://test/api/cron/league-sync-worker");

describe("league-sync-worker lease", () => {
  it("records a failed run and answers 500 when the request fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.lease = { data: null, error: { message: "timeout" } };
    for (const handler of [GET, POST]) expect((await handler(request())).status).toBe(500);
    expect(m.recorded).toEqual(["lease request failed: timeout", "lease request failed: timeout"]);
    expect(m.run).not.toHaveBeenCalled();
  });

  it("answers ok when another pass holds it", async () => {
    m.lease = { data: false, error: null };
    const res = await GET(request());
    expect(await res.json()).toEqual({ ok: true, skipped: "lease held" });
  });
});
