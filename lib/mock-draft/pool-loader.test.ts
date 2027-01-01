import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { currentNflSeason } from "@/lib/nfl-season";
import type { RankedPlayer } from "@/lib/on-the-clock/board-types";
import { createPoolLoaders, loadPoolPlayers, readPoolAdpDate } from "./pool-loader";
import type { PoolInput } from "./types";

const mocks = vi.hoisted(() => ({ board: vi.fn(), adp: vi.fn(), accuracy: vi.fn(), projections: vi.fn(async (): Promise<unknown[]> => []) }));
vi.mock("@/lib/on-the-clock/board-loader", async (original) => ({
  ...(await original<typeof import("@/lib/on-the-clock/board-loader")>()),
  loadRankedBoard: mocks.board,
}));
vi.mock("@/lib/on-the-clock/history-lookup", () => ({ resolveAdpSnapshot: mocks.adp }));
vi.mock("@/lib/power-pulse/load", () => ({ loadAccuracy: mocks.accuracy, loadProjections: mocks.projections }));
vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClockStrict: async () => ({ season: 2026, currentWeek: 17, gradedSeason: 2026 }),
}));

type Row = Record<string, unknown>;

/** A client that applies filters and, like PostgREST, never returns more than 1,000 rows. */
function client(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = [];
      let range: [number, number] = [0, 999];
      let limit = 1000;
      const orders: { column: string; sign: number }[] = [];
      const has = (row: Row, column: string) => {
        if (!(column in row)) throw new Error(`${table} has no column ${column}`);
        return row[column];
      };
      const compare = (a: unknown, b: unknown) =>
        typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
      const run = () =>
        (tables[table] ?? [])
          .filter((row) => filters.every((f) => f(row)))
          .sort((a, b) => {
            for (const { column, sign } of orders) {
              const by = sign * compare(has(a, column), has(b, column));
              if (by !== 0) return by;
            }
            return 0;
          })
          .slice(range[0], range[1] + 1)
          .slice(0, Math.min(limit, 1000));
      const builder = {
        select: () => builder,
        order: (column: string, options?: { ascending?: boolean }) => (
          orders.push({ column, sign: options?.ascending === false ? -1 : 1 }),
          builder
        ),
        is: (column: string, value: unknown) => (filters.push((r) => has(r, column) === value), builder),
        eq: (column: string, value: unknown) => (filters.push((r) => has(r, column) === value), builder),
        not: (column: string) => (filters.push((r) => has(r, column) !== null), builder),
        in: (column: string, values: unknown[]) => (filters.push((r) => values.includes(has(r, column))), builder),
        gt: (column: string, value: number) => (filters.push((r) => Number(has(r, column)) > value), builder),
        gte: (column: string, value: string | number) => (
          filters.push((r) => (typeof value === "number" ? Number(has(r, column)) >= value : String(has(r, column)) >= value)),
          builder
        ),
        lte: (column: string, value: string) => (filters.push((r) => String(has(r, column)) <= value), builder),
        range: (from: number, to: number) => ((range = [from, to]), builder),
        limit: (n: number) => ((limit = n), builder),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (value: { data: Row[]; error: null }) => unknown) => resolve({ data: run(), error: null }),
      };
      return builder;
    },
  } as unknown as Parameters<typeof loadPoolPlayers>[0];
}

const COUNT = 1205;
const ids = Array.from({ length: COUNT }, (_, i) => `id-${String(i).padStart(4, "0")}`);
const board: RankedPlayer[] = ids.map((id, i) => ({
  playerId: id,
  sleeperId: `s-${id}`,
  name: id,
  position: "WR",
  team: null,
  overallRank: i + 1,
  positionRank: i + 1,
  tier: 1,
  value: 100,
  isRookie: false,
}));

const DATES = Array.from({ length: 29 }, (_, i) => `2026-12-${String(30 - i).padStart(2, "0")}`);

const tables: Record<string, Row[]> = {
  format_configs: ["dynasty-ppr-sflex", "dynasty-half-ppr-sflex"].map((slug) => ({
    slug,
    id: "f1",
    scoring_type: "ppr",
    te_premium_bonus: 0,
  })),
  // More ranked players than one page, the watched ones among them.
  rankings: ids.map((id, i) => ({
    id: i,
    format_config_id: "f1",
    source: "ffbeacon",
    season: 2026,
    week: null,
    overall_rank: i + 1,
    players: { position: "WR", external_ids: { sleeper: `s-${id}` } },
  })),
  source_registry: [],
  players: ids.map((id) => ({ id, first_name: "A", last_name: id })),
  draft_value_targets: ids.map((id) => ({
    format_slug: "dynasty-ppr-sflex",
    season: 2026,
    player_id: id,
    projection_source: "sleeper",
    points_above_replacement: 1,
  })),
  player_positional_finishes: ids.map((id, i) => ({
    player_id: id,
    season: 2026,
    scoring: "pts_ppr",
    position: "WR",
    finish: i + 1,
    total_points: 50,
  })),
  // The first 50 players hold 1,250 rows between them, more than one page.
  player_stats: ids
    .flatMap((id, i) =>
      Array.from({ length: i < 50 ? 25 : 2 }, () => ({
        player_id: id,
        season: 2026,
        season_type: "regular",
        gp: 1,
        rec: 1,
      })),
    )
    .map((row, i) => ({ ...row, id: i })),
  // The values match back to December 2, then differ.
  // 29 dates of 50 players, more than one page of history.
  player_market_snapshots: [...DATES, "2026-12-01"].flatMap((date) =>
    ids.slice(0, 50).map((id) => ({
      snapshot_date: date,
      season: 2026,
      source: "sleeper",
      season_type: "regular",
      sleeper_player_id: `s-${id}`,
      adp_value: date === "2026-12-01" ? "2" : "1",
    })),
  ),
};

const input: PoolInput = {
  formatSlug: "dynasty-ppr-sflex",
  teams: 12,
  lineup: { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: 1, K: 0, DEF: 0 },
  rookiePicks: true,
  rookieRounds: 1,
  rookieClassYear: 2027,
  projectionSource: "sleeper",
};

beforeEach(() => {
  bustMemo("mock-draft-adp");
  mocks.board.mockReset();
  mocks.adp.mockReset();
  mocks.board.mockResolvedValue({ status: "ok", players: board });
  mocks.adp.mockResolvedValue({
    adpKey: "dynasty_2qb",
    snapshotDate: "2026-12-30",
    adpBySleeperId: Object.fromEntries(ids.map((id, i) => [`s-${id}`, i + 1])),
  });
  mocks.accuracy.mockResolvedValue(new Map());
});

describe("loadPoolPlayers", () => {
  it("reads past the 1,000 row cap", async () => {
    const { players, adpAsOf } = await loadPoolPlayers(client(tables), input);
    expect(players).toHaveLength(COUNT);
    const last = players[COUNT - 1];
    expect(last.sortName).toBe(`${ids[COUNT - 1]} a`);
    expect(last.production).toEqual({ season: 2026, pointsAboveReplacement: 1 });
    expect(players[0].stats).toMatchObject({ totalPoints: 50, pointsPerGame: 2 });
    expect(last.stats).toMatchObject({ positionFinish: COUNT, pointsPerGame: 25 });
    expect(adpAsOf).toBe("2026-12-02");
    expect(mocks.accuracy).toHaveBeenCalledWith(expect.anything(), ids, "pts_ppr", "sleeper");
  });

  describe("the weekly line", () => {
    const projection = (playerId: string, week: number) => ({ playerId, week, team: "BUF", ppr: 10, halfPpr: 9, std: 8 });
    const game = (id: string, week: number, points: number) => ({
      id: `g-${id}-${week}`,
      player_id: id,
      season: 2026,
      week,
      season_type: "regular",
      gp: 1,
      rec: 1,
      pts_ppr: points,
    });
    const last = ids[COUNT - 1];
    const withWeeks = {
      ...tables,
      player_stats: [game(ids[0], 1, 14), game(ids[0], 2, 7.5), game(last, 1, 14)],
    };

    it("sets each game beside the room's own projection source, for the first players only", async () => {
      mocks.projections.mockResolvedValue([projection(ids[0], 1), projection(ids[0], 2)]);
      const { players } = await loadPoolPlayers(client(withWeeks), input);
      const [, asked, season, , , source] = mocks.projections.mock.calls.at(-1) as unknown[];
      expect(asked).toEqual(ids.slice(0, 300));
      expect([season, source]).toEqual([2026, input.projectionSource]);
      expect(players[0].stats?.weekly).toEqual([4, -2.5]);
      expect(players[COUNT - 1].stats).not.toHaveProperty("weekly");
    });

    it("starts the draft without the line when its read fails", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      mocks.projections.mockRejectedValue(new Error("read failed"));
      const { players } = await loadPoolPlayers(client(withWeeks), input);
      mocks.projections.mockResolvedValue([]);
      expect(players[0].stats).toMatchObject({ pointsPerGame: 25 });
      expect(players[0].stats).not.toHaveProperty("weekly");
      expect(logged).toHaveBeenCalled();
      logged.mockRestore();
    });
  });

  describe("the market figures", () => {
    const trend = (id: string, n: number, over: Row = {}): Row => ({
      id: n,
      player_id: id,
      format_config_id: "f1",
      source: "ffbeacon",
      change_30d: 340.4,
      trend_30d: "up",
      show_trend_30d: true,
      updated_at: new Date().toISOString(),
      ...over,
    });
    const drafts = (id: string, over: Row = {}): Row => ({
      format_slug: "dynasty-ppr-sflex",
      player_pool: "everyone",
      player_id: id,
      season: Number(currentNflSeason()),
      picks_sampled: 113,
      earliest_pick: 18,
      latest_pick: 41,
      adp_median: "27.4",
      ...over,
    });
    const load = async (over: Record<string, Row[]>) =>
      (await loadPoolPlayers(client({ ...tables, ...over }), input)).players;

    it("reads both past the 1,000 row cap", async () => {
      const players = await load({
        player_value_trends: ids.map((id, n) => trend(id, n)),
        draft_market_adp: ids.map((id) => drafts(id)),
      });
      const last = players[COUNT - 1];
      expect(last.trend30).toEqual({ change: 340 });
      expect(last.realDrafts).toEqual([113, 18, 41, 27, Number(currentNflSeason())]);
    });

    it("takes trends from the room's own source and format only", async () => {
      const players = await load({
        player_value_trends: [
          trend(ids[0], 1, { source: "ktc", change_30d: 999 }),
          trend(ids[0], 2, { format_config_id: "f2", change_30d: 999 }),
          trend(ids[0], 3, { change_30d: -50, trend_30d: "down" }),
        ],
      });
      expect(players[0].trend30).toEqual({ change: -50 });
    });

    it("calls a small move flat, and keeps no history apart from no change", async () => {
      const players = await load({
        player_value_trends: [
          trend(ids[0], 1, { change_30d: 12, trend_30d: "stable" }),
          trend(ids[1], 2, { change_30d: null, trend_30d: null }),
          trend(ids[2], 3, { show_trend_30d: false }),
        ],
      });
      expect(players.slice(0, 4).map((p) => p.trend30)).toEqual([{ change: 12, flat: true }, null, null, null]);
    });

    it("needs 10 drafts, prefers the newer season, and skips rookie drafts and old ones", async () => {
      const season = Number(currentNflSeason());
      const players = await load({
        draft_market_adp: [
          drafts(ids[0], { picks_sampled: 9 }),
          drafts(ids[1], { season: season - 1, picks_sampled: 44 }),
          drafts(ids[1], { picks_sampled: 10 }),
          drafts(ids[2], { player_pool: "rookies" }),
          drafts(ids[3], { season: season - 2 }),
          drafts(ids[4], { format_slug: "dynasty-ppr-tep" }),
        ],
      });
      expect(players[1].realDrafts).toEqual([10, 18, 41, 27, season]);
      for (const n of [0, 2, 3, 4]) expect(players[n]).not.toHaveProperty("realDrafts");
    });

    /** The two card reads fail for their first `times` calls. */
    const flaky = (times: number, over: Record<string, Row[]> = {}) => {
      const db = client({ ...tables, ...over });
      const from = db.from.bind(db);
      const calls = new Map<string, number>();
      db.from = ((table: string) => {
        if (table === "player_value_trends" || table === "draft_market_adp") {
          calls.set(table, (calls.get(table) ?? 0) + 1);
          if (calls.get(table)! <= times) throw new Error("down");
        }
        return from(table as "players");
      }) as typeof db.from;
      return { db, calls };
    };

    it("tries a failed read once more", async () => {
      const { db } = flaky(1, { player_value_trends: [trend(ids[0], 1)], draft_market_adp: [drafts(ids[0])] });
      const { players } = await loadPoolPlayers(db, input);
      expect(players[0].trend30).toEqual({ change: 340 });
      expect(players[0].realDrafts).toBeDefined();
      expect(players[0]).not.toHaveProperty("trendUnread");
      expect(players[0]).not.toHaveProperty("realDraftsUnread");
    });

    it("starts the draft without them after two failures, and records that they were not read", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const { db, calls } = flaky(2);
      const { players } = await loadPoolPlayers(db, input);
      expect([...calls.values()]).toEqual([2, 2]);
      expect(players[0]).not.toHaveProperty("trend30");
      expect(players[0]).not.toHaveProperty("realDrafts");
      expect(players[0]).toMatchObject({ trendUnread: true, realDraftsUnread: true });
      expect(logged).toHaveBeenCalledTimes(2);
      logged.mockRestore();
    });

    it("leaves the change out when the format has no trend rows", async () => {
      const players = await load({ player_value_trends: [] });
      expect(players[0]).not.toHaveProperty("trend30");
      expect(players[0]).not.toHaveProperty("trendUnread");
    });

    it("leaves the change out when the newest trend row is over 3 days old", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const old = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
      const stale = await load({ player_value_trends: [trend(ids[0], 1, { updated_at: old(4) })] });
      expect(stale[0]).not.toHaveProperty("trend30");
      expect(logged).toHaveBeenCalledTimes(1);
      const fresh = await load({
        player_value_trends: [trend(ids[0], 1, { updated_at: old(9) }), trend(ids[1], 2, { updated_at: old(2) })],
      });
      expect(fresh[0].trend30).toEqual({ change: 340 });
      logged.mockRestore();
    });
  });

  const production = async (rows: Row[]) => {
    const { players } = await loadPoolPlayers(client({ ...tables, draft_value_targets: rows }), input);
    return players[0].production;
  };
  const row = (projection_source: string | null, season = 2026, points = 1) => ({
    format_slug: "dynasty-ppr-sflex",
    season,
    player_id: ids[0],
    projection_source,
    points_above_replacement: points,
  });

  it("leaves production out when another engine built the board", async () => {
    expect(await production([row("ffbeacon")])).toBeNull();
  });

  it("ignores unmarked rows once the format has marked ones", async () => {
    expect(await production([row("sleeper", 2026, 3), row(null, 2027, 9)])).toEqual({
      season: 2026,
      pointsAboveReplacement: 3,
    });
  });

  it("uses unmarked rows until the format has marked ones", async () => {
    expect(await production([row(null, 2026, 4)])).toEqual({ season: 2026, pointsAboveReplacement: 4 });
  });

  it("throws when the board does not load", async () => {
    mocks.board.mockResolvedValue({ status: "error", players: [] });
    await expect(loadPoolPlayers(client(tables), input)).rejects.toThrow("board not loaded");
  });
});

describe("loadRookiePicks", () => {
  it("values each slot of the class and leaves a missing third null", async () => {
    const pick = (pick_position: string, value: number) => ({
      id: pick_position,
      format_config_id: "f1",
      source: "ffbeacon",
      season: 2027,
      round: 1,
      captured_at: "2026-12-30",
      pick_position,
      value,
    });
    const loaders = createPoolLoaders(
      client({ ...tables, draft_pick_values: [pick("early", 4000), pick("late", 2000)] }),
    );
    const picks = await loaders.loadRookiePicks(input);
    expect(picks).toHaveLength(12);
    expect(picks[0].estimatedValue).toBe(4375);
    expect(picks[5].estimatedValue).toBeNull();
  });
});

describe("readPoolAdpDate", () => {
  const SLUG = "dynasty-ppr-sflex";
  const DATE = { date: "2026-12-02", changed: true };

  it("answers the date the room would show from one rankings read, and keeps it", async () => {
    expect(await readPoolAdpDate(client(tables), SLUG)).toEqual(DATE);
    expect(mocks.board).not.toHaveBeenCalled();
    mocks.adp.mockClear();
    expect(await readPoolAdpDate(client(tables), SLUG)).toEqual(DATE);
    expect(mocks.adp).not.toHaveBeenCalled();
  });

  it("reads one ADP key's snapshot once for the formats that share it", async () => {
    await Promise.all([SLUG, "dynasty-half-ppr-sflex"].map((slug) => readPoolAdpDate(client(tables), slug)));
    expect(mocks.adp).toHaveBeenCalledTimes(1);
  });

  it("keys what it keeps by both sources", async () => {
    await readPoolAdpDate(client(tables), SLUG);
    bustMemo("mock-draft-adp-date:ffbeacon:sleeper:");
    bustMemo("mock-draft-adp-snapshot:");
    mocks.adp.mockClear();
    await readPoolAdpDate(client(tables), SLUG);
    expect(mocks.adp).toHaveBeenCalledTimes(1);
  });

  it("says no change was found, and the pool then keeps no date", async () => {
    const quiet = {
      ...tables,
      player_market_snapshots: tables.player_market_snapshots.filter((r) => r.snapshot_date !== "2026-12-01"),
    };
    // Its own ADP key: a found answer is kept by key, date and players.
    mocks.adp.mockResolvedValue({
      adpKey: "quiet",
      snapshotDate: "2026-12-30",
      adpBySleeperId: Object.fromEntries(ids.map((id, i) => [`s-${id}`, i + 1])),
    });
    expect(await readPoolAdpDate(client(quiet), SLUG)).toEqual({ date: "2026-12-02", changed: false });
    expect((await loadPoolPlayers(client(quiet), input)).adpAsOf).toBeNull();
  });

  it("answers null when there is no ADP, never the newest snapshot's date", async () => {
    mocks.adp.mockResolvedValue({ adpKey: null, snapshotDate: "2026-12-30", adpBySleeperId: {} });
    expect(await readPoolAdpDate(client(tables), SLUG)).toBeNull();
  });

  it("throws on a failed read and asks again next time", async () => {
    mocks.adp.mockRejectedValueOnce(new Error("down"));
    await expect(readPoolAdpDate(client(tables), SLUG)).rejects.toThrow("down");
    expect(await readPoolAdpDate(client(tables), SLUG)).toEqual(DATE);
  });
});
