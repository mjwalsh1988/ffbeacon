import { beforeEach, describe, expect, it, vi } from "vitest";

/** Any call into lib/sleeper is recorded and throws: this loader makes none. */
const sleeperCalls = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/sleeper", async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>();
  return Object.fromEntries(
    Object.entries(real).map(([name, value]) => [
      name,
      typeof value === "function"
        ? () => {
            sleeperCalls.push(name);
            throw new Error(`Sleeper was called: ${name}`);
          }
        : value,
    ]),
  );
});

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]>, failing: "" }));

vi.mock("@/lib/supabase/server", () => {
  const client = {
    from(table: string) {
      let rows = [...((db.tables[table] ?? []) as Row[])];
      const answer = () =>
        db.failing === table
          ? { data: null, error: { message: "timed out" } }
          : { data: rows.slice(0, 1000), error: null };
      const query = {
        select: () => query,
        order: () => query,
        or: () => query,
        eq(column: string, value: unknown) {
          rows = rows.filter((r) => r[column] === value);
          return query;
        },
        in(column: string, values: unknown[]) {
          rows = rows.filter((r) => values.includes(r[column]));
          return query;
        },
        gt(column: string, value: string) {
          rows = rows.filter((r) => String(r[column]) > value);
          return query;
        },
        limit(n: number) {
          rows = rows.slice(0, n);
          return query;
        },
        async maybeSingle() {
          const { data, error } = answer();
          return { data: data?.[0] ?? null, error };
        },
        then: (resolve: (v: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
      };
      return query;
    },
  };
  return {
    createClient: async () => client,
    createAdminClient: () => client,
    createCachedReadClient: () => client,
  };
});
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const lookup = vi.hoisted(() => ({ players: {} as Record<string, unknown> }));
vi.mock("@/lib/sleeper-player-lookup", () => ({
  resolveSleeperPlayers: async () => lookup.players,
}));

const format = vi.hoisted(() => ({ context: {} as Record<string, unknown>, askedFor: "" }));
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async (_db: unknown, _league: unknown, source: string) => {
    format.askedFor = source;
    return format.context;
  },
}));
const idp = vi.hoisted(() => ({ enabled: false }));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async () => ({ idp: { enabled: idp.enabled } }),
}));

import type { BuilderTeam } from "@/components/trade-ideas/trade-builder";
import { loadCalculatorLeague } from "./load-calculator-league";

function player(id: string, position: string) {
  return {
    id,
    fullName: `Name ${id}`,
    firstName: null,
    lastName: null,
    position,
    team: "BUF",
    birthDate: null,
    yearsExperience: null,
  };
}

function pickRow(id: string, position: string, value: number, source = "ffbeacon") {
  return {
    id,
    season: 2027,
    round: 1,
    pick_position: position,
    value,
    source,
    format_config_id: "fc1",
    captured_at: "2026-12-20",
  };
}

beforeEach(() => {
  sleeperCalls.length = 0;
  db.failing = "";
  idp.enabled = false;
  format.context = {
    formatSlug: "dynasty-ppr-sflex",
    formatDisplay: "Dynasty PPR Superflex",
    formatConfigId: "fc1",
    sourceSlug: "ffbeacon",
    sourceDisplay: "FF Beacon",
    coverage: "exact",
    fallback: null,
    derived: { league_type: "dynasty" },
    pickSource: null,
  };
  lookup.players = {
    "11": player("p1", "QB"),
    "12": player("p2", "K"),
    "13": player("p3", "LB"),
    "21": player("p4", "WR"),
  };
  db.tables = {
    leagues: [
      {
        id: "L1",
        sleeper_league_id: "900",
        name: "Home League",
        season: 2026,
        status: "in_season",
        roster_positions: ["QB", "LB"],
        metadata: {},
      },
    ],
    rosters: [
      {
        id: "r1",
        league_id: "L1",
        sleeper_roster_id: 1,
        owner_user_id: "1001",
        co_owners: null,
        player_ids: ["11", "12", "13"],
        starter_ids: [],
        draft_pick_assets: [
          { season: 2027, round: 1, original_roster_id: 1, current_roster_id: 1 },
          { season: 2027, round: 1, original_roster_id: 2, current_roster_id: 1 },
          { season: 2027, round: 5, original_roster_id: 1, current_roster_id: 1 },
        ],
      },
      {
        id: "r2",
        league_id: "L1",
        sleeper_roster_id: 2,
        owner_user_id: "1002",
        co_owners: ["1003"],
        player_ids: ["21"],
        starter_ids: [],
        draft_pick_assets: [],
      },
    ],
    league_users: [
      { league_id: "L1", sleeper_user_id: "1001", display_name: "Ann", team_name: "Alphas" },
      { league_id: "L1", sleeper_user_id: "1002", display_name: "Bo", team_name: null },
    ],
    player_value_trends: [
      { format_config_id: "fc1", source: "ffbeacon", player_id: "p1", current_value: 5000 },
      { format_config_id: "fc1", source: "ffbeacon", player_id: "p4", current_value: 3000 },
      { format_config_id: "fc1", source: "ktc", player_id: "p2", current_value: 77 },
    ],
    draft_pick_values: [pickRow("a", "mid", 2000), pickRow("b", "late", 1500)],
    user_preferences: [],
  };
});

describe("loadCalculatorLeague", () => {
  it("lists the stored rosters on FF Beacon values with no Sleeper request", async () => {
    const league = await loadCalculatorLeague("900", { username: "ann", userId: "u1" });
    expect(sleeperCalls).toEqual([]);
    expect(format.askedFor).toBe("ffbeacon");
    expect(league).toMatchObject({
      sleeperLeagueId: "900",
      leagueName: "Home League",
      format: { slug: "dynasty-ppr-sflex", sourceDisplay: "FF Beacon", closestMatch: null },
      isDynasty: true,
      allowPicks: true,
      acceptsDefenders: false,
      myRosterId: 1,
    });
    // The builder takes these teams as they are.
    const teams: BuilderTeam[] = league!.teams;
    expect(teams.map((t) => t.teamName)).toEqual(["Alphas (@Ann)", "@Bo"]);
    expect(teams[0].players[0]).toMatchObject({ playerId: "p1", value: 5000, projPoints: null });
    expect(teams[0].players[0].noValue).toBeUndefined();
  });

  it("returns null for a league that is not stored", async () => {
    expect(await loadCalculatorLeague("901")).toBeNull();
    expect(sleeperCalls).toEqual([]);
  });

  it("throws on a failed read, so a failure is never an unknown league", async () => {
    db.failing = "leagues";
    await expect(loadCalculatorLeague("900")).rejects.toThrow("timed out");
    db.failing = "rosters";
    await expect(loadCalculatorLeague("900")).rejects.toThrow("timed out");
  });

  it("marks an unpriced player and an unpriced pick as having no value", async () => {
    const [team] = (await loadCalculatorLeague("900"))!.teams;
    expect(team.players.find((p) => p.playerId === "p2")).toMatchObject({ noValue: true });
    expect(team.picks.find((p) => p.round === 5)).toMatchObject({ noValue: true });
  });

  it("keeps two same-round picks apart by original owner", async () => {
    const [team] = (await loadCalculatorLeague("900"))!.teams;
    const firsts = team.picks.filter((p) => p.round === 1);
    expect(firsts.map((p) => [p.originalRosterId, p.isOwnPick, p.value])).toEqual([
      [1, true, 2000],
      [2, false, 2000],
    ]);
    expect(firsts.every((p) => p.positionEstimated)).toBe(true);
  });

  it("falls back to KTC pick prices when FF Beacon has none, as Signal Check does", async () => {
    db.tables.draft_pick_values = [pickRow("k", "mid", 1800, "ktc")];
    const [team] = (await loadCalculatorLeague("900"))!.teams;
    expect(team.picks[0].value).toBe(1800);
  });

  it("offers an unpriced defender only when the league accepts defenders", async () => {
    const ids = async () => (await loadCalculatorLeague("900"))!.teams[0].players.map((p) => p.playerId);
    expect(await ids()).toEqual(["p1", "p2"]);
    idp.enabled = true;
    expect(await ids()).toEqual(["p1", "p2", "p3"]);
    expect((await loadCalculatorLeague("900"))!.acceptsDefenders).toBe(true);
  });

  it("lists no picks in a redraft league", async () => {
    format.context.derived = { league_type: "redraft" };
    const league = await loadCalculatorLeague("900");
    expect(league).toMatchObject({ isDynasty: false, allowPicks: false });
    expect(league!.teams[0].picks).toEqual([]);
  });

  it("names the league's own scoring when the board is only the closest", async () => {
    format.context.fallback = { derivedSlug: "x", derivedDisplay: "Dynasty Half PPR" };
    expect((await loadCalculatorLeague("900"))!.format!.closestMatch).toEqual({
      leagueFormatDisplay: "Dynasty Half PPR",
    });
  });

  it.each([{ coverage: "none", formatConfigId: null }, { sourceSlug: "ktc" }])(
    "has no format when FF Beacon does not price the league: %o",
    async (change) => {
      Object.assign(format.context, change);
      expect(await loadCalculatorLeague("900")).toMatchObject({ format: null, teams: [] });
    },
  );
});

describe("myRosterId", () => {
  const save = (settings: Row) => {
    db.tables.user_preferences = [{ user_id: "u1", sleeper_league_settings: settings }];
  };
  const mine = async (reader?: Parameters<typeof loadCalculatorLeague>[1]) =>
    (await loadCalculatorLeague("900", reader))!.myRosterId;

  it("comes from a username, whatever its case", async () => {
    expect(await mine({ username: " BO " })).toBe(2);
  });

  it("comes from a Sleeper user id, including a co-owner's", async () => {
    expect(await mine({ username: "unmatched", sleeperUserId: "1003" })).toBe(2);
  });

  it("comes from the member's saved Sleeper id", async () => {
    save({ username: "ann_login", sleeper_user_id: "1001" });
    expect(await mine({ userId: "u1" })).toBe(1);
    expect(sleeperCalls).toEqual([]);
  });

  it("asks Sleeper nothing when the saved handle has no id", async () => {
    save({ username: "Bo" });
    expect(await mine({ userId: "u1" })).toBe(2);
    expect(sleeperCalls).toEqual([]);
  });

  it("lets a given username win over the saved handle", async () => {
    save({ username: "ann_login", sleeper_user_id: "1001" });
    expect(await mine({ username: "Bo", userId: "u1" })).toBe(2);
    expect(await mine({ username: "stranger", userId: "u1" })).toBeNull();
  });

  it("is null when nobody is known", async () => {
    expect(await mine()).toBeNull();
    expect(await mine({ userId: "u1" })).toBeNull();
  });
});
