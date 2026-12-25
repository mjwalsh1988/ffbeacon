/**
 * Coverage for the write-loop change in lib/build-beacon-projections.ts
 * (projection engine review, finding 3): the mirrored row's own
 * sleeper_player_id is now the primary write key, and a player-week that
 * still has none after the engine's own fallback is counted and logged
 * rather than dropped with no evidence it happened.
 *
 * The rest of this file is deliberately untested here, matching its own
 * header: it is "the I/O half", and every judgment it makes lives in
 * lib/projections/, which is pure and gets its own test files (engine.test.ts
 * in particular pins the sleeperPlayerId preference this test exercises end
 * to end). This file is the smallest fake Supabase client that satisfies one
 * full run of runBuildBeaconProjections, in the spirit of the house pattern
 * used in lib/projections/read.test.ts and lib/power-pulse/load.test.ts.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { runBuildBeaconProjections } from "./build-beacon-projections";

// A hand run asks Sleeper which weeks are played. No test may reach it.
const getNflState = vi.fn();

vi.mock("./sleeper", () => ({
  currentNflSeason: () => "2026",
  getNflState: () => getNflState(),
}));

type Row = Record<string, unknown>;

function fakeClient(opts: {
  sleeperRows: Row[];
  players: Row[];
  upserted: Row[][];
}): SupabaseClient<Database> {
  function builderFor(table: string) {
    let mode: "select" | "upsert" | "delete" | null = null;

    const b: Record<string, unknown> = {
      select() {
        if (mode === null) mode = "select";
        return b;
      },
      eq: () => b,
      gte: () => b,
      lte: () => b,
      lt: () => b,
      not: () => b,
      in: () => b,
      order: () => b,
      limit: () => b,
      range: () => b,
      gt: () => b,
      maybeSingle: () => b,
      upsert(rows: Row[]) {
        mode = "upsert";
        opts.upserted.push(rows);
        return b;
      },
      delete() {
        mode = "delete";
        return b;
      },
      then(resolve: (v: unknown) => void) {
        if (mode === "upsert") {
          resolve({ error: null });
          return;
        }
        if (mode === "delete") {
          resolve({ data: [], error: null });
          return;
        }
        // mode === "select"
        switch (table) {
          case "league_power_pulse_settings":
            // No stored row: the builder falls back to code defaults.
            resolve({ data: null, error: null });
            return;
          case "player_weekly_projections":
            resolve({ data: opts.sleeperRows, error: null });
            return;
          case "players":
            resolve({ data: opts.players, error: null });
            return;
          case "player_stats":
          case "nfl_game_odds":
            resolve({ data: [], error: null });
            return;
          default:
            resolve({ data: [], error: null });
        }
      },
    };
    return b;
  }

  return {
    from: (table: string) => builderFor(table),
  } as unknown as SupabaseClient<Database>;
}

function sleeperRow(over: Partial<Row> & { id: string; player_id: string; sleeper_player_id: string }): Row {
  return {
    week: 1,
    opponent: "CHI",
    team: "DET",
    stat_line: null,
    availability: "unprojected",
    projected_pts_ppr: 5,
    projected_pts_half_ppr: 4,
    projected_pts_std: 3,
    ...over,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runBuildBeaconProjections: write key and drop accounting", () => {
  it("writes a player-week using the mirrored row's own sleeper_player_id even when the players table has no mapping for him", async () => {
    const upserted: Row[][] = [];
    const client = fakeClient({
      sleeperRows: [
        sleeperRow({ id: "s1", player_id: "player-good", sleeper_player_id: "authoritative-good" }),
      ],
      // No external_ids.sleeper on the players row at all: before this fix,
      // that alone would have dropped the player-week.
      players: [{ id: "player-good", position: "RB", team: "DET", external_ids: {} }],
      upserted,
    });

    const result = await runBuildBeaconProjections(client, {
      season: 2026,
      fromWeek: 1,
      toWeek: 1,
    });

    expect(result.skipped).toBe(false);
    expect(result.droppedNoSleeperId).toBe(0);
    expect(result.rowsWritten).toBe(1);
    const rows = upserted.flat();
    expect(rows).toHaveLength(1);
    expect(rows[0].player_id).toBe("player-good");
    expect(rows[0].sleeper_player_id).toBe("authoritative-good");
  });

  it("counts and logs a player-week that has no sleeper_player_id anywhere, rather than dropping it silently", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const upserted: Row[][] = [];
    const client = fakeClient({
      sleeperRows: [
        sleeperRow({ id: "s1", player_id: "player-good", sleeper_player_id: "authoritative-good" }),
        // Neither the mirrored row nor the players table has an id for this one.
        sleeperRow({ id: "s2", player_id: "player-bad", sleeper_player_id: "" }),
      ],
      players: [
        { id: "player-good", position: "RB", team: "DET", external_ids: {} },
        { id: "player-bad", position: "RB", team: "DET", external_ids: {} },
      ],
      upserted,
    });

    const result = await runBuildBeaconProjections(client, {
      season: 2026,
      fromWeek: 1,
      toWeek: 1,
    });

    expect(result.skipped).toBe(false);
    expect(result.droppedNoSleeperId).toBe(1);
    expect(result.rowsWritten).toBe(1);
    const rows = upserted.flat();
    expect(rows.map((r) => r.player_id)).toEqual(["player-good"]);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0][0])).toContain("player-bad");
  });

  it("returns phase timings for every named phase, so a slow run can be diagnosed", async () => {
    const upserted: Row[][] = [];
    const client = fakeClient({
      sleeperRows: [
        sleeperRow({ id: "s1", player_id: "player-good", sleeper_player_id: "authoritative-good" }),
      ],
      players: [{ id: "player-good", position: "RB", team: "DET", external_ids: {} }],
      upserted,
    });

    const result = await runBuildBeaconProjections(client, {
      season: 2026,
      fromWeek: 1,
      toWeek: 1,
    });

    expect(Object.keys(result.phaseTimings).sort()).toEqual(
      ["clearStale", "compute", "environment", "sleeperLoad", "stats", "subjects", "upsert"].sort(),
    );
    for (const ms of Object.values(result.phaseTimings)) {
      expect(ms).toBeGreaterThanOrEqual(0);
    }
  });
});

/**
 * A fake that applies the filters, the order, the keyset cursor and the 1,000
 * row response cap to the projection reads, so a read that stops early, skips a
 * page or repeats one shows up as a wrong row count.
 */
function cappedClient(opts: {
  sleeperRows: Row[];
  players: Row[];
  upserted: Row[][];
  failWeek?: number;
  pages: Array<{ week: unknown; returned: number; orderedBy: string | null }>;
  filters?: Array<Record<string, unknown>>;
}): SupabaseClient<Database> {
  const CAP = 1000;
  function builderFor(table: string) {
    let mode: "select" | "upsert" | "delete" = "select";
    const equals = new Map<string, unknown>();
    let after: { column: string; value: string } | null = null;
    let orderedBy: string | null = null;
    let limit = CAP;
    let ids: unknown[] | null = null;

    const b: Record<string, unknown> = {
      select: () => b,
      gte: () => b,
      lte: () => b,
      lt: () => b,
      not: () => b,
      range: () => b,
      maybeSingle: () => b,
      eq(column: string, value: unknown) {
        equals.set(column, value);
        return b;
      },
      in(_column: string, values: unknown[]) {
        ids = values;
        return b;
      },
      order(column: string) {
        orderedBy = column;
        return b;
      },
      gt(column: string, value: string) {
        after = { column, value };
        return b;
      },
      limit(n: number) {
        limit = Math.min(n, CAP);
        return b;
      },
      upsert(rows: Row[]) {
        mode = "upsert";
        opts.upserted.push(rows);
        return b;
      },
      delete() {
        mode = "delete";
        return b;
      },
      then(resolve: (v: unknown) => void) {
        if (mode === "upsert") return resolve({ error: null });
        if (mode === "delete") return resolve({ data: [], error: null });
        if (table === "league_power_pulse_settings") return resolve({ data: null, error: null });
        if (table === "players") {
          return resolve({ data: opts.players.filter((p) => ids?.includes(p.id)).slice(0, CAP), error: null });
        }
        if (table !== "player_weekly_projections") return resolve({ data: [], error: null });
        const week = equals.get("week");
        if (opts.failWeek !== undefined && week === opts.failWeek) {
          return resolve({ data: null, error: { message: "canceling statement due to statement timeout" } });
        }
        const key = (row: Row) => String(row[orderedBy ?? "sleeper_player_id"]);
        const cursor = after;
        const data = opts.sleeperRows
          .filter((row) => week === undefined || row.week === week)
          .filter((row) => !cursor || String(row[cursor.column]) > cursor.value)
          .sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0))
          .slice(0, limit);
        opts.pages.push({ week, returned: data.length, orderedBy });
        opts.filters?.push(Object.fromEntries(equals));
        return resolve({ data, error: null });
      },
    };
    return b;
  }

  return { from: (table: string) => builderFor(table) } as unknown as SupabaseClient<Database>;
}

describe("runBuildBeaconProjections: the sleeper load", () => {
  const sizes: Record<number, number> = { 1: 2300, 2: 1000, 3: 40 };
  const sleeperRows: Row[] = [];
  const players: Row[] = [];
  for (let i = 0; i < sizes[1]; i++) {
    players.push({ id: `player-${i}`, position: "RB", team: "DET", external_ids: {} });
  }
  for (const [week, size] of Object.entries(sizes)) {
    for (let i = 0; i < size; i++) {
      sleeperRows.push(
        sleeperRow({
          id: `${week}-${i}`,
          player_id: `player-${i}`,
          sleeper_player_id: `sl-${String(i).padStart(5, "0")}`,
          week: Number(week),
        }),
      );
    }
  }

  it("reads one week at a time past the 1,000 row cap, each row exactly once", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const upserted: Row[][] = [];
    const pages: Array<{ week: unknown; returned: number; orderedBy: string | null }> = [];
    const filters: Array<Record<string, unknown>> = [];
    const client = cappedClient({ sleeperRows, players, upserted, pages, filters });

    const result = await runBuildBeaconProjections(client, { season: 2026, fromWeek: 1, toWeek: 3 });

    expect(result.sleeperRows).toBe(3340);
    expect(result.rowsWritten).toBe(3340);
    const keys = new Set(upserted.flat().map((r) => `${r.week}|${r.sleeper_player_id}`));
    expect(keys.size).toBe(3340);
    expect(pages.map((p) => [p.week, p.returned])).toEqual([
      [1, 1000],
      [1, 1000],
      [1, 300],
      [2, 1000],
      [2, 0],
      [3, 40],
    ]);
    expect(new Set(pages.map((p) => p.orderedBy))).toEqual(new Set(["sleeper_player_id"]));
    for (const filter of filters) {
      expect(filter).toMatchObject({ source: "sleeper", season_type: "regular", season: 2026 });
    }
    expect(filters).toHaveLength(pages.length);
  });

  it("throws when one week's read fails, and writes nothing", async () => {
    const upserted: Row[][] = [];
    const client = cappedClient({ sleeperRows, players, upserted, pages: [], failWeek: 2 });

    await expect(runBuildBeaconProjections(client, { season: 2026, fromWeek: 1, toWeek: 3 })).rejects.toThrow(
      "beacon projections sleeper load failed: canceling statement due to statement timeout",
    );
    expect(upserted).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Which rows a run writes and clears. Played and kicked-off games keep theirs.
// ---------------------------------------------------------------------------

const WEEK = 7 * 86400000;
/** 2026, one Monday night kickoff a week. */
const CALENDAR_2026 = Array.from({ length: 18 }, (_, i) => ({
  week: i + 1,
  kickoff_at: new Date(Date.parse("2026-09-15T00:15:00Z") + i * WEEK).toISOString(),
}));
/** Week 10's Wednesday. */
const MID_SEASON = "2026-11-11T12:00:00Z";
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const state = (season_type: string, week: number) => ({ season_type, week, season: "2026", league_season: "2026" });

type Log = {
  /** Weeks whose Sleeper rows the build asked for. */
  sleeperReads: number[];
  /** Weeks the sync blanked. */
  cleared: number[];
  /** Weeks the build looked for stale rows in. */
  staleReads: number[];
  /** One entry per delete call: the updated_at bound it carried. */
  deleteBounds: unknown[];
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

function windowClient(opts: Data = {}) {
  const kickoffs = opts.kickoffs ?? { 2026: CALENDAR_2026 };
  const played = opts.playedSeasons ?? [2026];
  const log: Log = { sleeperReads: [], cleared: [], staleReads: [], deleteBounds: [], upserts: [], deleted: [] };
  const from = (table: string) => {
    const equals = new Map<string, unknown>();
    let mode = "select";
    let columns = "";
    let ids: string[] = [];
    let updatedBefore: string | undefined;
    let after: string | undefined;
    let span: [number, number] = [0, 999];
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
      gt(_column: string, value: string) {
        after = value;
        return b;
      },
      lt(_column: string, value: string) {
        updatedBefore = value;
        return b;
      },
      lte: () => b,
      not: () => b,
      in(_column: string, values: string[]) {
        ids = values;
        return b;
      },
      order: () => b,
      limit(n: number) {
        span = [0, Math.min(n, 1000) - 1];
        return b;
      },
      range(first: number, last: number) {
        span = [first, Math.min(last, first + 999)];
        return b;
      },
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
        if (mode === "delete") {
          log.deleted.push(...ids);
          log.deleteBounds.push(updatedBefore);
        }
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
            // Only the stale read is bounded by updated_at.
            if (updatedBefore !== undefined) log.staleReads.push(week);
            const key = (r: Row) => String(r.sleeper_player_id);
            const data = (opts.stored ?? [])
              .filter((r) => r.week === week && (after === undefined || key(r) > after))
              .sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0))
              .slice(span[0], span[1] + 1);
            return resolve({ data, error: null });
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

function weekRow(playerId: string, team: string | null, week: number): Row {
  return {
    player_id: playerId,
    sleeper_player_id: `sl-${playerId}`,
    week,
    opponent: "CHI",
    team,
    stat_line: null,
    availability: "unprojected",
    projected_pts_ppr: 7,
    projected_pts_half_ppr: 6,
    projected_pts_std: 5,
  };
}

const playerRow = (id: string, team: string): Row => ({ id, position: "RB", team, external_ids: {} });

describe("runBuildBeaconProjections, rows written and cleared", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getNflState.mockReset();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const data = (week: number): Data => ({
    sleeperRows: [weekRow("a", "DET", week)],
    players: [playerRow("a", "DET")],
    stored: [{ id: `old-${week}`, player_id: "gone", team: "DET", sleeper_player_id: "z", week }],
  });

  it("writes the live week and clears its stale row", async () => {
    at(MID_SEASON);
    getNflState.mockResolvedValue(state("regular", 10));
    const { client, log } = windowClient(data(10));
    const result = await runBuildBeaconProjections(client);
    expect(result).toMatchObject({ rowsWritten: 1, keptStarted: 0 });
    expect(log.deleted).toEqual(["old-10"]);
  });

  it.each([
    [8, 11, [10, 11]],
    [5, 8, []],
  ])("by hand for weeks %i to %i clears unplayed weeks only", async (fromWeek, toWeek, expected) => {
    at(MID_SEASON);
    getNflState.mockResolvedValue(state("regular", 10));
    const { client, log } = windowClient({
      sleeperRows: [weekRow("a", "DET", fromWeek)],
      players: [playerRow("a", "DET")],
    });
    await runBuildBeaconProjections(client, { season: 2026, fromWeek, toWeek });
    expect(log.staleReads).toEqual(expected);
    // The played week's row may only be added, never written over.
    expect(log.upserts.map((u) => [u.ignoreDuplicates, u.rows.map((r) => r.week)])).toEqual([[true, [fromWeek]]]);
  });

  const storedRows = (count: number, week: number): Row[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `old-${i}`,
      player_id: `gone-${i}`,
      team: "DET",
      sleeper_player_id: `m-${String(i).padStart(5, "0")}`,
      week,
    }));

  it("reads and deletes more than 1,000 stale rows, each once", async () => {
    at(MID_SEASON);
    getNflState.mockResolvedValue(state("regular", 10));
    const { client, log } = windowClient({ ...data(10), stored: storedRows(1500, 10) });
    await runBuildBeaconProjections(client, { season: 2026, fromWeek: 10, toWeek: 10 });
    expect(log.deleted).toHaveLength(1500);
    expect(new Set(log.deleted).size).toBe(1500);
    expect(log.deleteBounds).toHaveLength(8);
    expect(log.deleteBounds.every((bound) => typeof bound === "string")).toBe(true);
  });

  it("keeps a kicker released after his team played, found past the first 1,000 stored rows", async () => {
    at("2026-12-25T14:00:00Z");
    getNflState.mockResolvedValue(state("regular", 16));
    const { client, log } = windowClient({
      kickoffs: {
        2026: [
          ...CALENDAR_2026,
          { week: 16, home_team: "PHI", away_team: "HOU", kickoff_at: "2026-12-25T01:15:00Z" },
        ],
      },
      sleeperRows: [weekRow("cut", null, 16)],
      players: [{ id: "cut", position: "K", team: null, external_ids: {} }],
      stored: [
        ...storedRows(1200, 16),
        { id: "old-cut", player_id: "cut", team: "PHI", sleeper_player_id: "sl-cut", week: 16 },
      ],
    });
    const result = await runBuildBeaconProjections(client);
    expect(log.upserts.map((u) => u.ignoreDuplicates)).toEqual([true]);
    expect(result.keptStarted).toBe(1);
  });

  it("leaves a game that has kicked off as it was stored", async () => {
    at("2026-12-25T14:00:00Z");
    getNflState.mockResolvedValue(state("regular", 16));
    const game = (home_team: string, kickoff_at: string | null) => ({
      week: 16,
      home_team,
      away_team: `${home_team}-away`,
      kickoff_at,
    });
    const teams = { kicked: "PHI", later: "DET", teammate: "KC", own: "SEA" };
    const stat = (player_id: string, offense_team: string | null) => ({
      id: `stat-${player_id}`,
      player_id,
      season: 2026,
      week: 16,
      offense_team,
      players: { position: "RB" },
    });
    const { client, log } = windowClient({
      kickoffs: {
        2026: [
          ...CALENDAR_2026,
          game("PHI", "2026-12-25T01:15:00Z"),
          game("DET", "2026-12-29T01:15:00Z"),
          game("KC", null),
        ],
      },
      sleeperRows: Object.entries(teams).map(([id, team]) => weekRow(id, team, 16)),
      players: Object.entries(teams).map(([id, team]) => playerRow(id, team)),
      // No kickoff for KC or SEA: the stat rows alone show those games started.
      statRows: [stat("someone", "KC"), stat("own", null)],
      stored: ["PHI", "KC", "DET"].map((team) => ({
        id: `old-${team}`,
        player_id: `gone-${team}`,
        team,
        sleeper_player_id: `z-${team}`,
        week: 16,
      })),
    });

    const result = await runBuildBeaconProjections(client);

    const written = (ignore: boolean) =>
      log.upserts.filter((u) => u.ignoreDuplicates === ignore).flatMap((u) => u.rows);
    expect(written(false).map((r) => r.player_id)).toEqual(["later"]);
    // A started game is only ever added where no row exists, with no figure.
    expect(written(true).map((r) => r.player_id).sort()).toEqual(["kicked", "own", "teammate"]);
    expect(written(true)[0]).toMatchObject({
      projected_pts_ppr: null,
      projected_pts_half_ppr: null,
      projected_pts_std: null,
      stat_line: null,
      availability: "unprojected",
      opponent: "CHI",
      metadata: { blend_weight: 0 },
    });
    expect(result.keptStarted).toBe(3);
    expect(log.deleted).toEqual(["old-DET"]);
  });
});
