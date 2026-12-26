/**
 * Characterization of the FAAB league actions (cockpit spec Part 4.3).
 *
 * These pin what the actions do today, so the merges in Part 5 (M1 to M4) can
 * be shown to change nothing: every input to its output, each failure message
 * and reason word, the rate-limit bucket, limit and window, the columns read,
 * the sort, and the order of validate, claim, work.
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
vi.mock("@/lib/faab/settings", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { loadFaabSettings: step("loadFaabSettings") };
});
vi.mock("@/lib/faab/league-faab", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { calculateLeagueFaab: step("calculateLeagueFaab") };
});
vi.mock("@/lib/faab/idp-free-agents", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { loadFaabDefenders: step("loadFaabDefenders") };
});
vi.mock("@/lib/faab/multi-league", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return {
    MAX_PRICED_LEAGUES: 10,
    calculateAcrossLeagues: step("calculateAcrossLeagues"),
  };
});
vi.mock("@/lib/faab/outlook", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { loadPlayerOutlook: step("loadPlayerOutlook") };
});
vi.mock("@/lib/faab/priors-read", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { loadPriorCellsCached: step("loadPriorCellsCached") };
});
vi.mock("@/lib/faab/priors-math", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { pickCell: step("pickCell") };
});
vi.mock("@/lib/faab/free-agents", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { loadLeagueFreeAgents: step("loadLeagueFreeAgents") };
});
vi.mock("@/lib/faab/league-load", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { loadLeagueValueContext: step("loadLeagueValueContext") };
});
vi.mock("@/lib/faab/value-source", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { resolveSourceForFormatId: step("resolveSourceForFormatId") };
});

import { ACTOR_KEY, claimOf, fn, kit, sleeperLeague } from "@/test/tool-action-kit";
import {
  connectSleeperLeagues,
  fetchLeagueFreeAgents,
  fetchMarketCell,
  fetchPlayerOutlook,
  runAllLeagueBids,
  runLeagueBid,
  syncConnectedLeague,
} from "./actions";

const SAVED = {
  username: "alice",
  sleeperUserId: "sid-1",
  displayName: "Alice",
  avatar: null,
};

const REFUSED = {
  ok: false,
  error: "That is a lot of lookups in one minute. Give it a moment.",
  reason: "rate-limited",
};

/** Four leagues in Sleeper's order, three of them stored, one with a team. */
function seedLeagues() {
  fn("getSleeperLeaguesOrNull").mockResolvedValue([
    sleeperLeague("L1", "beta"),
    sleeperLeague("L2", "Alpha", { total_rosters: undefined, avatar: "av2" }),
    sleeperLeague("L3", "alpha"),
    sleeperLeague("L4", "Zeta"),
  ]);
  kit.tables.leagues = [
    { id: "row1", sleeper_league_id: "L1", metadata: { settings: { waiver_budget: 100 } } },
    { id: "row3", sleeper_league_id: "L3", metadata: { settings: {} } },
    { id: "row4", sleeper_league_id: "L4", metadata: null },
  ];
  kit.tables.rosters = [
    // Owner of roster 3 AND co-owner of roster 7 in one league: the owned roster wins.
    { league_id: "row1", sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null, waiver_budget: 40 },
    { league_id: "row1", sleeper_roster_id: 5, owner_user_id: "other", co_owners: ["x"], waiver_budget: 1 },
    { league_id: "row1", sleeper_roster_id: 7, owner_user_id: "other-2", co_owners: ["sid-1", 9], waiver_budget: 25 },
    // co_owners that is not an array owns nothing.
    { league_id: "row3", sleeper_roster_id: 2, owner_user_id: "someone", co_owners: "sid-1", waiver_budget: null },
  ];
}

beforeEach(() => {
  vi.restoreAllMocks();
  kit.reset();
});

describe("connectSleeperLeagues, checks before the claim", () => {
  it("rejects a season that is not four digits and does nothing else", async () => {
    for (const season of ["", "26", "20266", "abcd"]) {
      expect(await connectSleeperLeagues({ season, username: "alice" })).toEqual({
        ok: false,
        error: "Pick a season.",
        reason: "invalid-input",
      });
    }
    expect(kit.events).toEqual([]);
  });

  it("rejects a typed username that is not a Sleeper handle, with no claim", async () => {
    for (const username of ["", "a..b", "bad name", "x".repeat(65)]) {
      expect(await connectSleeperLeagues({ season: "2026", username })).toEqual({
        ok: false,
        error: "That does not look like a Sleeper username.",
        reason: "invalid-input",
      });
    }
    expect(kit.events).toEqual([]);
  });

  it("answers no-saved-handle before any claim", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue(null);
    expect(await connectSleeperLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      error: "We have no Sleeper username saved for you yet.",
      reason: "no-saved-handle",
    });
    expect(kit.events).toEqual(["loadSavedSleeperHandle"]);
  });

  it("runs a saved handle through the username pattern too", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, username: "a..b" });
    expect(await connectSleeperLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      error: "That does not look like a Sleeper username.",
      reason: "invalid-input",
    });
    expect(kit.events).toEqual(["loadSavedSleeperHandle"]);
  });
});

describe("connectSleeperLeagues, the claim", () => {
  it("claims faab_connect at 10 per 60 seconds, and a refusal does no work", async () => {
    kit.rpc = { data: false, error: null };
    expect(await connectSleeperLeagues({ season: "2026", username: "alice" })).toEqual(REFUSED);
    expect(kit.onlyClaim()).toEqual(claimOf("faab_connect", 10));
    expect(kit.events).toEqual(["rpc:faab_connect"]);
  });

  it("fails closed when the limit cannot be evaluated", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    kit.rpc = { data: null, error: { message: "rpc down" } };
    expect(await connectSleeperLeagues({ season: "2026", username: "alice" })).toEqual(REFUSED);
    expect(kit.events).toEqual(["rpc:faab_connect"]);

    kit.reset();
    kit.actorThrows = true;
    expect(await connectSleeperLeagues({ season: "2026", username: "alice" })).toEqual(REFUSED);
    expect(kit.events).toEqual([]);
  });

  it("on the saved path, claims after the handle read and before the id backfill", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    fn("ensureSleeperUserId").mockResolvedValue({ ...SAVED, sleeperUserId: "sid-1" });
    fn("getSleeperLeaguesOrNull").mockResolvedValue([]);
    await connectSleeperLeagues({ season: "2026", saved: true });
    expect(kit.events).toEqual([
      "loadSavedSleeperHandle",
      "rpc:faab_connect",
      "ensureSleeperUserId",
      "getSleeperLeaguesOrNull",
    ]);
    expect(fn("getSleeperLeaguesOrNull")).toHaveBeenCalledWith("sid-1", "2026");
  });
});

describe("connectSleeperLeagues, identity and Sleeper", () => {
  it("answers unknown-user when Sleeper has no such typed handle", async () => {
    fn("getSleeperUser").mockResolvedValue(null);
    expect(await connectSleeperLeagues({ season: "2026", username: " alice " })).toEqual({
      ok: false,
      error: 'Sleeper has no user called "alice".',
      reason: "unknown-user",
    });
    expect(fn("getSleeperUser")).toHaveBeenCalledWith("alice");
    expect(kit.events).toEqual(["rpc:faab_connect", "getSleeperUser"]);
  });

  it("does not say the user is missing when Sleeper did not answer", async () => {
    fn("getSleeperUser").mockResolvedValue("no-answer");
    expect(await connectSleeperLeagues({ season: "2026", username: "alice" })).toEqual({
      ok: false,
      error: 'Sleeper did not answer, so we could not look up "alice". Try again in a moment.',
      reason: "lookup-failed",
    });
  });

  it("falls back to a username lookup when the saved id cannot be filled", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    fn("ensureSleeperUserId").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    fn("getSleeperUser").mockResolvedValue(null);
    expect(await connectSleeperLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      error: 'Sleeper has no user called "alice".',
      reason: "unknown-user",
    });
    expect(kit.events).toEqual([
      "loadSavedSleeperHandle",
      "rpc:faab_connect",
      "ensureSleeperUserId",
      "getSleeperUser",
    ]);
  });

  it("skips the user lookup when the saved id is cached", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue(SAVED);
    fn("getSleeperLeaguesOrNull").mockResolvedValue([]);
    expect(await connectSleeperLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      error: "No 2026 leagues found for alice.",
      reason: "no-leagues",
    });
    expect(kit.events).toEqual([
      "loadSavedSleeperHandle",
      "rpc:faab_connect",
      "getSleeperLeaguesOrNull",
    ]);
  });

  it("does not call a request Sleeper did not answer an empty account", async () => {
    fn("getSleeperUser").mockResolvedValue({ user_id: "sid-1" });
    fn("getSleeperLeaguesOrNull").mockResolvedValue(null);
    expect(await connectSleeperLeagues({ season: "2026", username: "alice" })).toEqual({
      ok: false,
      error: "Sleeper did not answer, so we could not load those leagues. Try again in a moment.",
      reason: "lookup-failed",
    });
    expect(kit.queries).toEqual([]);
  });

  it("answers no-leagues without a stored read", async () => {
    fn("getSleeperUser").mockResolvedValue({ user_id: "sid-1" });
    fn("getSleeperLeaguesOrNull").mockResolvedValue([]);
    expect(await connectSleeperLeagues({ season: "2026", username: "alice" })).toEqual({
      ok: false,
      error: "No 2026 leagues found for alice.",
      reason: "no-leagues",
    });
    expect(kit.events).toEqual(["rpc:faab_connect", "getSleeperUser", "getSleeperLeaguesOrNull"]);
  });
});

describe("connectSleeperLeagues, the stored join", () => {
  it("returns every league with its roster, budget and synced flag, synced first then by name", async () => {
    fn("getSleeperUser").mockResolvedValue({ user_id: "sid-1" });
    seedLeagues();
    const result = await connectSleeperLeagues({ season: "2026", username: "alice" });
    const base = { season: "2026", teamName: null };
    expect(result).toEqual({
      ok: true,
      sleeperUserId: "sid-1",
      username: "alice",
      leagues: [
        { ...base, sleeperLeagueId: "L3", name: "alpha", avatar: null, totalRosters: 12, rosterId: null, synced: true, remainingBudget: null, categoryKey: "category-of-L3" },
        { ...base, sleeperLeagueId: "L1", name: "beta", avatar: null, totalRosters: 12, rosterId: 3, synced: true, remainingBudget: 60, categoryKey: "category-of-L1" },
        { ...base, sleeperLeagueId: "L2", name: "Alpha", avatar: "av2", totalRosters: null, rosterId: null, synced: false, remainingBudget: null, categoryKey: "category-of-L2" },
        { ...base, sleeperLeagueId: "L4", name: "Zeta", avatar: null, totalRosters: 12, rosterId: null, synced: false, remainingBudget: null, categoryKey: "category-of-L4" },
      ],
    });
    expect(kit.events).toEqual([
      "rpc:faab_connect",
      "getSleeperUser",
      "getSleeperLeaguesOrNull",
      "db:leagues",
      "db:rosters",
    ]);
  });

  it("reads the stored rows with these columns, filters, order and paging", async () => {
    fn("getSleeperUser").mockResolvedValue({ user_id: "sid-1" });
    seedLeagues();
    await connectSleeperLeagues({ season: "2026", username: "alice" });
    expect(kit.queries).toEqual([
      {
        table: "leagues",
        select: "id, sleeper_league_id, metadata",
        filters: [["in", "sleeper_league_id", ["L1", "L2", "L3", "L4"]]],
        order: ["id", { ascending: true }],
        range: [0, 999],
      },
      {
        table: "rosters",
        select: "league_id, sleeper_roster_id, owner_user_id, co_owners, waiver_budget",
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
    const result = await connectSleeperLeagues({ season: "2026", username: "alice" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.leagues.map((l) => [l.sleeperLeagueId, l.synced, l.rosterId, l.remainingBudget])).toEqual([
      ["L2", false, null, null],
      ["L3", false, null, null],
      ["L1", false, null, null],
      ["L4", false, null, null],
    ]);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0][0]).toBe("[faab] connect leagues read failed:");
    expect(String((logged.mock.calls[0][1] as Error).message)).toBe(
      "faab connect rosters [chunk 1]: read failed at row 0: boom",
    );
  });
});

describe("syncConnectedLeague, which roster is the reader's", () => {
  const input = { sleeperLeagueId: "L1", sleeperUserId: "sid-1" };

  function seed(rosters: Array<Record<string, unknown>>, waiverBudget: unknown = 100) {
    fn("syncLeagueOnDemand").mockResolvedValue({ ok: true, cached: false });
    kit.tables.leagues = [
      { id: "row1", sleeper_league_id: "L1", metadata: { settings: { waiver_budget: waiverBudget } } },
    ];
    kit.tables.rosters = rosters.map((r) => ({ league_id: "row1", ...r }));
  }

  it("takes the owned roster when the reader also co-owns another", async () => {
    seed([
      { sleeper_roster_id: 5, owner_user_id: "other", co_owners: ["x"], waiver_budget: 1 },
      { sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null, waiver_budget: 40 },
      { sleeper_roster_id: 7, owner_user_id: "other-2", co_owners: ["sid-1"], waiver_budget: 25 },
    ]);
    expect(await syncConnectedLeague(input)).toEqual({
      ok: true,
      patch: { rosterId: 3, synced: true, remainingBudget: 60 },
    });
  });

  it("takes the owned roster before a co-owned one, whatever the row order", async () => {
    seed([
      { sleeper_roster_id: 7, owner_user_id: "other-2", co_owners: [9, "sid-1"], waiver_budget: 25 },
      { sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null, waiver_budget: 40 },
    ]);
    expect(await syncConnectedLeague(input)).toEqual({
      ok: true,
      patch: { rosterId: 3, synced: true, remainingBudget: 60 },
    });
  });

  it("finds no roster when co_owners is not an array of strings, and still reports synced", async () => {
    seed([
      { sleeper_roster_id: 2, owner_user_id: "someone", co_owners: "sid-1", waiver_budget: 0 },
      { sleeper_roster_id: 4, owner_user_id: null, co_owners: [{ id: "sid-1" }], waiver_budget: 0 },
    ]);
    expect(await syncConnectedLeague(input)).toEqual({
      ok: true,
      patch: { rosterId: null, synced: true, remainingBudget: null },
    });
  });

  it("never reports a remaining budget below zero, and none when the league publishes no budget", async () => {
    seed([{ sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: [], waiver_budget: 130 }]);
    expect(await syncConnectedLeague(input)).toEqual({
      ok: true,
      patch: { rosterId: 3, synced: true, remainingBudget: 0 },
    });
    seed([{ sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: [], waiver_budget: null }], "none");
    expect(await syncConnectedLeague(input)).toEqual({
      ok: true,
      patch: { rosterId: 3, synced: true, remainingBudget: null },
    });
  });
});

describe("the rate-limit claim at every other FAAB call site", () => {
  const PLAYER_UUID = "11111111-2222-3333-4444-555555555555";
  const SLOW_DOWN = "Slow down a moment and try that again.";

  const sites = [
    {
      name: "fetchPlayerOutlook",
      bucket: "faab_outlook",
      max: 30,
      invalid: () => fetchPlayerOutlook({ playerId: "nope", formatSlug: "ppr" }),
      invalidError: "Invalid player",
      run: () => fetchPlayerOutlook({ playerId: PLAYER_UUID, formatSlug: "ppr" }),
      refusedError: SLOW_DOWN,
      firstWork: "loadFaabSettings",
    },
    {
      name: "fetchMarketCell",
      bucket: "faab_market_cell",
      max: 30,
      invalid: () =>
        fetchMarketCell({ leagueKind: "any", superflex: null, position: null, phase: null, bidders: "any" }),
      invalidError: "Invalid league type",
      run: () =>
        fetchMarketCell({ leagueKind: "redraft", superflex: null, position: null, phase: null, bidders: "any" }),
      refusedError: SLOW_DOWN,
      firstWork: "loadFaabSettings",
    },
    {
      name: "fetchLeagueFreeAgents",
      bucket: "faab_free_agents",
      max: 30,
      invalid: () => fetchLeagueFreeAgents({ sleeperLeagueId: "bad id", formatSlug: "ppr", sourceSlug: null }),
      invalidError: "Invalid league id",
      run: () => fetchLeagueFreeAgents({ sleeperLeagueId: "L1", formatSlug: "ppr", sourceSlug: null }),
      refusedError: SLOW_DOWN,
      firstWork: "db:leagues",
    },
    {
      name: "runLeagueBid",
      bucket: "faab_league_bid",
      max: 12,
      invalid: () =>
        runLeagueBid({ sleeperLeagueId: "L1", sleeperRosterId: 0, candidateSleeperId: "4046", needLevel: "high" }),
      invalidError: "Invalid roster",
      run: () =>
        runLeagueBid({ sleeperLeagueId: "L1", sleeperRosterId: 3, candidateSleeperId: "4046", needLevel: "high" }),
      refusedError: "That is a lot of bids in one minute. Give it a moment.",
      firstWork: "db:leagues",
    },
    {
      name: "runAllLeagueBids",
      bucket: "faab_all_leagues",
      max: 4,
      invalid: () =>
        runAllLeagueBids({ sleeperUserId: "sid-1", sleeperLeagueIds: [], candidateSleeperId: "4046", needLevel: "high" }),
      invalidError: "No leagues to check",
      run: () =>
        runAllLeagueBids({ sleeperUserId: "sid-1", sleeperLeagueIds: ["L1"], candidateSleeperId: "4046", needLevel: "high" }),
      refusedError: "Checking every league is heavy work. Give it a minute and try again.",
      firstWork: "refreshStaleLeagues",
    },
  ];

  for (const site of sites) {
    describe(site.name, () => {
      beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
      });

      it("validates before it claims", async () => {
        expect(await site.invalid()).toEqual({ ok: false, error: site.invalidError });
        expect(kit.events).toEqual([]);
      });

      it(`claims ${site.bucket} at ${site.max} per 60 seconds, and a refusal does no work`, async () => {
        kit.rpc = { data: false, error: null };
        expect(await site.run()).toEqual({ ok: false, error: site.refusedError });
        expect(kit.onlyClaim()).toEqual(claimOf(site.bucket, site.max));
        expect(kit.events).toEqual([`rpc:${site.bucket}`]);
      });

      it("fails closed when the limit cannot be evaluated", async () => {
        kit.rpc = { data: null, error: { message: "rpc down" } };
        expect(await site.run()).toEqual({ ok: false, error: site.refusedError });
        expect(kit.events).toEqual([`rpc:${site.bucket}`]);

        kit.reset();
        kit.actorThrows = true;
        expect(await site.run()).toEqual({ ok: false, error: site.refusedError });
        expect(kit.events).toEqual([]);
      });

      it("starts the work only after a granted claim", async () => {
        await site.run();
        expect(kit.events.slice(0, 2)).toEqual([`rpc:${site.bucket}`, site.firstWork]);
        expect(kit.rpcCalls).toHaveLength(1);
      });
    });
  }
});

describe("a failed league read", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    kit.tables.leagues = new Error("down");
  });
  const unread = { ok: false, error: "Something went wrong reading that league. Try again." };

  it("is never called a league that did not finish syncing", async () => {
    expect(
      await fetchLeagueFreeAgents({ sleeperLeagueId: "L1", formatSlug: "ppr", sourceSlug: null }),
    ).toEqual(unread);
    expect(
      await runLeagueBid({
        sleeperLeagueId: "L1",
        sleeperRosterId: 3,
        candidateSleeperId: "4046",
        needLevel: "high",
      }),
    ).toEqual(unread);
  });
});

describe("decision tool: the request's source never reaches pricing", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    kit.tables.leagues = [{ id: "row1", sleeper_league_id: "L1", metadata: {} }];
  });

  it("fetchLeagueFreeAgents loads the value context and ranks on FF Beacon values", async () => {
    fn("loadLeagueValueContext").mockResolvedValue({ formatConfigId: "fc1", valueSourceSlug: null });
    await fetchLeagueFreeAgents({ sleeperLeagueId: "L1", formatSlug: "ppr", sourceSlug: "ktc" });
    expect(fn("loadLeagueValueContext")).toHaveBeenCalledWith(kit.admin, "row1", "ffbeacon");
    expect(fn("resolveSourceForFormatId")).toHaveBeenCalledWith(kit.admin, "rankings", "fc1", "ffbeacon");
  });

  it("runLeagueBid prices on FF Beacon values", async () => {
    fn("calculateLeagueFaab").mockResolvedValue({ ok: false, error: "x" });
    await runLeagueBid({
      sleeperLeagueId: "L1",
      sleeperRosterId: 3,
      candidateSleeperId: "4046",
      needLevel: "high",
      sourceSlug: "ktc",
    });
    expect(fn("calculateLeagueFaab")).toHaveBeenCalledWith(
      kit.admin,
      expect.objectContaining({ sourceSlug: "ffbeacon" }),
    );
  });

  it("passes on whether the team is the reader's own, which only changes wording", async () => {
    fn("calculateLeagueFaab").mockResolvedValue({ ok: false, error: "x" });
    fn("calculateAcrossLeagues").mockResolvedValue({ rows: [], notChecked: 0 });
    const player = { candidateSleeperId: "4046", needLevel: "high" };
    await runLeagueBid({ ...player, ownTeam: false, sleeperLeagueId: "L1", sleeperRosterId: 3 });
    await runAllLeagueBids({ ...player, ownTeam: false, sleeperUserId: "sid-1", sleeperLeagueIds: ["L1"] });
    for (const name of ["calculateLeagueFaab", "calculateAcrossLeagues"]) {
      expect(fn(name)).toHaveBeenLastCalledWith(kit.admin, expect.objectContaining({ ownTeam: false }));
    }
  });

  it("runAllLeagueBids prices on FF Beacon values", async () => {
    fn("calculateAcrossLeagues").mockResolvedValue({ rows: [], notChecked: 0 });
    await runAllLeagueBids({
      sleeperUserId: "sid-1",
      sleeperLeagueIds: ["L1"],
      candidateSleeperId: "4046",
      needLevel: "high",
      sourceSlug: "ktc",
    });
    expect(fn("calculateAcrossLeagues")).toHaveBeenCalledWith(
      kit.admin,
      expect.objectContaining({ sourceSlug: "ffbeacon" }),
    );
  });

  it("still refuses a malformed source before any rate limit claim", async () => {
    const bad = "Bad Source!";
    expect(await fetchLeagueFreeAgents({ sleeperLeagueId: "L1", formatSlug: "ppr", sourceSlug: bad })).toEqual({
      ok: false,
      error: "Invalid format or source",
    });
    expect(
      await runLeagueBid({
        sleeperLeagueId: "L1",
        sleeperRosterId: 3,
        candidateSleeperId: "4046",
        needLevel: "high",
        sourceSlug: bad,
      }),
    ).toEqual({ ok: false, error: "Invalid source" });
    expect(
      await runAllLeagueBids({
        sleeperUserId: "sid-1",
        sleeperLeagueIds: ["L1"],
        candidateSleeperId: "4046",
        needLevel: "high",
        sourceSlug: bad,
      }),
    ).toEqual({ ok: false, error: "Invalid source" });
    expect(kit.events).toEqual([]);
  });
});

describe("syncConnectedLeague, the steps", () => {
  const input = { sleeperLeagueId: "L1", sleeperUserId: "sid-1" };
  const UNAVAILABLE = "Syncing is unavailable right now. Open the league in League Pulse instead.";

  it("checks the league id, then the user id, before anything else", async () => {
    for (const bad of ["", "bad id", "x".repeat(65)]) {
      expect(await syncConnectedLeague({ sleeperLeagueId: bad, sleeperUserId: "also bad" })).toEqual({
        ok: false,
        error: "Invalid league id",
      });
      expect(await syncConnectedLeague({ sleeperLeagueId: "L1", sleeperUserId: bad })).toEqual({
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
    expect(await syncConnectedLeague(input)).toEqual({ ok: false, error: UNAVAILABLE });
    expect(kit.events).toEqual([]);
    expect(logged.mock.calls[0][0]).toBe("[faab] could not derive a sync limit key");
  });

  it("hands the sync its own actor key, derived from its own Request, and makes no claim of its own", async () => {
    fn("syncLeagueOnDemand").mockResolvedValue({ ok: true, cached: true });
    await syncConnectedLeague(input);
    expect(kit.actorUrls).toEqual(["https://ffbeacon.internal/faab"]);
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
    expect(await syncConnectedLeague(input)).toEqual({
      ok: false,
      error: "Too many syncs. Try again in 5 seconds.",
    });
    expect(kit.events).toEqual(["syncLeagueOnDemand"]);
  });

  it("reports nothing synced when the league row is still missing after the sync", async () => {
    fn("syncLeagueOnDemand").mockResolvedValue({ ok: true, cached: false });
    expect(await syncConnectedLeague(input)).toEqual({
      ok: true,
      patch: { rosterId: null, synced: false, remainingBudget: null },
    });
    expect(kit.events).toEqual(["syncLeagueOnDemand", "db:leagues"]);
  });

  it("reports not synced for a league row with no rosters", async () => {
    fn("syncLeagueOnDemand").mockResolvedValue({ ok: true, cached: false });
    kit.tables.leagues = [{ id: "row1", sleeper_league_id: "L1", metadata: { settings: { waiver_budget: 100 } } }];
    expect(await syncConnectedLeague(input)).toEqual({
      ok: true,
      patch: { rosterId: null, synced: false, remainingBudget: null },
    });
  });

  it("syncs first, then reads the league and its rosters with these columns", async () => {
    fn("syncLeagueOnDemand").mockResolvedValue({ ok: true, cached: false });
    kit.tables.leagues = [{ id: "row1", sleeper_league_id: "L1", metadata: null }];
    kit.tables.rosters = [{ league_id: "row1", sleeper_roster_id: 3, owner_user_id: "sid-1", co_owners: null, waiver_budget: 0 }];
    await syncConnectedLeague(input);
    expect(kit.events).toEqual(["syncLeagueOnDemand", "db:leagues", "db:rosters"]);
    expect(kit.queries).toEqual([
      { table: "leagues", select: "id, metadata", filters: [["eq", "sleeper_league_id", "L1"]], order: null, range: null },
      {
        table: "rosters",
        select: "sleeper_roster_id, owner_user_id, co_owners, waiver_budget",
        filters: [["eq", "league_id", "row1"]],
        order: null,
        range: null,
      },
    ]);
  });
});

describe("connectSleeperLeagues, a saved account that could not be read", () => {
  it("asks for another try, before any claim, and does not say none is saved", async () => {
    fn("loadSavedSleeperHandle").mockImplementation(async (_client: unknown, options?: { onReadFailed: () => void }) => {
      options?.onReadFailed();
      return null;
    });
    expect(await connectSleeperLeagues({ season: "2026", saved: true })).toEqual({
      ok: false,
      reason: "lookup-failed",
      error: "We could not read your saved Sleeper account right now. Try again in a moment.",
    });
    expect(kit.events).toEqual(["loadSavedSleeperHandle"]);
  });
});
