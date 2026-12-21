import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * rememberCurrentLeague, branch by branch. The state below stands in for the
 * session, the stored rows and the rate limiter; `events` records the order of
 * the steps that matter (validate, session, claim, work, write).
 */
const state = vi.hoisted(() => ({
  switchOn: true,
  user: { id: "user-1" } as { id: string } | null,
  currentId: null as string | null,
  handle: { username: "beacon", sleeperUserId: "111" } as {
    username: string;
    sleeperUserId: string | null;
  } | null,
  league: { id: "row-1" } as { id: string } | null,
  leagueError: false,
  rosters: [{ owner_user_id: "111", co_owners: [] }] as {
    owner_user_id: string | null;
    co_owners: unknown;
  }[],
  rostersError: false,
  claim: true,
  writeError: false,
  authThrows: false,
  events: [] as string[],
  writes: [] as { patch: Record<string, unknown>; userId: unknown }[],
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => {
        state.events.push("session");
        if (state.authThrows) throw new Error("session broken");
        return { data: { user: state.user } };
      },
    },
    from(table: string) {
      const builder = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: async () => {
          state.events.push(`read:${table}`);
          if (state.leagueError) return { data: null, error: { message: "boom" } };
          return { data: state.league, error: null };
        },
        then: (resolve: (value: unknown) => unknown) => {
          state.events.push(`read:${table}`);
          return Promise.resolve(
            state.rostersError
              ? { data: null, error: { message: "boom" } }
              : { data: state.rosters, error: null },
          ).then(resolve);
        },
      };
      return builder;
    },
  }),
  createAdminClient: () => ({
    from(table: string) {
      return {
        update(patch: Record<string, unknown>) {
          return {
            eq: async (_column: string, userId: unknown) => {
              state.events.push(`write:${table}`);
              state.writes.push({ patch, userId });
              return { error: state.writeError ? { message: "denied" } : null };
            },
          };
        },
      };
    },
  }),
}));

vi.mock("@/lib/cockpit/current-league", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/cockpit/current-league")>();
  return {
    ...actual,
    loadCurrentLeagueId: async () => {
      state.events.push("current");
      return state.currentId;
    },
  };
});

vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSavedSleeperHandle: async () => {
    state.events.push("handle");
    return state.handle;
  },
}));

vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => {
    state.events.push("switch");
    return { cockpit: { memberHome: state.switchOn } };
  },
}));

const claimArgs = vi.hoisted(() => [] as unknown[]);
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: async (params: unknown) => {
    state.events.push("claim");
    claimArgs.push(params);
    return state.claim;
  },
}));

import { rememberCurrentLeague } from "./current-league";

const LEAGUE_ID = "1312182987554557952";

beforeEach(() => {
  state.switchOn = true;
  state.user = { id: "user-1" };
  state.currentId = null;
  state.handle = { username: "beacon", sleeperUserId: "111" };
  state.league = { id: "row-1" };
  state.leagueError = false;
  state.rosters = [{ owner_user_id: "111", co_owners: [] }];
  state.rostersError = false;
  state.claim = true;
  state.writeError = false;
  state.authThrows = false;
  state.events.length = 0;
  state.writes.length = 0;
  claimArgs.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("rememberCurrentLeague", () => {
  it("writes the league for a member whose roster is in it, in the right order", async () => {
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.events).toEqual([
      "switch",
      "session",
      "current",
      "claim",
      "handle",
      "read:leagues",
      "read:rosters",
      "write:user_preferences",
    ]);
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0].userId).toBe("user-1");
    expect(state.writes[0].patch.current_sleeper_league_id).toBe(LEAGUE_ID);
    expect(Object.keys(state.writes[0].patch).sort()).toEqual([
      "current_sleeper_league_id",
      "updated_at",
    ]);
  });

  it("claims the one bucket with its limit", async () => {
    await rememberCurrentLeague(LEAGUE_ID);
    expect(claimArgs).toEqual([
      { bucket: "current_league_remember", max: 30, windowSeconds: 60 },
    ]);
  });

  it("refuses a malformed id before reading the session", async () => {
    for (const bad of ["", "abc", "12 ", "1".repeat(33), "12/../3", null, undefined, 12]) {
      await rememberCurrentLeague(bad as never);
    }
    expect(state.events).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it("does nothing with the member home switch off, before reading the session", async () => {
    state.switchOn = false;
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.events).toEqual(["switch"]);
    expect(state.writes).toEqual([]);
    expect(claimArgs).toEqual([]);
  });

  it("returns quietly for a signed-out reader", async () => {
    state.user = null;
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.events).toEqual(["switch", "session"]);
    expect(state.writes).toEqual([]);
  });

  it("stops when the value is unchanged, without claiming a slot", async () => {
    state.currentId = LEAGUE_ID;
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.events).toEqual(["switch", "session", "current"]);
    expect(state.writes).toEqual([]);
  });

  it("does no ownership work when the rate limit refuses", async () => {
    state.claim = false;
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.events).toEqual(["switch", "session", "current", "claim"]);
    expect(state.writes).toEqual([]);
  });

  it("does not write for a member with no saved handle", async () => {
    state.handle = null;
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.events).toEqual(["switch", "session", "current", "claim", "handle"]);
    expect(state.writes).toEqual([]);
  });

  it("does not write for a saved handle with no verified Sleeper id", async () => {
    state.handle = { username: "beacon", sleeperUserId: null };
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.writes).toEqual([]);
  });

  it("does not write for a league that is not stored", async () => {
    state.league = null;
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.events.at(-1)).toBe("read:leagues");
    expect(state.writes).toEqual([]);
  });

  it("does not write when the league read fails", async () => {
    state.leagueError = true;
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.writes).toEqual([]);
  });

  it("does not write when none of the stored rosters is the member's", async () => {
    state.rosters = [
      { owner_user_id: "222", co_owners: ["333"] },
      { owner_user_id: null, co_owners: [] },
    ];
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.events.at(-1)).toBe("read:rosters");
    expect(state.writes).toEqual([]);
  });

  it("does not write when the league has no stored rosters or the read fails", async () => {
    state.rosters = [];
    await rememberCurrentLeague(LEAGUE_ID);
    state.rosters = [{ owner_user_id: "111", co_owners: [] }];
    state.rostersError = true;
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.writes).toEqual([]);
  });

  it("writes for a co-owner", async () => {
    state.rosters = [{ owner_user_id: "222", co_owners: ["111"] }];
    await rememberCurrentLeague(LEAGUE_ID);
    expect(state.writes).toHaveLength(1);
  });

  it("never throws to the page", async () => {
    state.writeError = true;
    await expect(rememberCurrentLeague(LEAGUE_ID)).resolves.toBeUndefined();
    state.writeError = false;
    state.authThrows = true;
    await expect(rememberCurrentLeague(LEAGUE_ID)).resolves.toBeUndefined();
  });
});
