import { describe, expect, it, vi } from "vitest";

// A failed read throws for the season pages: it must never look like week 1,
// which they answer 404 for later weeks.

const state = vi.hoisted(() => ({ fail: "" }));

vi.mock("@/lib/sleeper", () => ({ getNflState: async () => null }));

import { resolveSeasonClock, resolveSeasonClockStrict } from "./clock";

function fakeSupabase() {
  return {
    from(table: string) {
      const run = () =>
        state.fail === table
          ? { data: null, error: { message: "database error" } }
          : { data: table === "player_weekly_projections" ? { season: 2026 } : null, error: null };
      const query: Record<string, unknown> = {
        maybeSingle: async () => run(),
        then: (resolve: (v: unknown) => unknown) => resolve(run()),
      };
      for (const name of ["select", "eq", "gt", "not", "order", "limit"]) query[name] = () => query;
      return query;
    },
  } as never;
}

describe("resolveSeasonClockStrict", () => {
  it.each(["player_weekly_projections", "nfl_game_odds"])("throws when %s fails", async (table) => {
    state.fail = table;
    await expect(resolveSeasonClockStrict(fakeSupabase())).rejects.toThrow("database error");
    await expect(resolveSeasonClock(fakeSupabase())).resolves.toMatchObject({ currentWeek: 1 });
  });

  it("throws when neither kickoffs nor the NFL week can be read", async () => {
    state.fail = "";
    await expect(resolveSeasonClockStrict(fakeSupabase())).rejects.toThrow("NFL week");
  });
});
