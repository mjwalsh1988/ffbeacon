import { afterEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { gameInProgress, loadWeekKickoffs } from "./live-window";
import { loadLiveWeek } from "./load";

const HOUR = 3_600_000;
const KICKOFF = Date.parse("2026-10-11T17:00:00Z");

type Answer = { data: unknown[] | null; error: { message: string } | null };

/** Answers each table with a fixed result, whatever the filters. */
function client(tables: Record<string, Answer>) {
  return {
    from: (table: string) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        then: (resolve: (v: Answer) => unknown) => Promise.resolve(tables[table]).then(resolve),
      };
      return builder;
    },
  } as unknown as Parameters<typeof loadWeekKickoffs>[0];
}

afterEach(() => {
  bustMemo("power-pulse:kickoffs:");
  vi.restoreAllMocks();
});

describe("gameInProgress", () => {
  it("runs from kickoff to four hours after it", () => {
    expect(gameInProgress([KICKOFF], KICKOFF - 1)).toBe(false);
    expect(gameInProgress([KICKOFF], KICKOFF)).toBe(true);
    expect(gameInProgress([KICKOFF], KICKOFF + 4 * HOUR)).toBe(false);
    expect(gameInProgress([], KICKOFF)).toBe(false);
  });
});

describe("loadWeekKickoffs", () => {
  it("reads the kickoffs and skips a game with none", async () => {
    const rows = [{ kickoff_at: "2026-10-11T17:00:00Z" }, { kickoff_at: null }];
    const db = client({ nfl_game_odds: { data: rows, error: null } });
    expect(await loadWeekKickoffs(db, 2026, 5)).toEqual([KICKOFF]);
  });

  it("answers null for a failed read, and does not remember it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const failed = client({ nfl_game_odds: { data: null, error: { message: "down" } } });
    expect(await loadWeekKickoffs(failed, 2026, 5)).toBeNull();
    const back = client({ nfl_game_odds: { data: [], error: null } });
    expect(await loadWeekKickoffs(back, 2026, 5)).toEqual([]);
  });
});

describe("loadLiveWeek", () => {
  it("tells a finished game from one still going and one to come", async () => {
    const game = (home: string, away: string, at: number) => ({
      home_team: home,
      away_team: away,
      kickoff_at: new Date(at).toISOString(),
    });
    const db = client({
      nfl_game_odds: {
        data: [
          game("BUF", "MIA", KICKOFF),
          game("KC", "DEN", KICKOFF + 3 * HOUR),
          game("DAL", "NYG", KICKOFF + 7 * HOUR),
        ],
        error: null,
      },
      league_matchups: { data: [], error: null },
    });
    const live = await loadLiveWeek(db, "lg", 2026, 5, KICKOFF + 4 * HOUR);
    expect([...live!.startedTeams].sort()).toEqual(["BUF", "DEN", "KC", "MIA"]);
    expect([...live!.finishedTeams].sort()).toEqual(["BUF", "MIA"]);
  });
});
