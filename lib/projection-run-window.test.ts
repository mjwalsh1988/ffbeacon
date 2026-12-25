/**
 * The default runs of both projection jobs, which is where a played week can be
 * overwritten: no season and no week is passed, as the crons call them.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const getNflState = vi.fn();
const getSleeperWeeklyProjections = vi.fn();

vi.mock("./sleeper", () => ({
  currentNflSeason: () => "2026",
  getNflState: () => getNflState(),
  getSleeperWeeklyProjections: (...args: unknown[]) => getSleeperWeeklyProjections(...args),
}));
vi.mock("./sync-sleeper-stats", () => ({
  loadSleeperIdMap: async () => new Map<string, string>(),
}));

import { runWeeklyProjectionsSync } from "./sync-weekly-projections";
import { runBuildBeaconProjections } from "./build-beacon-projections";

const WEEK = 7 * 86400000;
/** Monday night of week 1, 2026. Week N ends N - 1 weeks later. */
const WEEK_ONE = Date.parse("2026-09-15T00:15:00Z");

function calendar(firstMs: number) {
  return Array.from({ length: 18 }, (_, i) => ({
    week: i + 1,
    home_team: "ARI",
    away_team: "ATL",
    kickoff_at: new Date(firstMs + i * WEEK).toISOString(),
  }));
}

const CALENDAR_2026 = calendar(WEEK_ONE);

type Row = Record<string, unknown>;

type Log = {
  /** Weeks whose Sleeper rows the build asked for. */
  sleeperReads: number[];
  /** Weeks the sync blanked. */
  cleared: number[];
  /** Weeks the build looked for stale rows in. */
  staleReads: number[];
  upserts: Array<{ rows: Row[]; ignoreDuplicates: boolean }>;
  deleted: string[];
};

type Data = {
  kickoffs?: Record<number, unknown[]>;
  playedSeasons?: number[];
  oddsError?: string;
  sleeperRows?: Row[];
  players?: Row[];
  statRows?: Row[];
  /** Stored FF Beacon rows the run does not write. */
  stored?: Row[];
};

function fakeClient(opts: Data = {}) {
  const kickoffs = opts.kickoffs ?? { 2026: CALENDAR_2026 };
  const played = opts.playedSeasons ?? [2026];
  const log: Log = { sleeperReads: [], cleared: [], staleReads: [], upserts: [], deleted: [] };
  const from = (table: string) => {
    const equals = new Map<string, unknown>();
    let mode = "select";
    let columns = "";
    let ids: string[] = [];
    const b: Record<string, unknown> = {
      select(value: string) {
        if (mode === "select") columns = value;
        return b;
      },
      eq(column: string, value: unknown) {
        equals.set(column, value);
        return b;
      },
      gte: () => b,
      gt: () => b,
      lt: () => b,
      lte: () => b,
      not: () => b,
      in(_column: string, values: string[]) {
        ids = values;
        return b;
      },
      order: () => b,
      limit: () => b,
      range: () => b,
      or: () => b,
      maybeSingle: () => b,
      upsert(rows: Row[], options: { ignoreDuplicates: boolean }) {
        mode = "upsert";
        log.upserts.push({ rows, ignoreDuplicates: options.ignoreDuplicates });
        return b;
      },
      update() {
        mode = "update";
        return b;
      },
      delete() {
        mode = "delete";
        return b;
      },
      then(resolve: (v: unknown) => void) {
        const season = equals.get("season") as number;
        const week = equals.get("week") as number;
        if (mode === "update") log.cleared.push(week);
        if (mode === "delete") log.deleted.push(...ids);
        if (mode !== "select") return resolve({ data: [], error: null });
        if (table === "nfl_game_odds") {
          if (opts.oddsError) return resolve({ data: null, error: { message: opts.oddsError } });
          return resolve({ data: kickoffs[season] ?? [], error: null });
        }
        if (table === "player_stats") {
          if (columns === "id") return resolve({ data: played.includes(season) ? [{ id: "s" }] : [], error: null });
          return resolve({ data: (opts.statRows ?? []).filter((r) => r.season === season), error: null });
        }
        if (table === "players") return resolve({ data: opts.players ?? [], error: null });
        if (table === "player_weekly_projections") {
          if (equals.get("source") === "ffbeacon") {
            log.staleReads.push(week);
            return resolve({ data: (opts.stored ?? []).filter((r) => r.week === week), error: null });
          }
          log.sleeperReads.push(week);
          return resolve({ data: (opts.sleeperRows ?? []).filter((r) => r.week === week), error: null });
        }
        return resolve({ data: table === "league_power_pulse_settings" ? null : [], error: null });
      },
    };
    return b;
  };
  return { client: { from } as unknown as SupabaseClient<Database>, log };
}

function state(season_type: string, week: number, season = "2026", league_season = season) {
  return { season_type, week, season, league_season };
}

function weeks(from: number) {
  return Array.from({ length: 19 - from }, (_, i) => from + i);
}

/** Week 10 ends Monday Nov 16; this is that week's Wednesday. */
const MID_SEASON = "2026-11-11T12:00:00Z";
const AFTER_SEASON = "2027-01-20T12:00:00Z";
const PRESEASON = "2026-08-20T12:00:00Z";

beforeEach(() => {
  vi.useFakeTimers();
  getNflState.mockReset();
  getSleeperWeeklyProjections.mockReset();
  getSleeperWeeklyProjections.mockResolvedValue([
    { player_id: "1", stats: { pts_ppr: 5 }, game_id: "g", player: null },
  ]);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const at = (iso: string) => vi.setSystemTime(new Date(iso));

/** Cases where both jobs start at the same week. */
const STARTS: Array<[string, string, unknown, number, Parameters<typeof fakeClient>[0]?]> = [
  ["regular season, at the live week", MID_SEASON, state("regular", 10), 10],
  ["regular season, Sleeper still on the week just played", "2026-11-17T12:00:00Z", state("regular", 10), 11],
  ["no answer from Sleeper, at the calendar's week", MID_SEASON, null, 10],
  ["preseason, at week 1", PRESEASON, state("pre", 3), 1],
  ["preseason with no calendar, at week 1", PRESEASON, state("pre", 3), 1, { kickoffs: {}, playedSeasons: [] }],
  [
    "off-season, new season with nothing played, at week 1",
    "2027-03-20T12:00:00Z",
    state("off", 0, "2027"),
    1,
    { kickoffs: {}, playedSeasons: [2026] },
  ],
  [
    "off-season, league season ahead of the finished one, at week 1",
    AFTER_SEASON,
    state("off", 0, "2026", "2027"),
    1,
    { kickoffs: { 2026: CALENDAR_2026 } },
  ],
];

const SKIPS: Array<[string, string, unknown]> = [
  ["the playoffs", AFTER_SEASON, state("post", 1)],
  ["the off-season after a finished season", AFTER_SEASON, state("off", 0)],
  ["a finished season with no answer from Sleeper", AFTER_SEASON, null],
  ["a finished season Sleeper still calls regular", AFTER_SEASON, state("regular", 18)],
];

const FAILS: Array<[string, unknown]> = [
  ["no answer from Sleeper and no calendar", null],
  ["off-season, games played and no calendar", state("off", 0)],
];

describe("runWeeklyProjectionsSync, default run", () => {
  it.each(STARTS)("%s", async (_name, now, live, start, data) => {
    at(now);
    getNflState.mockResolvedValue(live);
    const { client, log } = fakeClient(data);
    const result = await runWeeklyProjectionsSync(client);
    expect(result.weeks).toEqual(weeks(start));
    expect(log.cleared).toEqual(weeks(start));
  });

  it.each(SKIPS)("skips in %s", async (_name, now, live) => {
    at(now);
    getNflState.mockResolvedValue(live);
    const { client, log } = fakeClient();
    const result = await runWeeklyProjectionsSync(client);
    expect(result).toMatchObject({ skipped: true, weeks: [], totalStored: 0 });
    expect(result.reason).toContain("season is over");
    expect(getSleeperWeeklyProjections).not.toHaveBeenCalled();
    expect(log.cleared).toEqual([]);
  });

  it.each(FAILS)("fails with %s", async (_name, live) => {
    at(MID_SEASON);
    getNflState.mockResolvedValue(live);
    const { client } = fakeClient({ kickoffs: {} });
    await expect(runWeeklyProjectionsSync(client)).rejects.toThrow("nothing was written");
    expect(getSleeperWeeklyProjections).not.toHaveBeenCalled();
  });
});

describe("runWeeklyProjectionsSync, weeks passed in", () => {
  it("fetches a played week by hand but never blanks it", async () => {
    at(MID_SEASON);
    getNflState.mockResolvedValue(state("regular", 10));
    const { client, log } = fakeClient();
    const result = await runWeeklyProjectionsSync(client, { season: 2026, fromWeek: 8, toWeek: 11 });
    expect(result.weeks).toEqual([8, 9, 10, 11]);
    expect(log.cleared).toEqual([10, 11]);
  });

  it("drops played weeks from a game-day window", async () => {
    at("2026-11-17T12:00:00Z");
    getNflState.mockResolvedValue(state("regular", 10));
    const { client } = fakeClient();
    const result = await runWeeklyProjectionsSync(client, { fromWeek: 10, toWeek: 11, skipPlayedWeeks: true });
    expect(result.weeks).toEqual([11]);
  });
});

describe("runBuildBeaconProjections, default run", () => {
  // The fake holds no Sleeper rows, so the run ends after the load and the
  // weeks it asked for are the window it would have written.
  it.each(STARTS)("%s", async (_name, now, live, start, data) => {
    at(now);
    getNflState.mockResolvedValue(live);
    const { client, log } = fakeClient(data);
    const result = await runBuildBeaconProjections(client);
    expect(result.fromWeek).toBe(start);
    expect(log.sleeperReads).toEqual(weeks(start));
  });

  it.each(SKIPS)("skips in %s", async (_name, now, live) => {
    at(now);
    getNflState.mockResolvedValue(live);
    const { client, log } = fakeClient();
    const result = await runBuildBeaconProjections(client);
    expect(result).toMatchObject({ skipped: true, rowsWritten: 0 });
    expect(result.reason).toContain("season is over");
    expect(log.sleeperReads).toEqual([]);
    expect(log.upserts).toEqual([]);
    expect(log.deleted).toEqual([]);
  });

  it.each(FAILS)("fails with %s", async (_name, live) => {
    at(MID_SEASON);
    getNflState.mockResolvedValue(live);
    const { client, log } = fakeClient({ kickoffs: {} });
    await expect(runBuildBeaconProjections(client)).rejects.toThrow("nothing was written");
    expect(log.sleeperReads).toEqual([]);
  });
});

const JOBS = [
  ["sync", runWeeklyProjectionsSync],
  ["build", runBuildBeaconProjections],
] as const;

describe.each(JOBS)("%s, a season given with no week", (_name, run) => {
  it.each([
    ["the playoffs", state("post", 1)],
    ["the off-season", state("off", 0)],
    ["no answer from Sleeper", null],
  ])("skips the finished season in %s", async (_label, live) => {
    at(AFTER_SEASON);
    getNflState.mockResolvedValue(live);
    const { client, log } = fakeClient();
    const result = await run(client, { season: 2026 });
    expect(result.skipped).toBe(true);
    expect(log.upserts).toEqual([]);
    expect(log.sleeperReads).toEqual([]);
  });

  it("starts at the live week with no answer from Sleeper mid-season", async () => {
    at(MID_SEASON);
    getNflState.mockResolvedValue(null);
    const { client, log } = fakeClient();
    await run(client, { season: 2026 });
    const asked = _name === "sync" ? getSleeperWeeklyProjections.mock.calls.map((c) => c[1]) : log.sleeperReads;
    expect(asked).toEqual(weeks(10));
  });

  it("skips an earlier season", async () => {
    at(MID_SEASON);
    getNflState.mockResolvedValue(state("regular", 10));
    const { client, log } = fakeClient();
    const result = await run(client, { season: 2025 });
    expect(result.skipped).toBe(true);
    expect(log.upserts).toEqual([]);
    expect(log.sleeperReads).toEqual([]);
  });
});

describe.each(JOBS)("%s, default run edges", (_name, run) => {
  it("fails on a calendar read error rather than trusting Sleeper's week", async () => {
    at("2026-11-17T12:00:00Z");
    getNflState.mockResolvedValue(state("regular", 10));
    const { client, log } = fakeClient({ oddsError: "timeout" });
    const failed = expect(run(client)).rejects.toThrow("timeout");
    await vi.runAllTimersAsync();
    await failed;
    expect(getSleeperWeeklyProjections).not.toHaveBeenCalled();
    expect(log).toMatchObject({ sleeperReads: [], cleared: [], upserts: [], deleted: [] });
  });

  it("still skips a finished season when --to-week reaches past it", async () => {
    at(AFTER_SEASON);
    getNflState.mockResolvedValue(state("post", 1));
    const { client, log } = fakeClient();
    const result = await run(client, { toWeek: 20 });
    expect(result.skipped).toBe(true);
    expect(getSleeperWeeklyProjections).not.toHaveBeenCalled();
    expect(log.sleeperReads).toEqual([]);
  });

  it("fails in the regular season too when the calendar stops short", async () => {
    at("2026-12-25T12:00:00Z");
    getNflState.mockResolvedValue(state("regular", 16));
    const { client } = fakeClient({ kickoffs: { 2026: CALENDAR_2026.slice(0, 8) } });
    await expect(run(client)).rejects.toThrow("nothing was written");
    expect(getSleeperWeeklyProjections).not.toHaveBeenCalled();
  });

  it("does not place the week from a calendar that stops short", async () => {
    at(AFTER_SEASON);
    getNflState.mockResolvedValue(null);
    const { client } = fakeClient({ kickoffs: { 2026: CALENDAR_2026.slice(0, 16) } });
    await expect(run(client)).rejects.toThrow("nothing was written");
  });
});
