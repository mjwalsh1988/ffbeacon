/**
 * Coverage for the failure posture rule added on top of runNflOddsSync: a
 * total ESPN outage (every targeted week's fetch failed) must throw so
 * recordCronRun marks the cron ledger entry "error" and cron-health can page
 * on it, while a partial failure and a genuine empty slate both stay
 * ok:true and must never throw. season/fromWeek/toWeek are always passed
 * explicitly so runNflOddsSync never calls getNflState(), keeping these tests
 * independent of lib/sleeper.ts. The playoff cases at the end name neither and
 * mock the live state.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./sleeper", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./sleeper")>();
  return { ...actual, getNflState: vi.fn() };
});

vi.mock("./nfl-odds", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./nfl-odds")>();
  return { ...actual, getEspnScoreboard: vi.fn() };
});

import { runNflOddsSync } from "./sync-nfl-odds";
import { getEspnScoreboard, type EspnOddsGame } from "./nfl-odds";
import { getNflState } from "./sleeper";
import type { Database } from "./database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

const getEspnScoreboardMock = vi.mocked(getEspnScoreboard);

function game(overrides: Partial<EspnOddsGame> = {}): EspnOddsGame {
  return {
    season: 2026,
    seasonType: "regular",
    week: 6,
    homeTeam: "SEA",
    awayTeam: "NE",
    // Far in the future, so the "never rewrite a game that kicked off" rule
    // never drops this fixture whatever day the suite runs.
    kickoffAt: "2099-10-08T00:20:00Z",
    gameTotal: 44.5,
    homeSpread: -3.5,
    provider: "DraftKings",
    raw: { id: "401" },
    ...overrides,
  };
}

/** A minimal fake covering only what runNflOddsSync calls: from(...).upsert(...). */
function fakeSupabase() {
  const upsertCalls: Array<{ table: string; rows: unknown[] }> = [];
  const client = {
    from(table: string) {
      return {
        upsert: async (rows: unknown[]) => {
          upsertCalls.push({ table, rows });
          return { error: null };
        },
      };
    },
  };
  return { client: client as unknown as SupabaseClient<Database>, upsertCalls };
}

beforeEach(() => {
  getEspnScoreboardMock.mockReset();
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("runNflOddsSync failure posture", () => {
  it("throws when every targeted week's fetch failed, so the ledger records an error", async () => {
    getEspnScoreboardMock.mockResolvedValue(null);
    const { client, upsertCalls } = fakeSupabase();

    await expect(
      runNflOddsSync(client, { season: 2026, seasonType: "regular", fromWeek: 5, toWeek: 6 }),
    ).rejects.toThrow(
      "ESPN scoreboard request failed for all 2 targeted week(s) (5, 6) for 2026 regular; treating this as an outage rather than a healthy run.",
    );
    expect(upsertCalls).toHaveLength(0);
  });

  it("stays ok:true with the failure surfaced when only some weeks failed", async () => {
    getEspnScoreboardMock.mockImplementation(async (_season, week) => {
      if (week === 5) return null; // failed fetch
      if (week === 6) return [game({ week: 6 })]; // a real game
      return []; // week 7: ESPN answered, nothing published yet
    });
    const { client, upsertCalls } = fakeSupabase();

    const result = await runNflOddsSync(client, {
      season: 2026,
      seasonType: "regular",
      fromWeek: 5,
      toWeek: 7,
    });

    expect(result.ok).toBe(true);
    expect(result.skipped).toBe(false);
    expect(result.failedWeeks).toEqual([5]);
    expect(result.totalStored).toBe(1);
    expect(result.perWeek).toEqual([
      { week: 5, status: "failed", fetched: 0, stored: 0 },
      { week: 6, status: "ok", fetched: 1, stored: 1 },
      { week: 7, status: "ok", fetched: 0, stored: 0 },
    ]);
    expect(upsertCalls).toHaveLength(1);
  });

  it("never rewrites a game that has kicked off, so its last pre-game line survives", async () => {
    getEspnScoreboardMock.mockResolvedValue([
      game({ homeTeam: "SEA", kickoffAt: "2020-10-08T00:20:00Z", gameTotal: null, homeSpread: null }),
      game({ homeTeam: "KC", awayTeam: "LV" }),
    ]);
    const { client, upsertCalls } = fakeSupabase();

    const result = await runNflOddsSync(client, { season: 2026, seasonType: "regular", fromWeek: 6, toWeek: 6 });

    expect(result.skipped).toBe(false);
    expect(result.perWeek).toEqual([{ week: 6, status: "ok", fetched: 2, stored: 1 }]);
    expect(upsertCalls).toHaveLength(1);
    expect((upsertCalls[0].rows as Array<{ home_team: string }>).map((r) => r.home_team)).toEqual(["KC"]);
  });

  it("is not a skip when ESPN returned games that had all kicked off", async () => {
    getEspnScoreboardMock.mockResolvedValue([game({ kickoffAt: "2020-10-08T00:20:00Z" })]);
    const { client, upsertCalls } = fakeSupabase();

    const result = await runNflOddsSync(client, { season: 2026, seasonType: "regular", fromWeek: 6, toWeek: 6 });

    expect(result.skipped).toBe(false);
    expect(result.totalStored).toBe(0);
    expect(upsertCalls).toHaveLength(0);
  });

  it("returns skipped:true without throwing when every week fetched cleanly with no games", async () => {
    getEspnScoreboardMock.mockResolvedValue([]);
    const { client, upsertCalls } = fakeSupabase();

    const result = await runNflOddsSync(client, {
      season: 2026,
      seasonType: "regular",
      fromWeek: 1,
      toWeek: 3,
    });

    expect(result.ok).toBe(true);
    expect(result.skipped).toBe(true);
    expect(result.reason).toContain("no games published by ESPN");
    expect(result.failedWeeks).toEqual([]);
    expect(result.totalStored).toBe(0);
    expect(upsertCalls).toHaveLength(0);
  });
});

describe("runNflOddsSync in the playoffs", () => {
  const state = (season_type: string, week: number) =>
    vi.mocked(getNflState).mockResolvedValue({ season: "2026", league_season: "2026", season_type, week } as never);

  const post = (espnWeek: number, homeTeam = "SEA", awayTeam = "NE") =>
    game({ week: espnWeek, seasonType: "post", homeTeam, awayTeam });
  type Stored = { week: number; season_type: string; home_team: string };

  it.each([
    ["post", 1],
    ["post", 20],
    ["regular", 19],
  ])("stores all four rounds by round number (%s week %i)", async (type, week) => {
    state(type, week);
    getEspnScoreboardMock.mockImplementation(async (_season, espnWeek) =>
      espnWeek === 5 ? [] : [post(espnWeek), post(espnWeek, "TBD", "TBD")],
    );
    const { client, upsertCalls } = fakeSupabase();

    const result = await runNflOddsSync(client);

    expect(result.seasonType).toBe("post");
    expect(result.weeks).toEqual([1, 2, 3, 4]);
    expect(getEspnScoreboardMock.mock.calls.map((c) => c[1])).toEqual([1, 2, 3, 4, 5]);
    const rows = upsertCalls.flatMap((c) => c.rows) as Stored[];
    expect(rows.map((r) => r.week)).toEqual([1, 2, 3, 4]);
    expect(rows.every((r) => r.season_type === "post" && r.home_team === "SEA")).toBe(true);
  });

  it.each([
    ["week 4, with week 5 empty", { 4: [post(4, "KC", "BUF")], 5: [] }],
    ["week 5, after the Pro Bowl", { 4: [post(4, "AFC", "NFC")], 5: [post(5, "KC", "BUF")] }],
  ])("stores the Super Bowl as round 4 when ESPN has it in %s", async (_label, byWeek) => {
    state("post", 4);
    getEspnScoreboardMock.mockImplementation(
      async (_season, espnWeek) => (byWeek as Record<number, EspnOddsGame[]>)[espnWeek] ?? [],
    );
    const { client, upsertCalls } = fakeSupabase();

    await runNflOddsSync(client);

    const rows = upsertCalls.flatMap((c) => c.rows) as Stored[];
    expect(rows).toMatchObject([{ week: 4, home_team: "KC" }]);
  });

  it("reports round 4 as failed when one request fails and the other has no game", async () => {
    state("post", 4);
    getEspnScoreboardMock.mockImplementation(async (_season, espnWeek) => {
      if (espnWeek === 4) return [post(4, "AFC", "NFC")];
      if (espnWeek === 5) return null;
      return [post(espnWeek)];
    });
    const { client, upsertCalls } = fakeSupabase();

    const result = await runNflOddsSync(client);

    expect(result.failedWeeks).toEqual([4]);
    expect(result.totalStored).toBe(3);
    expect(upsertCalls).toHaveLength(3);
  });

  it("says no matchup is decided when every slot is TBD", async () => {
    state("post", 1);
    getEspnScoreboardMock.mockImplementation(async (_season, espnWeek) => [post(espnWeek, "TBD", "TBD")]);
    const { client } = fakeSupabase();

    const result = await runNflOddsSync(client);

    expect(result.skipped).toBe(true);
    expect(result.reason).toContain("no playoff matchup is decided yet");
    expect(result.perWeek.map((w) => w.fetched)).toEqual([1, 1, 1, 2]);
  });

  it("also asks for the wild card round in regular week 18", async () => {
    state("regular", 18);
    getEspnScoreboardMock.mockImplementation(async (_season, espnWeek, seasonType) =>
      seasonType === "post" ? [post(espnWeek)] : espnWeek === 18 ? [game({ week: 18 })] : [],
    );
    const { client, upsertCalls } = fakeSupabase();

    const result = await runNflOddsSync(client);

    expect(result.seasonType).toBe("regular");
    expect(result.wildCard).toMatchObject({ seasonType: "post", weeks: [1], totalStored: 1 });
    const rows = upsertCalls.flatMap((c) => c.rows) as Stored[];
    expect(rows.map((r) => [r.season_type, r.week])).toContainEqual(["post", 1]);
  });

  it("keeps the regular refresh when the wild card request fails", async () => {
    state("regular", 18);
    getEspnScoreboardMock.mockImplementation(async (_season, _week, seasonType) =>
      seasonType === "post" ? null : [game({ week: 18 })],
    );
    const { client } = fakeSupabase();

    const result = await runNflOddsSync(client);

    expect(result.ok).toBe(true);
    expect(result.wildCard).toHaveProperty("error");
  });

  it("stays on the regular season when a week is named", async () => {
    state("post", 1);
    getEspnScoreboardMock.mockResolvedValue([]);
    const { client } = fakeSupabase();

    const result = await runNflOddsSync(client, { fromWeek: 18, toWeek: 18 });

    expect(result.seasonType).toBe("regular");
    expect(result.weeks).toEqual([18]);
  });
});
