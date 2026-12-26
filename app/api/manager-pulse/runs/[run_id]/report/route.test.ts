import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  tables: {} as Record<string, { data: unknown; error: unknown }>,
  read: [] as string[],
  user: { id: "me" } as { id: string } | null,
  slot: true,
}));

vi.mock("@/lib/supabase/server", () => {
  const query = (table: string) => {
    h.read.push(table);
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.maybeSingle = async () => h.tables[table] ?? { data: null, error: null };
    return q;
  };
  return {
    createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user } }) } }),
    createAdminClient: () => ({ from: query }),
  };
});
vi.mock("@/lib/manager-pulse/settings", () => ({
  loadManagerPulseSettings: async () => ({ modelVersion: "mp", sync: { pollIntervalMs: 2000 } }),
}));
vi.mock("@/lib/manager-pulse/run-poll-rate-limit", () => ({
  claimManagerPulseRunPollSlot: async () => h.slot,
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: async () => null }));

import { GET } from "./route";

const run = (status: string) => ({
  data: { id: "r", user_id: "me", status, sleeper_user_id: "u", season_from: 2023, season_to: 2026 },
  error: null,
});
const get = async () =>
  (
    await GET(new Request("http://localhost"), {
      params: Promise.resolve({ run_id: "11111111-1111-1111-1111-111111111111" }),
    })
  ).status;

beforeEach(() => {
  h.tables = {};
  h.read = [];
  h.user = { id: "me" };
  h.slot = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("who may read a report", () => {
  beforeEach(() => {
    const report = { data: { report: { secret: true } }, error: null };
    h.tables = {
      manager_pulse_runs: run("complete"),
      manager_pulse_cache: report,
      manager_pulse_live_reports: report,
    };
  });

  it("answers 200 to the reader whose run it is", async () => {
    expect(await get()).toBe(200);
  });

  it("answers 401 to a signed-out reader and reads nothing", async () => {
    h.user = null;
    expect(await get()).toBe(401);
    expect(h.read).toEqual([]);
  });

  it.each(["complete", "capturing"])("answers 404 for somebody else's %s run, before any report is read", async (status) => {
    h.tables.manager_pulse_runs = run(status);
    h.user = { id: "somebody-else" };
    expect(await get()).toBe(404);
    expect(h.read).toEqual(["manager_pulse_runs"]);
  });

  it.each(["complete", "capturing"])("answers 429 over the limit on a %s run, before any report is read", async (status) => {
    h.tables.manager_pulse_runs = run(status);
    h.slot = false;
    expect(await get()).toBe(429);
    expect(h.read).toEqual(["manager_pulse_runs"]);
  });
});

describe("GET report", () => {
  const down = { data: null, error: { message: "timeout" } };

  it("answers 500, not 404, when the finished report cannot be read", async () => {
    h.tables = { manager_pulse_runs: run("complete"), manager_pulse_cache: down };
    expect(await get()).toBe(500);
    h.tables.manager_pulse_cache = { data: null, error: null };
    expect(await get()).toBe(404);
  });

  it("answers 500, not an empty report, when the live report cannot be read", async () => {
    h.tables = { manager_pulse_runs: run("capturing"), manager_pulse_live_reports: down };
    expect(await get()).toBe(500);
    h.tables.manager_pulse_live_reports = { data: null, error: null };
    expect(await get()).toBe(200);
  });
});
