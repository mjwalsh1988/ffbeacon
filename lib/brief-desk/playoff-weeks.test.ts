/**
 * The Brief desk counts playoff weeks 19 to 22 while player_stats and the odds
 * tables store the playoff round, 1 to 4. These run the real reads against a
 * small in-memory table that honors eq, in, lte and range, so a read asking for
 * the wrong week number finds nothing, as it did in production.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/projections/read", () => ({
  loadAdjustedProjections: vi.fn(),
}));

import { loadAdjustedProjections } from "@/lib/projections/read";
import { loadWeekLines } from "./bundle";
import { loadGameDatasets, loadGameLines } from "./game-data";
import { loadWeekResults } from "./week-results";

type Row = Record<string, unknown>;

function fakeAdmin(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      let rows = tables[table] ?? [];
      const query = {
        select: () => query,
        order: () => query,
        gte: () => query,
        eq(column: string, value: unknown) {
          rows = rows.filter((r) => !(column in r) || r[column] === value);
          return query;
        },
        in(column: string, values: unknown[]) {
          rows = rows.filter((r) => !(column in r) || values.includes(r[column]));
          return query;
        },
        lte(column: string, value: number | string) {
          rows = rows.filter((r) => !(column in r) || (r[column] as number | string) <= value);
          return query;
        },
        range(from: number, to: number) {
          rows = rows.slice(from, to + 1);
          return query;
        },
        then(resolve: (value: { data: Row[]; error: null }) => unknown) {
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return query;
    },
  } as never;
}

const stat = (player_id: string, week: number, extra: Row = {}): Row => ({
  player_id,
  week,
  season: 2026,
  season_type: "post",
  opponent: null,
  pts_ppr: 20,
  gp: 1,
  ...extra,
});

const defense = (player_id: string, opponent: string, allowed: number): Row =>
  stat(player_id, 1, { opponent, metadata: { stats: { pts_allow: allowed }, date: "2027-01-16" } });

const tables = (): Record<string, Row[]> => ({
  players: [
    { id: "def-kc", team: "KC", position: "DEF" },
    { id: "def-buf", team: "BUF", position: "DEF" },
    { id: "wr", position: "WR", slug: "a-wr", full_name: "A Receiver", team: "KC", external_ids: {} },
  ],
  player_stats: [
    defense("def-kc", "BUF", 17),
    defense("def-buf", "KC", 24),
    stat("wr", 1, { team: "KC" }),
    // The next round: never part of the week 19 edition.
    stat("wr", 2, { team: "KC", pts_ppr: 99 }),
  ],
  nfl_game_lines: [],
  nfl_game_odds: [
    { season: 2026, season_type: "post", week: 1, source: "espn", home_team: "KC", away_team: "BUF", game_total: 47.5, home_spread: -2.5, metadata: { id: "401" } },
  ],
  nfl_teams: [],
});

describe("playoff week reads", () => {
  it("finds the box scores stored under the round number for week 19", async () => {
    const lines = await loadWeekLines(fakeAdmin(tables()), 2026, "post", 19);
    expect(lines.map((l) => l.player_id)).toEqual(["def-kc", "def-buf", "wr"]);
  });

  it.each([
    [21, 3],
    [22, 4],
  ])("week %i reads exactly round %i", async (week, round) => {
    const admin = fakeAdmin({
      players: tables().players,
      player_stats: [1, 2, 3, 4].map((r) => stat("wr", r, { pts_ppr: r })),
      nfl_game_lines: [],
      nfl_game_odds: [1, 2, 3, 4].map((r) => ({ season: 2026, season_type: "post", week: r, source: "espn", home_team: `H${r}`, away_team: "BUF", metadata: {} })),
    });
    expect((await loadWeekLines(admin, 2026, "post", week)).map((l) => l.pts_ppr)).toEqual([round]);
    expect((await loadGameLines(admin, 2026, "post", week)).map((l) => l.home_team)).toEqual([`H${round}`]);
  });

  it("finds them too if the stats were stored as week 19", async () => {
    const admin = fakeAdmin({ player_stats: [stat("wr", 19)] });
    expect(await loadWeekLines(admin, 2026, "post", 19)).toHaveLength(1);
  });

  it("derives the finals for week 19", async () => {
    const results = await loadWeekResults(fakeAdmin(tables()), 2026, "post", 19);
    expect(results.get("KC")).toMatchObject({ points_for: 24, points_against: 17, outcome: "W" });
  });

  it("reads the playoff line stored under the round number", async () => {
    const lines = await loadGameLines(fakeAdmin(tables()), 2026, "post", 19);
    expect(lines).toMatchObject([{ home_team: "KC", away_team: "BUF", close_game_total: 47.5 }]);
  });

  it("names week 22 for the Super Bowl over the round 4 rows", async () => {
    vi.mocked(loadAdjustedProjections).mockResolvedValue({ source: "sleeper", byPlayer: new Map(), storedTeams: new Map() } as never);
    const admin = fakeAdmin({
      ...tables(),
      player_stats: [
        stat("def-kc", 4, { opponent: "BUF", metadata: { stats: { pts_allow: 17 }, date: "2027-02-14" } }),
        stat("def-buf", 4, { opponent: "KC", metadata: { stats: { pts_allow: 24 }, date: "2027-02-14" } }),
        stat("wr", 4, { team: "KC" }),
      ],
      nfl_game_odds: [
        { season: 2026, season_type: "post", week: 4, source: "espn", home_team: "KC", away_team: "BUF", metadata: { id: "404" } },
      ],
    });
    const out = await loadGameDatasets(admin, {
      season: 2026,
      seasonType: "post",
      week: 22,
      periodStart: "2027-02-02T14:00:00.000Z",
      periodEnd: "2027-02-16T14:00:00.000Z",
      lines: await loadWeekLines(admin, 2026, "post", 22),
      results: await loadWeekResults(admin, 2026, "post", 22),
      formatSlugs: [],
      computedAt: "2027-02-16T14:00:00.000Z",
    });
    expect(out.datasets.week_games.title).toBe("Super Bowl, game by game");
    expect(out.datasets.week_games.rows).toMatchObject([{ week: 22, away_score: 17, home_score: 24 }]);
    expect(out.datasets.game_player_lines.source_note).toContain("No projection is published for the Super Bowl.");
  });

  it("builds week 19 game cards, with no projection report when nobody is projected", async () => {
    vi.mocked(loadAdjustedProjections).mockResolvedValue({ source: "sleeper", byPlayer: new Map(), storedTeams: new Map() } as never);
    const admin = fakeAdmin(tables());
    const lines = await loadWeekLines(admin, 2026, "post", 19);
    const out = await loadGameDatasets(admin, {
      season: 2026,
      seasonType: "post",
      week: 19,
      periodStart: "2027-01-12T11:00:00.000Z",
      periodEnd: "2027-01-19T11:00:00.000Z",
      lines,
      results: await loadWeekResults(admin, 2026, "post", 19),
      formatSlugs: [],
      computedAt: "2027-01-19T11:00:00.000Z",
    });
    expect(out.datasets.week_games.title).toBe("Week 19, game by game");
    expect(out.datasets.week_games.rows).toMatchObject([{ week: 19, away_score: 17, home_score: 24 }]);
    expect(out.datasets.game_player_lines.rows).toMatchObject([{ player_id: "wr", pts_ppr: 20, projected: null }]);
    expect(out.datasets.game_player_lines.source_note).toContain("No projection is published for week 19.");
    expect(out.datasets.projection_report).toBeUndefined();
  });
});
