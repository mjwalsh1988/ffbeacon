/**
 * The start gate of the derived calcs. On 2026-12-28 the last one came up at
 * 154 seconds, past a gate of 150, and was not started with 130 seconds of the
 * run unused. Also the cache tags, cleared as each step saves its data, and the
 * request check.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  /** How long each step takes, in seconds. */
  seconds: { sync: 0, finishes: 0, idpSeasons: 0, defenseSplits: 0, projectionAccuracy: 0 },
  /** Steps that throw once their time has passed. */
  throws: new Set<string>(),
  /** Steps that started, in order. */
  ran: [] as string[],
  /** What the ledger was given by the job. */
  recorded: null as { failedSteps?: string[] } | null,
  /** What verifyCronRequest answers. */
  auth: { ok: true } as { ok: true } | { ok: false; status: number; error: string },
  /** Cache tags in the order they were cleared, with the step last started. */
  cleared: [] as string[],
}));

const step = vi.hoisted(() => (name: keyof typeof state.seconds) => async () => {
  state.ran.push(name);
  vi.setSystemTime(Date.now() + state.seconds[name] * 1000);
  if (state.throws.has(name)) throw new Error(`${name} broke`);
  return { ok: true, skipped: false };
});

vi.mock("next/cache", () => ({ 
  revalidateTag: (tag: string) => {
    state.cleared.push(`${state.ran.at(-1)}: ${tag}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => state.auth }));
vi.mock("@/lib/cron-runs", () => ({
  recordCronRun: async (
    _: unknown,
    __: string,
    job: () => Promise<{ failedSteps?: string[] }>,
  ) => {
    state.recorded = await job();
    return state.recorded;
  },
}));
vi.mock("@/lib/sync-sleeper-stats", () => ({ runSleeperStatsSync: step("sync") }));
vi.mock("@/lib/calculate-positional-finishes", () => ({
  runCalculatePositionalFinishes: step("finishes"),
}));
vi.mock("@/lib/calculate-idp-seasons", () => ({ runCalculateIdpSeasons: step("idpSeasons") }));
vi.mock("@/lib/calculate-defense-splits", () => ({
  runCalculateDefenseSplits: step("defenseSplits"),
}));
vi.mock("@/lib/calculate-projection-accuracy", () => ({
  runCalculateProjectionAccuracy: step("projectionAccuracy"),
}));

import { GET } from "./route";

const NOT_STARTED = "not started: the run was out of time";

async function run() {
  const response = await GET(new Request("http://localhost/api/cron/sync-sleeper-stats"));
  return { status: response.status, body: await response.json() };
}

describe("sync-sleeper-stats and the derived calcs", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-28T09:00:33Z"));
    state.seconds = {
      sync: 10,
      finishes: 20,
      idpSeasons: 6,
      defenseSplits: 30,
      projectionAccuracy: 20,
    };
    state.throws = new Set();
    state.ran = [];
    state.recorded = null;
    state.auth = { ok: true };
    state.cleared = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts the last calc at 154 seconds, the night it was skipped", async () => {
    Object.assign(state.seconds, { finishes: 104, idpSeasons: 6, defenseSplits: 34 });
    const { status, body } = await run();
    expect(state.ran).toEqual([
      "sync",
      "finishes",
      "idpSeasons",
      "defenseSplits",
      "projectionAccuracy",
    ]);
    expect(body.failedSteps).toEqual([]);
    expect(body.projectionAccuracy.ok).toBe(true);
    expect(status).toBe(200);
  });

  it("reports a calc that would start past 200 seconds, and every one after it", async () => {
    state.seconds.finishes = 191;
    const { status, body } = await run();
    expect(state.ran).toEqual(["sync", "finishes"]);
    expect(body.failedSteps).toEqual([
      `idpSeasons: ${NOT_STARTED}`,
      `defenseSplits: ${NOT_STARTED}`,
      `projectionAccuracy: ${NOT_STARTED}`,
    ]);
    expect(body.finishes.ok).toBe(true);
    expect(status).toBe(500);
  });

  it("gives the ledger a failed calc and still runs the ones after it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.throws.add("idpSeasons");
    const { status, body } = await run();
    log.mockRestore();
    expect(state.ran).toContain("projectionAccuracy");
    expect(body.idpSeasons).toEqual({ ok: false, error: "idpSeasons broke" });
    expect(state.recorded?.failedSteps).toEqual(["idpSeasons: idpSeasons broke"]);
    expect(status).toBe(500);
  });

  it("clears each tag as its step succeeds", async () => {
    await run();
    expect(state.cleared).toEqual([
      "sync: player-stats",
      "finishes: player-finishes",
      "finishes: player-stats",
      "idpSeasons: player-stats",
      "defenseSplits: player-stats",
      "projectionAccuracy: player-stats",
    ]);
  });

  it("has cleared the stats and finishes when the later steps are not started", async () => {
    state.seconds.finishes = 191;
    await run();
    expect(state.cleared).toEqual([
      "sync: player-stats",
      "finishes: player-finishes",
      "finishes: player-stats",
    ]);
  });

  it("clears the stats but not the finishes when the finishes step fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.throws = new Set(["finishes", "idpSeasons", "defenseSplits", "projectionAccuracy"]);
    await run();
    log.mockRestore();
    expect(state.cleared).toEqual(["sync: player-stats"]);
  });

  it("clears nothing when the sync fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.throws.add("sync");
    const { status } = await run();
    log.mockRestore();
    expect(state.cleared).toEqual([]);
    expect(status).toBe(500);
  });

  it("turns away a refused request before any step runs", async () => {
    state.auth = { ok: false, status: 401, error: "Unauthorized" };
    const { status, body } = await run();
    expect(status).toBe(401);
    expect(body).toEqual({ error: "Unauthorized" });
    expect(state.ran).toEqual([]);
    expect(state.recorded).toBeNull();
    expect(state.cleared).toEqual([]);
  });
});
