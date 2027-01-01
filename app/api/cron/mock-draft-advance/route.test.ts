import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDatabase, roomRow } from "@/lib/mock-draft/server/test-client";

const h = vi.hoisted(() => ({
  db: null as unknown,
  secretOk: true,
  settings: { ok: true, settings: { feature: { enabled: true } } } as unknown,
  advance: vi.fn(),
  pause: vi.fn(),
  runs: [] as { name: string; result?: unknown; error?: string; quiet?: boolean }[],
  timeoutMs: undefined as number | undefined,
}));

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => (h.db as { client: unknown }).client }));
vi.mock("@/lib/cron-auth", () => ({
  verifyCronRequest: () => (h.secretOk ? { ok: true } : { ok: false, status: 401, error: "Unauthorized" }),
}));
vi.mock("@/lib/cron-runs", () => ({
  recordCronRun: async (
    _admin: unknown,
    name: string,
    job: () => Promise<unknown>,
    options: { quietWhen: (r: unknown) => boolean; timeoutMs?: number },
  ) => {
    h.timeoutMs = options.timeoutMs;
    try {
      const result = await job();
      h.runs.push({ name, result, quiet: options.quietWhen(result) });
      return result;
    } catch (error) {
      h.runs.push({ name, error: (error as Error).message });
      throw error;
    }
  },
}));
vi.mock("@/lib/mock-draft/settings-store", () => ({ readMockDraftSettingsForEdit: async () => h.settings }));
vi.mock("@/lib/mock-draft/server/advance", () => ({ advanceRoom: h.advance }));
vi.mock("@/lib/mock-draft/server/room-controls", () => ({ pauseUnattended: h.pause }));

import { GET } from "./route";

const NOW = Date.parse("2026-12-31T12:00:00Z");
const call = () => GET(new Request("https://ffbeacon.com/api/cron/mock-draft-advance"));
const run = async () => {
  const response = call();
  await vi.runAllTimersAsync();
  return (await response).json();
};
const idle = { outcome: "waiting", picksMade: 0, dueAt: null };
const room = (n: number, extra: Record<string, unknown> = {}) =>
  roomRow({ id: `room-${String(n).padStart(5, "0")}`, ...extra });

function rooms(...rows: Record<string, unknown>[]) {
  const db = new FakeDatabase();
  db.tables = { mock_draft_rooms: rows };
  h.db = db;
  return db;
}
const visited = () => h.advance.mock.calls.map((c) => c[0] as string);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.secretOk = true;
  h.settings = { ok: true, settings: { feature: { enabled: true } } };
  h.runs = [];
  h.timeoutMs = undefined;
  h.advance.mockReset().mockResolvedValue(idle);
  h.pause.mockReset().mockResolvedValue({ ok: false, code: "not_due" });
  rooms();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("mock draft worker", () => {
  it("refuses a bad or missing secret and does nothing", async () => {
    h.secretOk = false;
    rooms(room(1));
    expect((await call()).status).toBe(401);
    expect(h.runs).toEqual([]);
    expect(h.advance).not.toHaveBeenCalled();
  });

  it("does nothing while the feature is off, and says so", async () => {
    h.settings = { ok: true, settings: { feature: { enabled: false } } };
    rooms(room(1));
    expect(await run()).toMatchObject({ skipped: true, reason: expect.stringContaining("switched off") });
    expect(h.advance).not.toHaveBeenCalled();
  });

  it("records a failed settings read as a failure, not as off", async () => {
    h.settings = { ok: false };
    expect((await call()).status).toBe(500);
    expect(h.runs[0].error).toContain("could not be read");
  });

  it("stays quiet with no rooms", async () => {
    expect(await run()).toMatchObject({ rooms: 0, picks: 0, failed: 0 });
    expect(h.runs[0]).toMatchObject({ name: "mock-draft-advance", quiet: true });
  });

  it("takes only live, open rooms, passed deadlines first", async () => {
    rooms(
      room(1, { last_activity_at: "2026-12-31T11:00:00Z" }),
      room(2, { pick_deadline_at: "2026-12-31T11:59:00Z" }),
      room(3, { pick_deadline_at: "2026-12-31T11:00:00Z" }),
      room(4, { status: "paused" }),
      room(5, { closed_at: "2026-12-31T10:00:00Z" }),
    );
    expect(await run()).toMatchObject({ rooms: 3 });
    expect(visited()).toEqual(["room-00003", "room-00002", "room-00001"]);
    expect(h.advance.mock.calls[0][1]).toMatchObject({ finishUnattended: true });
    expect(h.advance.mock.calls[0][1].waitForDue).toBeUndefined();
  });

  it("carries on past a room that fails or throws", async () => {
    rooms(room(1), room(2), room(3), room(4));
    h.advance.mockImplementation(async (id: string) => {
      if (id === "room-00001") throw new Error("boom");
      if (id === "room-00002") return { outcome: "failed", picksMade: 0, dueAt: null };
      return { outcome: "complete", picksMade: 2, dueAt: null };
    });
    expect(await run()).toMatchObject({ failed: 2, completed: 2, picks: 4, failedSteps: [expect.any(String)] });
    expect(h.runs[0].quiet).toBe(false);
  });

  it("calls a room again when it has more to do, and waits for a deadline inside the run", async () => {
    rooms(room(1));
    const times: number[] = [];
    const answers = [
      { outcome: "more", picksMade: 30, dueAt: null },
      { outcome: "waiting", picksMade: 1, dueAt: new Date(NOW + 10_000).toISOString() },
      { outcome: "waiting", picksMade: 1, dueAt: new Date(NOW + 600_000).toISOString() },
    ];
    h.advance.mockImplementation(async () => {
      times.push(Date.now() - NOW);
      return answers.shift();
    });
    expect(await run()).toMatchObject({ picks: 32 });
    expect(times).toEqual([0, 0, 10_000]);
  });

  it("looks at a busy room again after 5 seconds", async () => {
    rooms(room(1));
    const times: number[] = [];
    const answers = [{ outcome: "busy", picksMade: 0, dueAt: null }, idle];
    h.advance.mockImplementation(async () => {
      times.push(Date.now() - NOW);
      return answers.shift();
    });
    expect(await run()).toMatchObject({ busy: 1, failed: 0 });
    expect(times).toEqual([0, 5_000]);
  });

  it("does not let idle rooms with computer picking off crowd out the others", async () => {
    rooms(
      ...Array.from({ length: 100 }, (_, i) =>
        room(i, { cpu_autopick: false, last_activity_at: "2026-12-31T10:00:00Z" }),
      ),
      room(100, { last_activity_at: "2026-12-31T11:00:00Z" }),
    );
    expect(await run()).toMatchObject({ rooms: 101, deferred: 1 });
    expect(visited()).toContain("room-00100");
  });

  it("records a run that hangs as failed", async () => {
    await run();
    expect(h.timeoutMs).toBe(110_000);
  });

  it("stops at the time bound and never spins", async () => {
    rooms(room(1));
    h.advance.mockImplementation(async () => ({ outcome: "waiting", picksMade: 0, dueAt: new Date(NOW).toISOString() }));
    await run();
    expect(Date.now() - NOW).toBeGreaterThan(55_000);
    expect(Date.now() - NOW).toBeLessThanOrEqual(58_000);
    expect(h.advance.mock.calls.length).toBeLessThanOrEqual(59);
  });

  it("counts the rooms it had no time for", async () => {
    rooms(...Array.from({ length: 40 }, (_, i) => room(i)));
    h.advance.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(idle), 10_000)),
    );
    // Five at once, ten seconds each: 30 rooms are started inside 58 seconds.
    expect(await run()).toMatchObject({ rooms: 40, deferred: 10 });
    expect(h.advance).toHaveBeenCalledTimes(30);
  });

  it("reads more than 1,000 rooms and bounds the rooms in one run", async () => {
    const all = Array.from({ length: 1205 }, (_, i) => room(i));
    all[1204].pick_deadline_at = "2026-12-31T11:00:00Z";
    rooms(...all);
    expect(await run()).toMatchObject({ rooms: 1205, deferred: 1105 });
    expect(h.advance).toHaveBeenCalledTimes(100);
    expect(visited()[0]).toBe("room-01204");
  });

  it("pauses a room with computer picking off that nobody is at, and only that kind", async () => {
    rooms(room(1, { cpu_autopick: false }), room(2), room(3, { cpu_autopick: false }));
    h.pause.mockImplementation(async (id: string) =>
      id === "room-00001" ? { ok: true, data: {} } : { ok: false, code: "not_due" },
    );
    expect(await run()).toMatchObject({ paused: 1, failed: 0 });
    expect(h.pause.mock.calls.map((c) => c[0])).toEqual(["room-00001", "room-00003"]);
    expect(visited()).toEqual(["room-00002", "room-00003"]);
  });
});
