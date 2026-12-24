/**
 * Characterization of the Who Should I Start league actions (cockpit spec
 * Part 4.3). See app/tools/faab/actions.test.ts: the two files pin sibling
 * copies, and the places where the copies differ are named in the test titles.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/tool-action-kit")).mocks.nextHeaders);
vi.mock("@/lib/supabase/server", async () => (await import("@/test/tool-action-kit")).mocks.supabaseServer);
vi.mock("@/lib/rate-limit-actor", async () => (await import("@/test/tool-action-kit")).mocks.rateLimitActor);
// The league list asks through getSleeperLeaguesOrNull. It shares the step name,
// so null stands for a request Sleeper did not answer.
vi.mock("@/lib/sleeper", async () => {
  const { mocks, step } = await import("@/test/tool-action-kit");
  // The typed lookup asks through lookupSleeperUser. It shares the step name:
  // null is "no such user" and "no-answer" is a request Sleeper did not answer.
  const lookupSleeperUser = async (name: string) => {
    const user = await step("getSleeperUser")(name);
    if (user === "no-answer") return { status: "failed" };
    return user ? { status: "found", user } : { status: "not_found" };
  };
  return { ...mocks.sleeper, lookupSleeperUser };
});
vi.mock("@/lib/sleeper-handle/resolve", async () => (await import("@/test/tool-action-kit")).mocks.handleResolve);
vi.mock("@/lib/league-on-demand-sync", async () => (await import("@/test/tool-action-kit")).mocks.onDemandSync);
vi.mock("@/lib/league-category", async () => (await import("@/test/tool-action-kit")).mocks.leagueCategory);

import { ACTOR_KEY, claimOf, fn, kit, sleeperLeague } from "@/test/tool-action-kit";
import { connectBreakdownLeagues, syncBreakdownLeague } from "./actions";

const SAVED = {
  username: "alice",
  sleeperUserId: "sid-1",
  displayName: "Alice",
  avatar: null,
};

const REFUSED = {
  ok: false,
  reason: "rate-limited",
  error: "That was a moment too soon. Give it a few seconds and press Retry.",
};

/** The same four leagues and stored rows the FAAB test seeds. */
function seedLeagues() {
  fn("getSleeperLeaguesOrNull").mockResolvedValue([
    sleeperLeague("L1", "beta"),
    sleeperLeague("L2", "Alpha", { total_rosters: undefined, avatar: "av2" }),
    sleeperLeague("L3", "alpha"),
    sleeperLeague("L4", "Zeta"),
  ]);
  kit.tables.leagues = [
    { id: "row1", sleeper_league_id: "L1" },
    { id: "row3", sleeper_league_id: "L3" },
    { id: "row4", sleeper_league_id: "L4" },
  ];
  kit.tables.rosters = [
    // Owner of roster 3 AND co-owner of roster 7 in one league: the owned roster wins.
    { league_id: "row1", sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null },
    { league_id: "row1", sleeper_roster_id: 5, owner_user_id: "other", co_owners: ["x"] },
    { league_id: "row1", sleeper_roster_id: 7, owner_user_id: "other-2", co_owners: ["sid-1", 9] },
    // co_owners that is not an array owns nothing.
    { league_id: "row3", sleeper_roster_id: 2, owner_user_id: "someone", co_owners: "sid-1" },
  ];
}

beforeEach(() => {
  vi.restoreAllMocks();
  kit.reset();
});

describe("connectBreakdownLeagues, checks before the claim", () => {
  it("rejects a season that is not four digits and does nothing else", async () => {
    for (const season of ["", "26", "20266", "abcd"]) {
      expect(await connectBreakdownLeagues({ season, username: "alice" })).toEqual({
        ok: false,
        reason: "invalid-input",
        error: "Pick a season.",
      });
    }
    expect(kit.events).toEqual([]);
  });

  it("rejects a typed username that is not a Sleeper handle, with no claim", async () => {
    for (const username of ["", "a..b", "bad name", "x".repeat(65)]) {
      expect(await connectBreakdownLeagues({ season: "2026", username })).toEqual({
        ok: false,
        reason: "invalid-input",
        error: "That does not look like a Sleeper username.",
      });
    }
    expect(kit.events).toEqual([]);
  });

  it("answers no-saved-handle before any claim, in its own words", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue(null);
    expect(await connectBreakdownLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      reason: "no-saved-handle",
      error: "You have no saved Sleeper username. Type one below, or save it in My Beacon.",
    });
    expect(kit.events).toEqual(["loadSavedSleeperHandle"]);
  });
});

describe("connectBreakdownLeagues, the claim", () => {
  it("claims breakdown_connect at 10 per 60 seconds on the typed path, and a refusal does no work", async () => {
    kit.rpc = { data: false, error: null };
    expect(await connectBreakdownLeagues({ season: "2026", username: "alice" })).toEqual(REFUSED);
    expect(kit.onlyClaim()).toEqual(claimOf("breakdown_connect", 10));
    expect(kit.events).toEqual(["rpc:breakdown_connect"]);
  });

  it("claims the same bucket on the saved path, after the handle read, and a refusal does no work", async () => {
    kit.rpc = { data: false, error: null };
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    expect(await connectBreakdownLeagues({ season: "2026", saved: true })).toEqual(REFUSED);
    expect(kit.onlyClaim()).toEqual(claimOf("breakdown_connect", 10));
    expect(kit.events).toEqual(["loadSavedSleeperHandle", "rpc:breakdown_connect"]);
  });

  it("fails closed on both paths when the limit cannot be evaluated", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    kit.rpc = { data: null, error: { message: "rpc down" } };
    expect(await connectBreakdownLeagues({ season: "2026", username: "alice" })).toEqual(REFUSED);
    expect(kit.events).toEqual(["rpc:breakdown_connect"]);

    kit.reset();
    kit.actorThrows = true;
    expect(await connectBreakdownLeagues({ season: "2026", username: "alice" })).toEqual(REFUSED);
    expect(kit.events).toEqual([]);

    kit.reset();
    kit.rpc = { data: null, error: { message: "rpc down" } };
    fn("loadSavedSleeperHandle").mockResolvedValue(SAVED);
    expect(await connectBreakdownLeagues({ season: "2026", saved: true })).toEqual(REFUSED);
    expect(kit.events).toEqual(["loadSavedSleeperHandle", "rpc:breakdown_connect"]);
  });
});

describe("connectBreakdownLeagues, identity and Sleeper", () => {
  it("does not run a saved handle through the username pattern (FAAB does)", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, username: "a..b" });
    fn("getSleeperLeaguesOrNull").mockResolvedValue([]);
    expect(await connectBreakdownLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      reason: "empty",
      error: "No 2026 leagues found for a..b.",
    });
    expect(kit.events).toEqual([
      "loadSavedSleeperHandle",
      "rpc:breakdown_connect",
      "getSleeperLeaguesOrNull",
    ]);
    expect(fn("getSleeperLeaguesOrNull")).toHaveBeenCalledWith("sid-1", "2026");
  });

  it("fills a missing saved id after the claim, and names the filled handle", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    fn("ensureSleeperUserId").mockResolvedValue({ ...SAVED, username: "alice2", sleeperUserId: "sid-9" });
    fn("getSleeperLeaguesOrNull").mockResolvedValue([]);
    expect(await connectBreakdownLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      reason: "empty",
      error: "No 2026 leagues found for alice2.",
    });
    expect(kit.events).toEqual([
      "loadSavedSleeperHandle",
      "rpc:breakdown_connect",
      "ensureSleeperUserId",
      "getSleeperLeaguesOrNull",
    ]);
    expect(fn("getSleeperLeaguesOrNull")).toHaveBeenCalledWith("sid-9", "2026");
  });

  it("answers not-found when the saved id cannot be filled, with no username lookup (FAAB falls back to one)", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    fn("ensureSleeperUserId").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    expect(await connectBreakdownLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      reason: "not-found",
      error: 'Sleeper no longer has a user called "alice". Type the current one below.',
    });
    expect(kit.events).toEqual([
      "loadSavedSleeperHandle",
      "rpc:breakdown_connect",
      "ensureSleeperUserId",
    ]);
  });

  it("does not say the saved handle is gone when Sleeper did not answer", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    fn("ensureSleeperUserId").mockImplementation(
      async (_client: unknown, handle: unknown, options: { onLookupFailed: () => void }) => {
        options.onLookupFailed();
        return handle;
      },
    );
    expect(await connectBreakdownLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      reason: "lookup-failed",
      error: 'Sleeper did not answer, so we could not look up "alice". Try again in a moment.',
    });
  });

  it("answers not-found when Sleeper has no such typed handle", async () => {
    fn("getSleeperUser").mockResolvedValue(null);
    expect(await connectBreakdownLeagues({ season: "2026", username: " alice " })).toEqual({
      ok: false,
      reason: "not-found",
      error: 'Sleeper has no user called "alice".',
    });
    expect(fn("getSleeperUser")).toHaveBeenCalledWith("alice");
    expect(kit.events).toEqual(["rpc:breakdown_connect", "getSleeperUser"]);
  });

  it("does not say a typed handle is missing when Sleeper did not answer", async () => {
    fn("getSleeperUser").mockResolvedValue("no-answer");
    expect(await connectBreakdownLeagues({ season: "2026", username: "alice" })).toEqual({
      ok: false,
      reason: "lookup-failed",
      error: 'Sleeper did not answer, so we could not look up "alice". Try again in a moment.',
    });
  });

  it("does not call a request Sleeper did not answer an empty account", async () => {
    fn("getSleeperUser").mockResolvedValue({ user_id: "sid-1" });
    fn("getSleeperLeaguesOrNull").mockResolvedValue(null);
    expect(await connectBreakdownLeagues({ season: "2026", username: "alice" })).toEqual({
      ok: false,
      reason: "lookup-failed",
      error: "Sleeper did not answer, so we could not load those leagues. Try again in a moment.",
    });
    expect(kit.queries).toEqual([]);
  });

  it("answers empty without a stored read", async () => {
    fn("getSleeperUser").mockResolvedValue({ user_id: "sid-1" });
    fn("getSleeperLeaguesOrNull").mockResolvedValue([]);
    expect(await connectBreakdownLeagues({ season: "2026", username: "alice" })).toEqual({
      ok: false,
      reason: "empty",
      error: "No 2026 leagues found for alice.",
    });
    expect(kit.events).toEqual(["rpc:breakdown_connect", "getSleeperUser", "getSleeperLeaguesOrNull"]);
  });
});

describe("connectBreakdownLeagues, the stored join", () => {
  it("returns every league with its roster and synced flag, leagues with a team first then by name", async () => {
    fn("getSleeperUser").mockResolvedValue({ user_id: "sid-1" });
    seedLeagues();
    expect(await connectBreakdownLeagues({ season: "2026", username: "alice" })).toEqual({
      ok: true,
      sleeperUserId: "sid-1",
      leagues: [
        { sleeperLeagueId: "L1", name: "beta", season: "2026", rosterId: 3, synced: true, teams: 12, avatar: null, categoryKey: "category-of-L1" },
        { sleeperLeagueId: "L2", name: "Alpha", season: "2026", rosterId: null, synced: false, teams: null, avatar: "av2", categoryKey: "category-of-L2" },
        // Synced, but no team of the reader's in it: sorted with the rest (FAAB puts it first).
        { sleeperLeagueId: "L3", name: "alpha", season: "2026", rosterId: null, synced: true, teams: 12, avatar: null, categoryKey: "category-of-L3" },
        { sleeperLeagueId: "L4", name: "Zeta", season: "2026", rosterId: null, synced: false, teams: 12, avatar: null, categoryKey: "category-of-L4" },
      ],
    });
    expect(kit.events).toEqual([
      "rpc:breakdown_connect",
      "getSleeperUser",
      "getSleeperLeaguesOrNull",
      "db:leagues",
      "db:rosters",
    ]);
  });

  it("reads the stored rows with these columns (no metadata, no waiver budget), filters, order and paging", async () => {
    fn("getSleeperUser").mockResolvedValue({ user_id: "sid-1" });
    seedLeagues();
    await connectBreakdownLeagues({ season: "2026", username: "alice" });
    expect(kit.queries).toEqual([
      {
        table: "leagues",
        select: "id, sleeper_league_id",
        filters: [["in", "sleeper_league_id", ["L1", "L2", "L3", "L4"]]],
        order: ["id", { ascending: true }],
        range: [0, 999],
      },
      {
        table: "rosters",
        select: "league_id, sleeper_roster_id, owner_user_id, co_owners",
        filters: [["in", "league_id", ["row1", "row3", "row4"]]],
        order: ["id", { ascending: true }],
        range: [0, 999],
      },
    ]);
  });

  it("treats a failed stored read as nothing synced, and logs it under its own label", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    fn("getSleeperUser").mockResolvedValue({ user_id: "sid-1" });
    seedLeagues();
    kit.tables.rosters = new Error("boom");
    const result = await connectBreakdownLeagues({ season: "2026", username: "alice" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.leagues.map((l) => [l.sleeperLeagueId, l.synced, l.rosterId])).toEqual([
      ["L2", false, null],
      ["L3", false, null],
      ["L1", false, null],
      ["L4", false, null],
    ]);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0][0]).toBe("[who-should-i-start] connect leagues read failed:");
    expect(String((logged.mock.calls[0][1] as Error).message)).toBe(
      "start/sit connect rosters [chunk 1]: read failed at row 0: boom",
    );
  });
});

describe("syncBreakdownLeague, which roster is the reader's", () => {
  const input = { sleeperLeagueId: "L1", sleeperUserId: "sid-1" };

  function seed(rosters: Array<Record<string, unknown>>) {
    fn("syncLeagueOnDemand").mockResolvedValue({ ok: true, cached: false });
    kit.tables.leagues = [{ id: "row1", sleeper_league_id: "L1" }];
    kit.tables.rosters = rosters.map((r) => ({ league_id: "row1", ...r }));
  }

  it("takes the owned roster when the reader also co-owns another", async () => {
    seed([
      { sleeper_roster_id: 5, owner_user_id: "other", co_owners: ["x"] },
      { sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null },
      { sleeper_roster_id: 7, owner_user_id: "other-2", co_owners: ["sid-1"] },
    ]);
    expect(await syncBreakdownLeague(input)).toEqual({ ok: true, rosterId: 3, synced: true });
  });

  it("takes the owned roster before a co-owned one, whatever the row order", async () => {
    seed([
      { sleeper_roster_id: 7, owner_user_id: "other-2", co_owners: [9, "sid-1"] },
      { sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null },
    ]);
    expect(await syncBreakdownLeague(input)).toEqual({ ok: true, rosterId: 3, synced: true });
  });

  it("finds no roster when co_owners is not an array of strings, and still reports synced", async () => {
    seed([
      { sleeper_roster_id: 2, owner_user_id: "someone", co_owners: "sid-1" },
      { sleeper_roster_id: 4, owner_user_id: null, co_owners: [{ id: "sid-1" }] },
    ]);
    expect(await syncBreakdownLeague(input)).toEqual({ ok: true, rosterId: null, synced: true });
  });
});

describe("syncBreakdownLeague, the steps", () => {
  const input = { sleeperLeagueId: "L1", sleeperUserId: "sid-1" };
  const UNAVAILABLE = "Syncing is unavailable right now. Open the league in League Pulse instead.";

  it("checks the league id, then the user id, before anything else", async () => {
    for (const bad of ["", "bad id", "x".repeat(65)]) {
      expect(await syncBreakdownLeague({ sleeperLeagueId: bad, sleeperUserId: "also bad" })).toEqual({
        ok: false,
        error: "Invalid league id",
      });
      expect(await syncBreakdownLeague({ sleeperLeagueId: "L1", sleeperUserId: bad })).toEqual({
        ok: false,
        error: "Invalid user id",
      });
    }
    expect(kit.events).toEqual([]);
    expect(kit.actorUrls).toEqual([]);
  });

  it("does not sync when the actor key cannot be derived, and logs under its own prefix", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    kit.actorThrows = true;
    expect(await syncBreakdownLeague(input)).toEqual({ ok: false, error: UNAVAILABLE });
    expect(kit.events).toEqual([]);
    expect(logged.mock.calls[0][0]).toBe("[breakdown] could not derive a sync limit key");
  });

  it("hands the sync its own actor key, derived from its own Request, and makes no claim of its own", async () => {
    fn("syncLeagueOnDemand").mockResolvedValue({ ok: true, cached: true });
    await syncBreakdownLeague(input);
    expect(kit.actorUrls).toEqual(["https://ffbeacon.internal/breakdown"]);
    expect(fn("syncLeagueOnDemand")).toHaveBeenCalledTimes(1);
    expect(fn("syncLeagueOnDemand")).toHaveBeenCalledWith(kit.admin, "L1", ACTOR_KEY);
    expect(kit.rpcCalls).toEqual([]);
  });

  it("passes a failed sync's own message through and reads nothing", async () => {
    fn("syncLeagueOnDemand").mockResolvedValue({
      ok: false,
      reason: "rate-limited",
      error: "Too many syncs. Try again in 5 seconds.",
      retryInSeconds: 5,
    });
    expect(await syncBreakdownLeague(input)).toEqual({
      ok: false,
      error: "Too many syncs. Try again in 5 seconds.",
    });
    expect(kit.events).toEqual(["syncLeagueOnDemand"]);
  });

  it("reports nothing synced, in its flat shape, when the league row is still missing after the sync", async () => {
    fn("syncLeagueOnDemand").mockResolvedValue({ ok: true, cached: false });
    expect(await syncBreakdownLeague(input)).toEqual({ ok: true, rosterId: null, synced: false });
    expect(kit.events).toEqual(["syncLeagueOnDemand", "db:leagues"]);
  });

  it("reports not synced for a league row with no rosters", async () => {
    fn("syncLeagueOnDemand").mockResolvedValue({ ok: true, cached: false });
    kit.tables.leagues = [{ id: "row1", sleeper_league_id: "L1" }];
    expect(await syncBreakdownLeague(input)).toEqual({ ok: true, rosterId: null, synced: false });
  });

  it("syncs first, then reads the league and its rosters with these columns (no metadata, no waiver budget)", async () => {
    fn("syncLeagueOnDemand").mockResolvedValue({ ok: true, cached: false });
    kit.tables.leagues = [{ id: "row1", sleeper_league_id: "L1" }];
    kit.tables.rosters = [{ league_id: "row1", sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null }];
    await syncBreakdownLeague(input);
    expect(kit.events).toEqual(["syncLeagueOnDemand", "db:leagues", "db:rosters"]);
    expect(kit.queries).toEqual([
      { table: "leagues", select: "id", filters: [["eq", "sleeper_league_id", "L1"]], order: null, range: null },
      {
        table: "rosters",
        select: "sleeper_roster_id, owner_user_id, co_owners",
        filters: [["eq", "league_id", "row1"]],
        order: null,
        range: null,
      },
    ]);
  });
});

describe("connectBreakdownLeagues, a saved account that could not be read", () => {
  it("asks for another try, before any claim, and does not say none is saved", async () => {
    fn("loadSavedSleeperHandle").mockImplementation(async (_client: unknown, options?: { onReadFailed: () => void }) => {
      options?.onReadFailed();
      return null;
    });
    expect(await connectBreakdownLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      reason: "lookup-failed",
      error: "We could not read your saved Sleeper account right now. Try again in a moment.",
    });
    expect(kit.events).toEqual(["loadSavedSleeperHandle"]);
  });
});
