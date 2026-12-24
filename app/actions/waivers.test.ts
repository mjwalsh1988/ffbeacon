/**
 * The Waivers actions: input first, then the session and the switch, then the
 * roster derived on the server, then the calculator's own action with that
 * roster. Nothing is priced or listed on any failure.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];

const leagueReaderId = vi.fn(async (): Promise<string | null> => {
  calls.push("session");
  return "user-1";
});
const claimRateLimitSlot = vi.fn(async (params: unknown): Promise<boolean> => {
  void params;
  calls.push("slot");
  return true;
});
const loadSiteLayout = vi.fn(async () => ({ cockpit: { leagueJobs: true } }));
const resolveSleeperViewer = vi.fn(
  async (): Promise<{ username: string; sleeperUserId: string | null } | null> => {
    calls.push("viewer");
    return { username: "me", sleeperUserId: "u-me" };
  },
);
let leagueRow: { id: string; metadata: unknown } | null = {
  id: "row-1",
  metadata: { settings: { waiver_type: 2, waiver_budget: 100 } },
};
const loadViewerCandidates = vi.fn(async () => [
  { sleeperRosterId: 3, ownerSleeperUsername: "Someone", ownerSleeperUserId: "u-other", coOwnerIds: [] },
  { sleeperRosterId: 7, ownerSleeperUsername: "Me Display", ownerSleeperUserId: "u-me", coOwnerIds: [] },
]);
const fetchLeagueFreeAgents = vi.fn(async (input: unknown) => {
  void input;
  return { ok: true as const, players: [], rostered: 0, positions: [], valueBoard: null };
});
const runLeagueBid = vi.fn(async (input: unknown) => {
  void input;
  return { ok: true as const, report: {} as never };
});

const queries: { table: string; filters: unknown[][] }[] = [];
let ownedRosters: Record<string, unknown>[] = [];
let coOwnedRosters: Record<string, unknown>[] = [];
const myRoster = (league: string, owner = "u-me", co: string[] = []) => ({
  id: `r-${league}`,
  league_id: league,
  sleeper_roster_id: 1,
  owner_user_id: owner,
  co_owners: co,
});
let otherLeagues: { sleeper_league_id: string; id?: string; total_rosters?: number | null }[] = [];
let leagueName: string | null = null;
const loadSavedSleeperHandle = vi.fn(async (): Promise<{ sleeperUserId: string | null } | null> => {
  calls.push("handle");
  return { sleeperUserId: "u-me" };
});
let accountReadFails = false;
const findFreeAgentLeagues = vi.fn(async (client: unknown, input: unknown) => {
  void client;
  void input;
  return {
    leagues: [
      { sleeperLeagueId: "222", leagueName: "Open League", isFreeAgent: true },
      { sleeperLeagueId: "333", leagueName: "Taken League", isFreeAgent: false },
    ],
  };
});

vi.mock("server-only", () => ({}));
// An active reader. The suspended case is in app/suspended-actions.test.ts.
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/league-reader", () => ({ leagueReaderId: () => leagueReaderId() }));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: (params: unknown) => claimRateLimitSlot(params),
}));
vi.mock("@/lib/site-layout/settings", () => ({ loadSiteLayout: () => loadSiteLayout() }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveSleeperViewer: async (_client: unknown, _name: unknown, options?: { onReadFailed: () => void }) => {
    if (accountReadFails) options?.onReadFailed();
    return resolveSleeperViewer();
  },
  loadSavedSleeperHandle: async (_client: unknown, options?: { onReadFailed: () => void }) => {
    if (accountReadFails) options?.onReadFailed();
    return loadSavedSleeperHandle();
  },
}));
vi.mock("@/lib/free-agent-finder", () => ({
  findFreeAgentLeagues: (client: unknown, input: unknown) => findFreeAgentLeagues(client, input),
}));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadViewerCandidates: () => loadViewerCandidates(),
}));
const loadChoppedOutTeam = vi.fn(async (): Promise<{ week: number; teamName: string } | null> => null);
vi.mock("@/lib/chopped/reader-out", () => ({ loadChoppedOutTeam: () => loadChoppedOutTeam() }));
vi.mock("@/lib/faab/settings", () => ({
  loadFaabSettings: async () => ({ userDefaults: { defaultNeed: "medium" } }),
}));
/** One chainable, awaitable query per table, recording its filters. */
function query(table: string) {
  const filters: unknown[][] = [];
  queries.push({ table, filters });
  const chain = {
    select: () => chain,
    order: () => chain,
    range: () => chain,
    eq: (...args: unknown[]) => (filters.push(["eq", ...args]), chain),
    neq: (...args: unknown[]) => (filters.push(["neq", ...args]), chain),
    in: (...args: unknown[]) => (filters.push(["in", ...args]), chain),
    contains: (...args: unknown[]) => (filters.push(["contains", ...args]), chain),
    maybeSingle: async () => ({ data: { season: 2026, name: leagueName }, error: null }),
    then: (resolve: (value: unknown) => unknown) => {
      const rosters = filters.some(([op]) => op === "contains") ? coOwnedRosters : ownedRosters;
      return resolve({ data: table === "rosters" ? rosters : otherLeagues, error: null });
    },
  };
  return chain;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: (table: string) => query(table) }),
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: leagueRow }) }),
      }),
    }),
  }),
}));
vi.mock("@/app/tools/faab/actions", () => ({
  fetchLeagueFreeAgents: (input: unknown) => fetchLeagueFreeAgents(input),
  runLeagueBid: (input: unknown) => runLeagueBid(input),
}));

import { findAlsoFreeLeagues, loadWaiverFreeAgents, priceWaiverBid } from "./waivers";

const BID = { sleeperLeagueId: "123456", playerId: "4046", sourceSlug: "ffbeacon" };
const LIST = { sleeperLeagueId: "123456", formatSlug: "redraft-1qb-ppr", sourceSlug: "ffbeacon" };

function expectNothingPriced() {
  expect(runLeagueBid).not.toHaveBeenCalled();
  expect(fetchLeagueFreeAgents).not.toHaveBeenCalled();
}

beforeEach(() => {
  calls.length = 0;
  accountReadFails = false;
  vi.clearAllMocks();
  leagueRow = { id: "row-1", metadata: { settings: { waiver_type: 2, waiver_budget: 100 } } };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("priceWaiverBid", () => {
  it("refuses a reader whose team was chopped, for the bid and the list", async () => {
    const refusal = {
      ok: false,
      error: "Your team was chopped in week 12, so there are no waiver bids to price.",
    };
    loadChoppedOutTeam.mockResolvedValueOnce({ week: 12, teamName: "Axed" });
    expect(await priceWaiverBid(BID)).toEqual(refusal);
    loadChoppedOutTeam.mockResolvedValueOnce({ week: 12, teamName: "Axed" });
    expect(await loadWaiverFreeAgents(LIST)).toEqual(refusal);
    expectNothingPriced();
  });

  it("claims the reader slot after validation and before any roster read", async () => {
    await priceWaiverBid(BID);
    expect(calls.slice(0, 3)).toEqual(["session", "slot", "viewer"]);
  });

  it("reads nothing and prices nothing when the slot is refused", async () => {
    claimRateLimitSlot.mockResolvedValueOnce(false);
    expect(await priceWaiverBid(BID)).toEqual({ ok: false, error: "Slow down a moment and try that again." });
    expect(resolveSleeperViewer).not.toHaveBeenCalled();
    expect(loadViewerCandidates).not.toHaveBeenCalled();
    expectNothingPriced();
  });

  it("claims no slot for bad input", async () => {
    await priceWaiverBid({ ...BID, sleeperLeagueId: "abc" });
    expect(claimRateLimitSlot).not.toHaveBeenCalled();
  });

  it("refuses bad input before it reads the session", async () => {
    for (const bad of [
      { ...BID, sleeperLeagueId: "abc" },
      { ...BID, playerId: "no spaces!" },
      { ...BID, sourceSlug: "BAD SOURCE" },
    ]) {
      const result = await priceWaiverBid(bad);
      expect(result.ok).toBe(false);
    }
    expect(leagueReaderId).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expectNothingPriced();
  });

  it("refuses a signed-out reader", async () => {
    leagueReaderId.mockResolvedValueOnce(null);
    expect(await priceWaiverBid(BID)).toEqual({ ok: false, error: "Sign in to price a bid in this league." });
    expect(resolveSleeperViewer).not.toHaveBeenCalled();
    expectNothingPriced();
  });

  it("refuses while the switch is off", async () => {
    loadSiteLayout.mockResolvedValueOnce({ cockpit: { leagueJobs: false } });
    expect((await priceWaiverBid(BID)).ok).toBe(false);
    expect(resolveSleeperViewer).not.toHaveBeenCalled();
    expectNothingPriced();
  });

  it("refuses a reader with no saved handle", async () => {
    resolveSleeperViewer.mockResolvedValueOnce(null);
    const result = await priceWaiverBid(BID);
    expect(result.ok).toBe(false);
    expect(loadViewerCandidates).not.toHaveBeenCalled();
    expectNothingPriced();
  });

  it("refuses when no roster in the league is the reader's", async () => {
    resolveSleeperViewer.mockResolvedValueOnce({ username: "stranger", sleeperUserId: "u-stranger" });
    const result = await priceWaiverBid(BID);
    expect(result).toEqual({ ok: false, error: "We could not find a team owned by stranger in this league." });
    expectNothingPriced();
  });

  it("refuses a league with no FAAB budget", async () => {
    leagueRow = { id: "row-1", metadata: { settings: { waiver_type: 0, waiver_budget: 100 } } };
    const result = await priceWaiverBid(BID);
    expect(result.ok).toBe(false);
    expectNothingPriced();
  });

  it("ignores a roster id smuggled into the input and prices the derived one", async () => {
    const result = await priceWaiverBid({ ...BID, sleeperRosterId: 3 } as typeof BID);
    expect(result.ok).toBe(true);
    expect(runLeagueBid).toHaveBeenCalledTimes(1);
    expect(runLeagueBid.mock.calls[0][0]).toEqual({
      sleeperLeagueId: "123456",
      sleeperRosterId: 7,
      candidateSleeperId: "4046",
      needLevel: "medium",
      sourceSlug: "ffbeacon",
    });
    expect(fetchLeagueFreeAgents).not.toHaveBeenCalled();
  });

  it("never throws to the page", async () => {
    runLeagueBid.mockRejectedValueOnce(new Error("boom"));
    expect((await priceWaiverBid(BID)).ok).toBe(false);
  });
});

describe("loadWaiverFreeAgents", () => {
  it("claims the reader slot after validation and before any roster read", async () => {
    await loadWaiverFreeAgents(LIST);
    expect(calls.slice(0, 3)).toEqual(["session", "slot", "viewer"]);
    expect(claimRateLimitSlot.mock.calls[0][0]).toMatchObject({ bucket: "waivers_reader", max: 30 });
  });

  it("reads nothing and prices nothing when the slot is refused", async () => {
    claimRateLimitSlot.mockResolvedValueOnce(false);
    expect(await loadWaiverFreeAgents(LIST)).toEqual({ ok: false, error: "Slow down a moment and try that again." });
    expect(resolveSleeperViewer).not.toHaveBeenCalled();
    expect(loadViewerCandidates).not.toHaveBeenCalled();
    expectNothingPriced();
  });

  it("refuses bad input before it reads the session", async () => {
    expect((await loadWaiverFreeAgents({ ...LIST, sleeperLeagueId: "x" })).ok).toBe(false);
    expect((await loadWaiverFreeAgents({ ...LIST, formatSlug: "" })).ok).toBe(false);
    expect(leagueReaderId).not.toHaveBeenCalled();
    expectNothingPriced();
  });

  it("refuses a signed-out reader and a reader with no team", async () => {
    leagueReaderId.mockResolvedValueOnce(null);
    expect((await loadWaiverFreeAgents(LIST)).ok).toBe(false);
    resolveSleeperViewer.mockResolvedValueOnce({ username: "stranger", sleeperUserId: null });
    expect((await loadWaiverFreeAgents(LIST)).ok).toBe(false);
    expectNothingPriced();
  });

  it("hands the calculator's action the same league, format and source", async () => {
    const result = await loadWaiverFreeAgents(LIST);
    expect(result.ok).toBe(true);
    expect(fetchLeagueFreeAgents.mock.calls[0][0]).toEqual(LIST);
    expect(runLeagueBid).not.toHaveBeenCalled();
  });
});

describe("findAlsoFreeLeagues", () => {
  const ASK = { sleeperLeagueId: "123456", playerId: "4046" };

  beforeEach(() => {
    queries.length = 0;
    ownedRosters = [myRoster("row-1"), myRoster("row-2"), myRoster("row-3")];
    coOwnedRosters = [];
    otherLeagues = [{ sleeper_league_id: "222" }, { sleeper_league_id: "333" }];
    leagueName = null;
  });

  it("validates before it reads the session", async () => {
    expect((await findAlsoFreeLeagues({ ...ASK, sleeperLeagueId: "x" })).ok).toBe(false);
    expect((await findAlsoFreeLeagues({ ...ASK, playerId: "no spaces!" })).ok).toBe(false);
    expect(calls).toEqual([]);
  });

  it("reads nothing for a signed-out reader, a switch that is off or a refused slot", async () => {
    leagueReaderId.mockResolvedValueOnce(null);
    expect((await findAlsoFreeLeagues(ASK)).ok).toBe(false);
    loadSiteLayout.mockResolvedValueOnce({ cockpit: { leagueJobs: false } });
    expect((await findAlsoFreeLeagues(ASK)).ok).toBe(false);
    claimRateLimitSlot.mockResolvedValueOnce(false);
    expect((await findAlsoFreeLeagues(ASK)).ok).toBe(false);
    expect(loadSavedSleeperHandle).not.toHaveBeenCalled();
    expect(queries).toEqual([]);
    expect(findFreeAgentLeagues).not.toHaveBeenCalled();
  });

  it("searches the stored leagues of this season that the saved id owns a roster in", async () => {
    expect(await findAlsoFreeLeagues(ASK)).toEqual({
      ok: true,
      free: [{ sleeperLeagueId: "222", name: "Open League" }],
      checked: 2,
    });
    expect(calls).toEqual(["session", "slot", "handle"]);
    expect(queries[1].filters).toContainEqual(["eq", "owner_user_id", "u-me"]);
    expect(queries[2].filters).toContainEqual(["contains", "co_owners", '["u-me"]']);
    expect(queries[3].filters).toContainEqual(["eq", "season", 2026]);
    expect(queries[3].filters).toContainEqual(["neq", "sleeper_league_id", "123456"]);
    expect(findFreeAgentLeagues.mock.calls[0][1]).toEqual({
      sleeperPlayerId: "4046",
      sleeperLeagueIds: ["222", "333"],
      sleeperUserId: "u-me",
    });
    // Stored rows only: the handle is never resolved against Sleeper.
    expect(resolveSleeperViewer).not.toHaveBeenCalled();
  });

  it("searches a league the reader only co-owns a team in", async () => {
    ownedRosters = [];
    coOwnedRosters = [myRoster("row-2", "u-other", ["u-me"])];
    otherLeagues = [{ sleeper_league_id: "222" }];
    expect((await findAlsoFreeLeagues(ASK)).ok).toBe(true);
    expect(queries[3].filters).toContainEqual(["in", "id", ["row-2"]]);
    expect(findFreeAgentLeagues).toHaveBeenCalledTimes(1);
  });

  it("says how many leagues we hold when the search did not reach them all", async () => {
    otherLeagues = [{ sleeper_league_id: "222" }, { sleeper_league_id: "333" }, { sleeper_league_id: "444" }];
    expect(await findAlsoFreeLeagues(ASK)).toMatchObject({ ok: true, checked: 2, held: 3 });
  });

  it("says nothing was checked when we hold no other league", async () => {
    ownedRosters = [];
    expect(await findAlsoFreeLeagues(ASK)).toEqual({ ok: true, free: [], checked: 0 });
    expect(findFreeAgentLeagues).not.toHaveBeenCalled();
  });

  it("refuses a reader with no saved Sleeper id", async () => {
    loadSavedSleeperHandle.mockResolvedValueOnce({ sleeperUserId: null });
    expect((await findAlsoFreeLeagues(ASK)).ok).toBe(false);
    expect(queries).toEqual([]);
  });

  it("tells a league apart with the record of the roster that matched, when the name collides", async () => {
    ownedRosters = [];
    coOwnedRosters = [{ ...myRoster("row-2", "u-other", ["u-me"]), wins: 9, losses: 19, ties: 0 }];
    otherLeagues = [{ sleeper_league_id: "222", id: "row-2", total_rosters: 12 }];
    leagueName = " open league";
    expect(await findAlsoFreeLeagues(ASK)).toMatchObject({
      free: [{ sleeperLeagueId: "222", name: "Open League", detail: "12 teams, your record 9-19" }],
    });
  });

  it("reports an unanswered search as a failure, never as not free", async () => {
    findFreeAgentLeagues.mockResolvedValueOnce({ leagues: [] });
    expect((await findAlsoFreeLeagues(ASK)).ok).toBe(false);
  });
});

describe("a saved account that could not be read", () => {
  const unread = {
    ok: false,
    error: "We could not read your saved Sleeper account right now. Try again in a moment.",
  };
  beforeEach(() => {
    accountReadFails = true;
  });

  it("is not called unsaved, and prices and searches nothing", async () => {
    resolveSleeperViewer.mockResolvedValueOnce(null);
    expect(await priceWaiverBid(BID)).toEqual(unread);
    loadSavedSleeperHandle.mockResolvedValueOnce(null);
    expect(await findAlsoFreeLeagues({ sleeperLeagueId: "123456", playerId: "4046", playerName: "A Player" } as never)).toEqual(unread);
    expect(findFreeAgentLeagues).not.toHaveBeenCalled();
    expectNothingPriced();
  });

  it("does not say the reader has no team when only the name could be compared", async () => {
    resolveSleeperViewer.mockResolvedValueOnce({ username: "stranger", sleeperUserId: null } as never);
    const result = await priceWaiverBid(BID);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("Try again in a moment.") });
    expect(JSON.stringify(result)).not.toContain("team owned by");
    expectNothingPriced();
  });
});
