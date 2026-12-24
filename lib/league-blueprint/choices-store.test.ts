import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OwnTeam } from "@/lib/membership/own-team";

const h = vi.hoisted(() => ({
  userId: "u1" as string | null,
  reader: { kind: "free" } as unknown,
  team: null as unknown,
  /** The account's team in last season's league, "old". */
  oldTeam: null as unknown,
  /** Every game_plan_choices row, with the Sleeper id of its league beside it. */
  rows: [] as Record<string, unknown>[],
  rosters: [] as Record<string, unknown>[],
  declines: [] as Record<string, unknown>[],
  readError: null as null | { message: string },
  passes: ["deal"],
  passesDown: false,
  suspended: null as string | null,
  accountReads: 0,
  /** The session could not be read. */
  accessFails: false,
  handleReadFails: false,
  /** Which client each write to game_plan_choices came through. */
  writers: [] as string[],
  handle: null as unknown,
  positions: [] as unknown[],
  /** Runs once, just before the next write lands: another tab saving first. */
  beforeWrite: null as null | (() => void),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/membership/access", () => ({ getMembershipAccess: async () => {
  h.accountReads += 1;
  return { userId: h.userId, ...(h.accessFails ? { checkFailed: true } : {}) };
} }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => h.suspended }));
vi.mock("@/lib/membership/game-plan-reader", () => ({ loadGamePlanReader: async () => h.reader }));
vi.mock("@/lib/membership/own-team", async (original) => ({
  ...(await original<typeof import("@/lib/membership/own-team")>()),
  loadOwnTeam: async (leagueRowId: string) => (leagueRowId === "old" ? h.oldTeam : h.team),
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSleeperHandleForUser: async (_admin: unknown, _userId: unknown, options?: { onReadFailed: () => void }) => {
    if (h.handleReadFails) options?.onReadFailed();
    return h.handleReadFails ? null : h.handle;
  },
}));
vi.mock("@/lib/power-pulse/load", () => ({
  loadRosters: async () => [
    { sleeperRosterId: 1, teamName: "One", ownerHandle: null, playerSleeperIds: h.rosters.length ? ["11", "12"] : [] },
    { sleeperRosterId: 2, teamName: "Two", ownerHandle: null, playerSleeperIds: ["21"] },
  ],
  loadPlayers: async (_c: unknown, _ids: unknown, opts?: { positions?: unknown }) => {
    h.positions.push(opts?.positions);
    return new Map(
      [
        ["11", "a", "WR"],
        ["12", "kick", "K"],
        ["21", "b", "DEF"],
      ].map(([sid, playerId, position]) => [sid, { playerId, name: playerId, position, team: null }]),
    );
  },
}));
vi.mock("@/lib/trade-finder-declines", () => ({
  readDeclinedKeys: async () => {
    if (h.passesDown) throw new Error("passes down");
    return h.passes;
  },
}));
/** Enough of PostgREST to filter, insert once and update over a version. */
const client = vi.hoisted(() => (name: string) => ({
  from: (table: string) => {
    const all = () =>
      table === "game_plan_choices" ? h.rows : table === "rosters" ? h.rosters : table === "trade_suggestion_declines" ? h.declines : [];
    const filters: [string, unknown][] = [];
    const hits = () => all().filter((r) => filters.every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v)));
    let run = () => ({ data: hits() as unknown, error: h.readError, count: hits().length });
    const write = (apply: () => unknown[]) => {
      run = () => {
        h.writers.push(name);
        h.beforeWrite?.();
        h.beforeWrite = null;
        return { data: apply(), error: null, count: 0 };
      };
    };
    const q = {
      select: () => q,
      gt: () => q,
      eq: (k: string, v: unknown) => {
        filters.push([k, v]);
        return q;
      },
      in: (k: string, v: unknown[]) => {
        filters.push([k, v]);
        return q;
      },
      upsert: (row: Record<string, unknown>, opts: { ignoreDuplicates?: boolean }) => {
        write(() => {
          const same = h.rows.find((r) => ["user_id", "league_id", "roster_id"].every((k) => r[k] === row[k]));
          if (same && opts.ignoreDuplicates) return [];
          h.rows.push(row);
          return [row];
        });
        return q;
      },
      update: (row: object) => {
        write(() => hits().map((r) => Object.assign(r, row)));
        return q;
      },
      maybeSingle: async () => {
        const { error } = run();
        return { data: error ? null : (hits()[0] ?? null), error };
      },
      then: (resolve: (v: unknown) => unknown) => resolve(run()),
    };
    return q;
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => client("session") }));

import { EMPTY_CHOICES } from "./choices";
import {
  carryChoices,
  choicesAccess,
  loadChoiceOptions,
  loadMemberChoices,
  readChoices,
  readCustomerChoices,
  savedDealLimits,
  writeChoices,
  type ChoiceLeague,
  type ChoiceOptions,
} from "./choices-store";

const league: ChoiceLeague = {
  id: "L",
  sleeper_league_id: "123",
  season: new Date().getUTCFullYear() + 1,
  status: "in_season",
  roster_positions: ["QB", "RB"],
  metadata: { settings: { type: 2 } },
};
const mine: OwnTeam = { status: "known", rosterIds: [1] };
const admin = client("service") as never;
const row = {
  user_id: "u1",
  league_id: "L",
  "leagues.sleeper_league_id": "123",
  roster_id: 1,
  updated_at: "v1",
  never_trade_player_ids: ["a"],
  never_trade_pick_keys: [],
  never_target_player_ids: [],
  never_trade_with_roster_ids: [],
  direction: null,
  want_positions: ["TE"],
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(h, {
    userId: "u1",
    reader: { kind: "free" },
    team: mine,
    oldTeam: mine,
    rows: [{ ...row }],
    rosters: [{ league_id: "L", sleeper_roster_id: 1, owner_user_id: "s1", co_owners: null }],
    declines: [],
    readError: null,
    passesDown: false,
    suspended: null,
    accountReads: 0,
    writers: [],
    handle: { sleeperUserId: "s1" },
    positions: [],
    beforeWrite: null,
  });
});

describe("who may set choices", () => {
  it.each([
    ["a guest", { userId: null }, 1, "signed-out"],
    ["a reader who is not a member", { reader: { kind: "not-member" } }, 1, "not-member"],
    ["a member on another team", { reader: { kind: "member", userId: "u1", team: mine } }, 2, "not-own-team"],
    ["an admin on another team", { reader: { kind: "admin", userId: "u1", team: mine } }, 2, "not-own-team"],
    ["an account with no Sleeper team", { reader: { kind: "member", userId: "u1", team: { status: "unknown", reason: "no-account" } } }, 1, "unknown-team"],
    ["a free reader on another team", {}, 2, "not-own-team"],
  ])("refuses %s, and gives them no choices", async (_name, over, rosterId, reason) => {
    Object.assign(h, over);
    expect(await choicesAccess("L", rosterId as number)).toEqual({ ok: false, reason });
    expect(await loadMemberChoices({} as never, league, rosterId as number)).toEqual({ kind: "none" });
  });

  it.each([
    ["a member", { reader: { kind: "member", userId: "u1", team: mine } }],
    ["an admin", { reader: { kind: "admin", userId: "u1", team: mine } }],
    ["anyone signed in while the plan is free", {}],
  ])("allows %s on their own team", async (_name, over) => {
    Object.assign(h, over);
    expect(await choicesAccess("L", 1)).toEqual({ ok: true, userId: "u1", rosterIds: [1] });
    expect(await loadMemberChoices({} as never, league, 1)).toEqual({
      kind: "ready",
      userId: "u1",
      choices: { ...EMPTY_CHOICES, neverTradePlayerIds: ["a"], wantPositions: ["TE"] },
      passedKeys: ["deal"],
      version: "v1",
    });
  });

  it("refuses a team that could not be read, and says so instead of giving no choices", async () => {
    for (const reader of [{ kind: "free" }, { kind: "member", userId: "u1", team: { status: "unknown", reason: "failed" } }]) {
      Object.assign(h, { reader, team: { status: "unknown", reason: "failed" } });
      expect(await choicesAccess("L", 1)).toEqual({ ok: false, reason: "team-unread" });
      expect(await loadMemberChoices(admin, league, 1)).toEqual({ kind: "failed" });
    }
    const finder = { leagueRowId: "L", sleeperLeagueId: "123", season: league.season, myRosterId: 1, sleeperLeague: {} };
    await expect(savedDealLimits(admin, finder as never)).rejects.toThrow("unreadable");
  });

  it.each([
    ["the membership", { reader: { kind: "not-member", checkFailed: true } }],
    ["the session", { userId: null, reader: { kind: "not-member" }, accessFails: true }],
  ])("does not call the reader a non-member when %s could not be read", async (_name, over) => {
    Object.assign(h, over);
    expect(await choicesAccess("L", 1)).toEqual({ ok: false, reason: "access-unread" });
    expect(await loadMemberChoices(admin, league, 1)).toEqual({ kind: "failed" });
    const finder = { leagueRowId: "L", sleeperLeagueId: "123", season: league.season, myRosterId: 1, sleeperLeague: {} };
    await expect(savedDealLimits(admin, finder as never)).rejects.toThrow("unreadable");
  });

  it("asks who the account is once, and not at all when the caller has just proven it", async () => {
    const reader = { kind: "member", userId: "u1", team: mine };
    h.reader = reader;
    const access = await choicesAccess("L", 1);
    expect(h.accountReads).toBe(0);
    h.reader = { kind: "not-member" };
    expect(await loadMemberChoices(admin, league, 1, access)).toMatchObject({ kind: "ready", userId: "u1" });
    expect(await loadMemberChoices(admin, league, 1, { ok: false, reason: "not-own-team" })).toEqual({ kind: "none" });
  });

  it("is a failure, and never no passes, when the passes cannot be read", async () => {
    h.passesDown = true;
    expect(await loadMemberChoices(admin, league, 1)).toEqual({ kind: "failed" });
  });

  it("tells a failed read apart from no choices", async () => {
    h.readError = { message: "down" };
    expect(await loadMemberChoices({} as never, league, 1)).toEqual({ kind: "failed" });
    h.readError = null;
    h.rows = [];
    expect(await loadMemberChoices({} as never, league, 1)).toMatchObject({ kind: "ready", choices: EMPTY_CHOICES });
  });
});

describe("saving over another tab", () => {
  const key = { userId: "u1", leagueRowId: "L", rosterId: 1 };
  const next = { ...EMPTY_CHOICES, wantPositions: ["QB" as const] };

  it("writes only over the version it was read from", async () => {
    expect(await writeChoices(admin, key, next, "v0")).toBe(false);
    expect((await readChoices(admin, key))?.choices.wantPositions).toEqual(["TE"]);
    expect(await writeChoices(admin, key, next, "v1")).toBe(true);
    expect((await readChoices(admin, key))?.choices.wantPositions).toEqual(["QB"]);
  });

  it("does not replace a first row another tab has just stored", async () => {
    expect(await writeChoices(admin, key, next, null)).toBe(false);
    h.rows = [];
    expect(await writeChoices(admin, key, next, null)).toBe(true);
  });
});

describe("what can be chosen", () => {
  it("includes kickers and defenses among the players, and not among the wanted positions", async () => {
    const options = await loadChoiceOptions(admin, { ...league, roster_positions: ["QB", "K", "DEF"] }, 1);
    // No list given is loadPlayers' own six positions.
    expect(h.positions).toEqual([undefined]);
    expect(options.players.map((p) => [p.id, p.rosterId])).toEqual([["a", 1], ["b", 2], ["kick", 1]]);
    expect(options.positions).toEqual(["QB"]);
  });
});

describe("one customer's choices, for an order the admin sets up", () => {
  const read = (rosterId = 1, userId = "u1") => readCustomerChoices(admin, league, rosterId, userId);

  it("are that customer's own, with their own passes counted", async () => {
    h.rows.push({ ...row, user_id: "u2", want_positions: ["QB"] });
    h.declines = ["u1", "u2", "u2"].map((user_id) => ({ user_id, sleeper_league_id: "123" }));
    expect(await read()).toEqual({
      choices: { ...EMPTY_CHOICES, neverTradePlayerIds: ["a"], wantPositions: ["TE"] },
      passes: 1,
    });
  });

  it("are nothing when they set none, or no longer run the team", async () => {
    expect(await read(1, "u3")).toBeNull();
    h.handle = { sleeperUserId: "s9" };
    expect(await read()).toBeNull();
  });

  it("throw when a read fails or the customer's Sleeper account is not known", async () => {
    h.handle = null;
    await expect(read()).rejects.toThrow();
    h.handle = { sleeperUserId: "s1" };
    h.handleReadFails = true;
    await expect(read()).rejects.toThrow("could not be read");
    h.handleReadFails = false;
    h.readError = { message: "down" };
    await expect(read()).rejects.toThrow();
  });
});

describe("the first visit in a new season", () => {
  const renewed: ChoiceLeague = { ...league, metadata: { settings: { type: 2 }, previous_league_id: "99" } };
  const old = { ...row, league_id: "old", "leagues.sleeper_league_id": "99", direction: "rebuild", want_positions: ["RB"] };
  const visit = (rosterId = 1) => loadMemberChoices(admin, renewed, rosterId);
  const stored = () => h.rows.filter((r) => r.league_id === "L");

  beforeEach(() => {
    h.rows = [{ ...old }];
  });

  it("carries last season's choices over once", async () => {
    const first = await visit();
    expect(first).toMatchObject({
      kind: "ready",
      choices: { neverTradePlayerIds: ["a"], direction: "rebuild", wantPositions: ["RB"] },
    });
    expect(stored()).toHaveLength(1);
    expect(first).toMatchObject({ version: stored()[0].updated_at });
    // A signed-in account has no write access to the table.
    expect(h.writers).toEqual(["service"]);
    h.rows[0].direction = "compete";
    expect(await visit()).toMatchObject({ choices: { direction: "rebuild" } });
    expect(stored()).toHaveLength(1);
  });

  it("shows a suspended account its choices and stores nothing", async () => {
    h.suspended = "suspended";
    expect(await visit()).toMatchObject({ kind: "ready", choices: { direction: "rebuild" }, version: null });
    expect(h.writers).toEqual([]);
  });

  describe("other teams follow their manager, never their number", () => {
    const year = Number(league.season) + 1;
    const pick = (original: number) => ({ season: year, round: 1, original_roster_id: original });
    const team = (league_id: string, id: number, owner: string | null, over: object = {}) => ({
      league_id,
      sleeper_roster_id: id,
      owner_user_id: owner,
      co_owners: null,
      ...over,
    });
    const held = { draft_pick_assets: [pick(1), pick(2)] };
    const keys = (...originals: number[]) => originals.map((o) => `pick:${year}:1:${o}`);

    it("when the whole league was renumbered", async () => {
      Object.assign(h, {
        // Bob ran 3 and runs 2 now. Whoever ran 2 has left. Roster 4 had no manager.
        rows: [{ ...old, roster_id: 7, never_trade_with_roster_ids: [3, 2, 4], never_trade_pick_keys: keys(7, 3, 2, 4) }],
        oldTeam: { status: "known", rosterIds: [7] },
        rosters: [
          team("old", 7, "s1"), team("old", 3, "bob"), team("old", 2, "gone"), team("old", 4, null),
          team("L", 1, "s1", held), team("L", 2, "bob"),
        ],
      });
      expect(await visit()).toMatchObject({
        choices: { neverTradeWithRosterIds: [2], neverTradePickKeys: keys(1, 2) },
      });
    });

    it("when only the other teams were renumbered", async () => {
      Object.assign(h, {
        rows: [{ ...old, never_trade_with_roster_ids: [2], never_trade_pick_keys: keys(1, 2) }],
        rosters: [team("old", 1, "s1"), team("old", 2, "bob"), team("L", 1, "s1", held), team("L", 2, "carol"), team("L", 5, "bob")],
      });
      expect(await visit()).toMatchObject({
        choices: { neverTradeWithRosterIds: [], neverTradePickKeys: keys(1), direction: "rebuild" },
      });
    });
  });

  it("leaves a row another tab stored first alone", async () => {
    h.beforeWrite = () => h.rows.push({ ...row, want_positions: ["QB"] });
    expect(await visit()).toMatchObject({ kind: "ready", choices: { wantPositions: ["QB"], direction: null }, version: "v1" });
    expect(stored()).toHaveLength(1);
  });

  it("does not bring them back after a reset", async () => {
    h.rows.push({ ...row, never_trade_player_ids: [], want_positions: [] });
    expect(await visit()).toMatchObject({ kind: "ready", choices: EMPTY_CHOICES });
  });

  it("waits while the new roster is empty", async () => {
    const rosters = h.rosters;
    h.rosters = [];
    expect(await visit()).toMatchObject({ kind: "ready", choices: EMPTY_CHOICES, version: null });
    expect(stored()).toEqual([]);
    h.rosters = rosters;
    expect(await visit()).toMatchObject({ choices: { direction: "rebuild" } });
  });

  it("reports a failed read, and stores nothing", async () => {
    h.readError = { message: "down" };
    expect(await visit()).toEqual({ kind: "failed" });
    expect(stored()).toEqual([]);
  });

  it("follows a renumbered team when the account ran one team then and runs one now", async () => {
    Object.assign(h, { rows: [{ ...old, roster_id: 7 }], oldTeam: { status: "known", rosterIds: [7] } });
    expect(await visit()).toMatchObject({ choices: { direction: "rebuild" } });
  });

  it.each([
    ["runs two teams now", { team: { status: "known", rosterIds: [1, 5] } }],
    ["ran two teams then", { oldTeam: { status: "known", rosterIds: [5, 1] } }],
  ])("gives one team's choices to no other when the account %s", async (_name, over) => {
    Object.assign(h, { rows: [{ ...old, roster_id: 5 }], oldTeam: { status: "known", rosterIds: [5] } }, over);
    expect(await visit()).toMatchObject({ kind: "ready", choices: EMPTY_CHOICES });
    expect(stored()).toEqual([]);
  });
});

describe("carrying choices into a new season", () => {
  const options: ChoiceOptions = {
    isDynasty: true,
    players: [
      { id: "kept", label: "", rosterId: 1, teamName: "" },
      { id: "gone", label: "", rosterId: 2, teamName: "" },
    ],
    picks: [{ key: "pick:2028:1:1", label: "" }],
    teams: [{ rosterId: 2, label: "" }],
    positions: ["QB", "RB"],
  };
  const old = {
    neverTradePlayerIds: ["kept", "gone", "retired"],
    neverTradePickKeys: ["pick:2027:1:4", "pick:2028:1:4"],
    neverTargetPlayerIds: ["kept", "gone"],
    neverTradeWithRosterIds: [3, 9],
    direction: "rebuild" as const,
    wantPositions: ["RB" as const, "TE" as const],
  };

  const rosterNow = new Map([[4, 1], [3, 2]]);

  it("drops what is no longer true", () => {
    expect(carryChoices(old, options, 1, rosterNow)).toEqual({
      neverTradePlayerIds: ["kept"],
      neverTradePickKeys: ["pick:2028:1:1"],
      neverTargetPlayerIds: ["gone"],
      neverTradeWithRosterIds: [2],
      direction: "rebuild",
      wantPositions: ["RB"],
    });
    expect(carryChoices(old, { ...options, isDynasty: false }, 1, rosterNow).direction).toBeNull();
  });
});
