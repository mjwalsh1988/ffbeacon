/** A past week's team and opponent, from the game log's own rule. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { playerNflGame } from "@/lib/nfl-opponent";
import { weekSlate } from "@/lib/test-week-slate";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/power-pulse/load", () => ({ loadProjections: load }));

import { loadPastWeeks } from "./past-teams";

const row = (week: number, team: string, opponent: string | null = null) => ({
  playerId: "a",
  week,
  team,
  opponent,
});

let statRows: unknown[] = [];
let statError: { message: string } | null = null;
const admin = {
  from: () => {
    const chain: Record<string, unknown> = {
      // PostgREST: the range asked for, never more than 1,000 rows.
      range: async (from: number, to: number) => ({
        data: statError ? null : statRows.slice(from, Math.min(to + 1, from + 1000)),
        error: statError,
      }),
    };
    for (const method of ["select", "eq", "in", "order"]) chain[method] = () => chain;
    return chain;
  },
} as never;
const stat = (week: number, team: string, opponent: string) => ({
  player_id: "a",
  week,
  team,
  opponent,
});

/** The season schedule, with each listed week missing the teams on bye. */
const season = (byes: Record<number, string[]>) =>
  new Map(
    Array.from({ length: 18 }, (_, i) => i + 1).flatMap((week) =>
      [...weekSlate(byes[week] ?? [])].map(
        ([team, g]) => [`${week}|${team}`, g.isHome] as [string, boolean],
      ),
    ),
  );

async function run(params: {
  team: string | null;
  week: number;
  byes?: Record<number, string[]>;
  byTeam?: ReturnType<typeof weekSlate>;
  seasonOver?: boolean;
}) {
  const byTeam = params.byTeam ?? weekSlate(params.byes?.[params.week] ?? []);
  const seasonGames = season(params.byes ?? {});
  const result = await loadPastWeeks(admin, {
    players: [{ playerId: "a", team: params.team }],
    season: 2026,
    week: params.week,
    seasonOver: params.seasonOver ?? false,
    source: "sleeper",
    byTeam,
    seasonGames,
  });
  const week = result.weeks.get("a")!;
  const game = playerNflGame({
    team: week.team,
    isPast: true,
    projectedOpponent: week.opponent,
    byTeam,
    seasonGames,
    week: params.week,
  });
  return { ...result, week, game };
}

beforeEach(() => {
  load.mockReset();
  statRows = [];
  statError = null;
});

describe("loadPastWeeks", () => {
  // Jimmy Horn Jr.: on CLE, whose bye was week 11. His row still says CAR.
  it("drops an old team's row on the new team's bye", async () => {
    load.mockResolvedValue([row(10, "CLE", "NYJ"), row(11, "CAR", "BAL"), row(12, "CLE", "LV")]);
    const { week, game } = await run({ team: "CLE", week: 11, byes: { 11: ["CLE"] } });
    expect(week).toEqual({ team: "CLE", opponent: null });
    expect(game.nflGame).toBe("bye");
  });

  it("keeps a stat row's own team and opponent", async () => {
    load.mockResolvedValue([row(5, "CLE", "NYJ")]);
    statRows = [stat(5, "NE", "BUF")];
    expect((await run({ team: "CLE", week: 5 })).week).toEqual({ team: "NE", opponent: "BUF" });
  });

  it("reads past 1,000 stat rows", async () => {
    load.mockResolvedValue([row(5, "CLE", "NYJ")]);
    statRows = [
      ...Array.from({ length: 1000 }, () => ({ ...stat(1, "CLE", "BAL"), player_id: "other" })),
      stat(5, "NE", "BUF"),
    ];
    expect((await run({ team: "CLE", week: 5 })).week).toEqual({ team: "NE", opponent: "BUF" });
  });

  it("does not move a traded player's past week to his new team", async () => {
    load.mockResolvedValue([row(8, "PHI"), row(10, "PHI"), row(12, "DAL")]);
    const { week, game } = await run({ team: "DAL", week: 9 });
    expect(week.team).toBe("PHI");
    expect(game).toMatchObject({ nflOpponent: "HOU", nflGame: "game" });
  });

  // Jalen Hurts, 2025 week 9: no stored games for that season.
  it("says bye in a past season from the season schedule", async () => {
    load.mockResolvedValue([row(8, "PHI", "NYG"), row(10, "PHI", "GB")]);
    const { game } = await run({
      team: "PHI",
      week: 9,
      byes: { 9: ["PHI"] },
      byTeam: new Map(),
      seasonOver: true,
    });
    expect(game.nflGame).toBe("bye");
  });

  it("names no team for a finished season with nothing on record", async () => {
    load.mockResolvedValue([]);
    expect((await run({ team: "PHI", week: 9, seasonOver: true })).week.team).toBeNull();
  });

  it.each(["projection", "stat"])("keeps a failed %s read apart from nothing there", async (which) => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    if (which === "stat") statError = { message: "down" };
    load.mockImplementation(async () => {
      if (which === "projection") throw new Error("down");
      return [];
    });
    const { failed, week } = await run({ team: "PHI", week: 9 });
    expect(failed).toBe(true);
    expect(week).toEqual({ team: null, opponent: null });
  });
});
