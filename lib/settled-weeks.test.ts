/** Which weeks have every stat line in, and which reads that rests on. */

import { beforeEach, describe, expect, it } from "vitest";
import type { ActualRow, ProjectedWeek } from "./finished-projection-weeks";
import {
  loadSettledWeeks,
  missedWeekActuals,
  projectedWeeksWithoutStats,
  settledWeeks,
  teamWeekIsSettled,
} from "./settled-weeks";

const game = (week: number, home_team: string, away_team: string) => ({ week, home_team, away_team });
const games = [game(1, "CIN", "IND"), game(1, "BAL", "CLE"), game(2, "CIN", "BAL")];
const defenses = [
  { week: 1, team: "CIN" },
  { week: 1, team: "IND" },
  { week: 1, team: "BAL" },
  { week: 1, team: "CLE" },
];

describe("settledWeeks", () => {
  it("settles a week before the live one once every scheduled defense has a row", () => {
    const settled = settledWeeks({ games, defenses, liveWeek: 2 });
    expect([...settled.keys()]).toEqual([1]);
    expect(teamWeekIsSettled(settled, 1, "CIN")).toBe(true);
    expect(teamWeekIsSettled(settled, 1, "KC")).toBe(false);
    expect(teamWeekIsSettled(settled, 1, null)).toBe(false);
  });

  it("does not settle a week with one defense still missing", () => {
    expect(settledWeeks({ games, defenses: defenses.slice(1), liveWeek: 2 }).size).toBe(0);
  });

  it("does not settle the live week, even with every defense in", () => {
    expect(settledWeeks({ games, defenses, liveWeek: 1 }).size).toBe(0);
  });

  it("does not settle a week with no stored schedule while the season runs", () => {
    expect(settledWeeks({ games: [], defenses, liveWeek: 2 }).size).toBe(0);
  });

  it("takes the defenses with a row as the teams that played once the season is over", () => {
    const settled = settledWeeks({ games: [], defenses, liveWeek: null });
    expect(teamWeekIsSettled(settled, 1, "IND")).toBe(true);
    expect(teamWeekIsSettled(settled, 2, "IND")).toBe(false);
  });

  it("settles nothing when the answer is unknown", () => {
    expect(teamWeekIsSettled(null, 1, "CIN")).toBe(false);
  });
});

describe("missed weeks", () => {
  const projected = (playerId: string, week: number, ppr: number | null, source = "sleeper"): ProjectedWeek => ({
    id: `${source}${playerId}${week}`,
    playerId,
    season: 2026,
    week,
    source,
    ppr,
    halfPpr: ppr,
    std: ppr,
    idp123: null,
    out: false,
    team: "CIN",
  });
  const actual = (playerId: string, week: number): ActualRow => ({
    playerId, season: 2026, week, gp: 1, ppr: 9, halfPpr: 9, std: 9, idp123: null,
  });
  const settled = settledWeeks({ games: [], defenses: [{ week: 2, team: "CIN" }], liveWeek: null });

  it("adds one row with no game played, however many sources projected the week", () => {
    const gaps = projectedWeeksWithoutStats(
      [projected("a", 1, 9), projected("a", 2, 9), projected("a", 2, 9, "ffbeacon"), projected("a", 3, 9)],
      [actual("a", 1)],
    );
    expect(gaps.map((g) => g.week)).toEqual([2, 2, 3]);
    expect(missedWeekActuals(gaps, settled)).toEqual([
      { playerId: "a", season: 2026, week: 2, gp: 0, ppr: null, halfPpr: null, std: null, idp123: null },
    ]);
  });

  it("leaves out a player with no stat row all season, and a week with no points projected", () => {
    const rows = [projected("ghost", 2, 0.2), projected("a", 2, 0), projected("a", 2, null)];
    expect(projectedWeeksWithoutStats(rows, [actual("a", 1)])).toEqual([]);
  });
});

describe("loadSettledWeeks", () => {
  const teams = ["CIN", "IND", "BAL", "CLE"];
  const failing = new Set<string>();
  const asked: string[] = [];
  /** Answers at most 1,000 rows a request, as the API does. */
  const client = (tables: Record<string, unknown[]>) =>
    ({
      from: (table: string) => {
        asked.push(table);
        let window: [number, number] = [0, 999];
        const q: Record<string, unknown> = {};
        for (const k of ["select", "eq", "in", "gt", "order"]) q[k] = () => q;
        q.range = (from: number, to: number) => ((window = [from, Math.min(to, from + 999)]), q);
        q.then = (resolve: (v: unknown) => unknown) =>
          resolve(
            failing.has(table)
              ? { data: null, error: { message: "down" } }
              : { data: tables[table].slice(window[0], window[1] + 1), error: null },
          );
        return q;
      },
    }) as never;
  const tables = {
    players: teams.map((team) => ({ id: `def-${team}`, team })),
    player_stats: teams.map((team) => ({ player_id: `def-${team}`, week: 1 })),
    nfl_game_odds: games,
  };

  beforeEach(() => {
    failing.clear();
    asked.length = 0;
  });

  it("joins the defenses to the schedule", async () => {
    expect([...(await loadSettledWeeks(client(tables), 2026, 2)).keys()]).toEqual([1]);
    const partial = { ...tables, player_stats: tables.player_stats.slice(1) };
    expect((await loadSettledWeeks(client(partial), 2026, 2)).size).toBe(0);
  });

  it("does not ask for the schedule of a season that is over", async () => {
    expect((await loadSettledWeeks(client(tables), 2025, null)).size).toBe(1);
    expect(asked).not.toContain("nfl_game_odds");
  });

  it("reads past 1,000 rows", async () => {
    const filler = Array.from({ length: 1000 }, () => ({ player_id: null, week: 1 }));
    const long = { ...tables, player_stats: [...filler, ...tables.player_stats] };
    expect((await loadSettledWeeks(client(long), 2026, 2)).size).toBe(1);
  });

  it.each(["players", "player_stats", "nfl_game_odds"])("throws when %s cannot be read", async (table) => {
    failing.add(table);
    await expect(loadSettledWeeks(client(tables), 2026, 2)).rejects.toThrow("down");
  });
});
