import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/projections/read", () => ({
  loadAdjustedProjections: async () => ({ source: "sleeper", byPlayer: new Map() }),
}));

import { loadGameDatasets, loadGameLines } from "./game-data";

const ODDS = [{ home_team: "KC", away_team: "BUF", kickoff_at: "2026-09-20T17:00:00.000Z", metadata: {} }];

function fakeAdmin(failing: string, odds: unknown[] = ODDS) {
  return {
    from(table: string) {
      const rows: Record<string, unknown[]> = { nfl_game_odds: odds };
      const query: Record<string, unknown> = {
        then: (resolve: (v: unknown) => unknown) =>
          resolve(table === failing ? { data: null, error: { message: "database error" } } : { data: rows[table] ?? [], error: null }),
      };
      for (const name of ["select", "eq", "in", "gte", "lte", "order", "range"]) query[name] = () => query;
      return query;
    },
  } as never;
}

const input = {
  season: 2026,
  seasonType: "regular" as const,
  week: 2,
  periodStart: "2026-09-15T13:00:00.000Z",
  periodEnd: "2026-09-22T13:00:00.000Z",
  lines: [],
  results: new Map([
    ["KC", { opponent: "BUF", points_for: 20, points_against: 17, outcome: "W" as const, game_date: null }],
    ["BUF", { opponent: "KC", points_for: 17, points_against: 20, outcome: "L" as const, game_date: null }],
  ]),
  formatSlugs: [],
  computedAt: "2026-09-22T13:00:00.000Z",
};

describe("game reads", () => {
  it.each(["nfl_game_lines", "nfl_game_odds"])("throws when %s fails", async (table) => {
    await expect(loadGameLines(fakeAdmin(table), 2026, "regular", 2)).rejects.toThrow("database error");
  });

  it("throws when the team read fails", async () => {
    await expect(loadGameDatasets(fakeAdmin("nfl_teams"), input)).rejects.toThrow("database error");
  });

  it("keeps the cards when only the bench read fails", async () => {
    const out = await loadGameDatasets(fakeAdmin("league_manager_ledger_cache"), input);
    expect(out.benchFailed).toContain("database error");
    expect(out.datasets.week_games.rows).toHaveLength(1);
    expect(out.datasets.week_awards).toBeDefined();
  });
});

describe("games without a box score", () => {
  const odds = [
    ...ODDS,
    { home_team: "SEA", away_team: "ARI", kickoff_at: "2026-09-20T20:00:00.000Z", metadata: {} },
    // Not played before the period closed.
    { home_team: "NYG", away_team: "DAL", kickoff_at: "2026-09-25T00:00:00.000Z", metadata: {} },
  ];

  it("names only played games, and no bye team", async () => {
    expect((await loadGameDatasets(fakeAdmin("", odds), input)).unscoredGames).toEqual(["ARI at SEA"]);
  });

  it("says when the week's games are all after the close", async () => {
    const later = [{ home_team: "KC", away_team: "BUF", kickoff_at: "2026-09-27T00:00:00.000Z", metadata: {} }];
    const out = await loadGameDatasets(fakeAdmin("", later), { ...input, results: new Map() });
    expect(out).toMatchObject({ noGamesYet: true, unscoredGames: [] });
  });

  it("names them when no box score arrived at all", async () => {
    const out = await loadGameDatasets(fakeAdmin("", odds), { ...input, results: new Map() });
    expect(out.unscoredGames).toEqual(["BUF at KC", "ARI at SEA"]);
  });
});
