import { describe, it, expect } from "vitest";
import { isSleeperLeagueId, loadCurrentLeague, loadCurrentLeagueId } from "./current-league";

/**
 * A Supabase stand-in that answers the two reads this module makes: the
 * reader's own preferences row (row level security decides whose) and the
 * stored league by its Sleeper id. `calls` records the tables read, which is
 * how "no league read without a usable hint" is asserted.
 */
function stubClient(opts: {
  prefs?: { current_sleeper_league_id: unknown } | null;
  prefsError?: boolean;
  prefsThrows?: boolean;
  league?: { id: string; name: string; status: string | null; season: number | null } | null;
  leagueError?: boolean;
  leagueThrows?: boolean;
}) {
  const calls: { table: string; eq: unknown[] }[] = [];
  const client = {
    from(table: string) {
      const call = { table, eq: [] as unknown[] };
      calls.push(call);
      const builder = {
        select: () => builder,
        eq: (_column: string, value: unknown) => {
          call.eq.push(value);
          return builder;
        },
        maybeSingle: async () => {
          if (table === "user_preferences") {
            if (opts.prefsThrows) throw new Error("network");
            if (opts.prefsError) return { data: null, error: { message: "boom" } };
            return { data: opts.prefs ?? null, error: null };
          }
          if (opts.leagueThrows) throw new Error("network");
          if (opts.leagueError) return { data: null, error: { message: "boom" } };
          return { data: opts.league ?? null, error: null };
        },
      };
      return builder;
    },
  };
  return { client: client as never, calls };
}

const LEAGUE = { id: "row-1", name: "Price Check Army", status: "post_season", season: 2026 };

describe("isSleeperLeagueId", () => {
  it("accepts digit strings up to 32 long", () => {
    expect(isSleeperLeagueId("1312182987554557952")).toBe(true);
    expect(isSleeperLeagueId("1".repeat(32))).toBe(true);
  });

  it("refuses everything else", () => {
    for (const value of ["", "abc", "12a", " 12", "12 ", "1".repeat(33), "12\n", null, undefined, 12]) {
      expect(isSleeperLeagueId(value)).toBe(false);
    }
  });
});

describe("loadCurrentLeagueId", () => {
  it("returns the stored hint", async () => {
    const { client } = stubClient({ prefs: { current_sleeper_league_id: "123" } });
    expect(await loadCurrentLeagueId(client)).toBe("123");
  });

  it("is null for a reader with no row, which is what a signed-out reader gets", async () => {
    const { client } = stubClient({ prefs: null });
    expect(await loadCurrentLeagueId(client)).toBeNull();
  });

  it("is null when nothing is set", async () => {
    const { client } = stubClient({ prefs: { current_sleeper_league_id: null } });
    expect(await loadCurrentLeagueId(client)).toBeNull();
  });

  it("is null for a stored value that is not a digit string", async () => {
    const { client } = stubClient({ prefs: { current_sleeper_league_id: "12; drop" } });
    expect(await loadCurrentLeagueId(client)).toBeNull();
  });

  it("is null when the read errors or throws", async () => {
    expect(await loadCurrentLeagueId(stubClient({ prefsError: true }).client)).toBeNull();
    expect(await loadCurrentLeagueId(stubClient({ prefsThrows: true }).client)).toBeNull();
  });
});

describe("loadCurrentLeague", () => {
  it("returns the stored league the hint names", async () => {
    const { client, calls } = stubClient({
      prefs: { current_sleeper_league_id: "1312182987554557952" },
      league: LEAGUE,
    });
    expect(await loadCurrentLeague(client)).toEqual({
      sleeperLeagueId: "1312182987554557952",
      leagueRowId: "row-1",
      name: "Price Check Army",
      status: "post_season",
      season: 2026,
    });
    expect(calls.map((c) => c.table)).toEqual(["user_preferences", "leagues"]);
    expect(calls[1].eq).toEqual(["1312182987554557952"]);
  });

  it("never reads a league without a usable hint", async () => {
    for (const prefs of [null, { current_sleeper_league_id: null }, { current_sleeper_league_id: "abc" }]) {
      const { client, calls } = stubClient({ prefs, league: LEAGUE });
      expect(await loadCurrentLeague(client)).toBeNull();
      expect(calls.map((c) => c.table)).toEqual(["user_preferences"]);
    }
  });

  it("is null when the league is not stored", async () => {
    const { client } = stubClient({ prefs: { current_sleeper_league_id: "123" }, league: null });
    expect(await loadCurrentLeague(client)).toBeNull();
  });

  it("is null when the league read errors or throws", async () => {
    const prefs = { current_sleeper_league_id: "123" };
    expect(await loadCurrentLeague(stubClient({ prefs, leagueError: true }).client)).toBeNull();
    expect(await loadCurrentLeague(stubClient({ prefs, leagueThrows: true }).client)).toBeNull();
  });
});
