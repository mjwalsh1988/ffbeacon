/**
 * The daily settled-line pass has to reach the playoffs, and the games the
 * odds refresh has already moved past.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("./nfl-odds", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./nfl-odds")>();
  return { ...actual, getEspnGameLine: vi.fn() };
});

import { getEspnGameLine } from "./nfl-odds";
import { runSettledGameLines } from "./sync-nfl-game-lines";

describe("runSettledGameLines", () => {
  it("looks at this season's regular and playoff games and last season's playoffs", async () => {
    const asked: Array<[unknown, unknown]> = [];
    const client = {
      from(table: string) {
        const filters: Record<string, unknown> = {};
        const query = {
          select: () => query,
          not: () => query,
          lte: () => query,
          gte: () => query,
          order: () => query,
          eq(column: string, value: unknown) {
            filters[column] = value;
            return query;
          },
          limit: async () => {
            if (table === "nfl_game_odds") asked.push([filters.season, filters.season_type]);
            return { data: [], error: null };
          },
        };
        return query;
      },
    };
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await runSettledGameLines(client as never, { season: 2027 });

    expect(asked).toEqual([
      [2027, "regular"],
      [2027, "post"],
      [2026, "post"],
    ]);
    expect(result).toEqual({ candidates: 0, stored: 0, failed: 0, deferred: 0 });
  });

  it("stores a captured playoff line under season type post and the round", async () => {
    vi.mocked(getEspnGameLine).mockResolvedValue({ provider: "DraftKings", raw: {} } as never);
    const stored: unknown[] = [];
    const client = {
      from(table: string) {
        const filters: Record<string, unknown> = {};
        const query = {
          select: () => query,
          not: () => query,
          lte: () => query,
          gte: () => query,
          order: () => query,
          eq(column: string, value: unknown) {
            filters[column] = value;
            return query;
          },
          limit: async () => ({
            data:
              table === "nfl_game_odds" && filters.season === 2026 && filters.season_type === "post"
                ? [{ season: 2026, season_type: "post", week: 4, home_team: "KC", away_team: "BUF", kickoff_at: "2027-02-14T23:30:00Z", metadata: { id: "401873270" } }]
                : [],
            error: null,
          }),
          upsert: async (row: unknown) => {
            stored.push(row);
            return { error: null };
          },
        };
        return query;
      },
    };

    const result = await runSettledGameLines(client as never, { season: 2026 });

    expect(result.stored).toBe(1);
    expect(stored).toMatchObject([{ season_type: "post", week: 4, espn_event_id: "401873270" }]);
  });
});
