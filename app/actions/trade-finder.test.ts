import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Owner rule 2026-12-21: Trade Ideas prices on FF Beacon values whatever
 * `source` the caller posts. Each action must hand the loader "ffbeacon".
 */

const loadTradeFinderLeague = vi.fn();
const findCrossLeagueTrade = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderId: async () => "u1" }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: async () => true }));
vi.mock("@/lib/trade-finder/engine", () => ({ findTrades: vi.fn() }));
vi.mock("@/lib/trade-finder-data", () => ({
  loadTradeFinderLeague: (...args: unknown[]) => loadTradeFinderLeague(...args),
}));
vi.mock("@/lib/league-on-demand-sync", () => ({ refreshStaleLeagues: vi.fn() }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveSleeperViewer: async () => null,
}));
vi.mock("@/lib/trade-finder-tendency-context", () => ({
  loadTendencyContext: vi.fn(),
}));
vi.mock("@/lib/trade-finder-cross-league", () => ({
  MAX_CROSS_LEAGUES: 4,
  findCrossLeagueTrade: (...args: unknown[]) => findCrossLeagueTrade(...args),
}));
const loadDeclinedKeysForLeagues = vi.fn();
vi.mock("@/lib/trade-finder-declines", () => ({
  readDeclinedKeys: vi.fn(),
  loadDeclinedKeysForLeagues: (...args: unknown[]) => loadDeclinedKeysForLeagues(...args),
  recordDecline: vi.fn(),
}));
const savedDealLimits = vi.fn();
vi.mock("@/lib/league-blueprint/choices-store", () => ({
  savedDealLimits: (...args: unknown[]) => savedDealLimits(...args),
}));
vi.mock("@/lib/trade-finder-grade", () => ({ gradeSuggestions: vi.fn() }));
vi.mock("@/lib/trade-finder-saves", () => ({
  loadSavedKeys: async () => [],
  loadSavedTrades: vi.fn(),
  removeSavedTrade: vi.fn(),
  saveTrade: vi.fn(),
}));
vi.mock("@/lib/signal-check/settings", () => ({
  loadSignalCheckSettings: async () => ({ qualityEnabled: false }),
}));

import { findLeagueTrade, findPortfolioTrade, listSavedSuggestions } from "./trade-finder";
import { loadSavedTrades } from "@/lib/trade-finder-saves";

beforeEach(() => {
  loadDeclinedKeysForLeagues.mockReset();
  loadDeclinedKeysForLeagues.mockResolvedValue(new Map());
  savedDealLimits.mockReset();
  savedDealLimits.mockResolvedValue(null);
  loadTradeFinderLeague.mockReset();
  loadTradeFinderLeague.mockResolvedValue(null);
  findCrossLeagueTrade.mockReset();
  findCrossLeagueTrade.mockResolvedValue({
    sleeperLeagues: new Map(),
    suggestions: [],
    nextCursor: 0,
    examined: 0,
    remaining: 0,
    unreadable: 0,
  });
});

describe("findLeagueTrade", () => {
  it("loads the league on ffbeacon when the request names another source", async () => {
    await findLeagueTrade({ sleeperLeagueId: "123", source: "fantasycalc" });
    expect(loadTradeFinderLeague).toHaveBeenCalledTimes(1);
    expect(loadTradeFinderLeague.mock.calls[0][1]).toMatchObject({
      sourceSlug: "ffbeacon",
    });
  });
});

describe("findLeagueTrade, closed season", () => {
  it("runs no search and says why", async () => {
    loadTradeFinderLeague.mockResolvedValue({
      myRosterId: 1,
      teams: [],
      seasonGate: { state: "season-over" },
    });
    const { findTrades } = await import("@/lib/trade-finder/engine");
    const result = await findLeagueTrade({ sleeperLeagueId: "123", sourceSlug: null } as never);
    expect(result).toEqual({
      ok: false,
      error: "There are no games left for a trade to help with in this league.",
    });
    expect(findTrades).not.toHaveBeenCalled();
  });
});

describe("findLeagueTrade, saved choices", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";
  const limits = { neverGiveIds: new Set([A]), neverGetPlayerIds: new Set([B]) };
  const search = async (over: object = {}, passes: () => Promise<string[]> = async () => ["passed on the game plan"]) => {
    loadTradeFinderLeague.mockResolvedValue({
      myRosterId: 1,
      teams: [
        { rosterId: 1, players: [{ playerId: A, name: "Kept Player" }] },
        { rosterId: 2, players: [{ playerId: B, name: "Unwanted Player" }] },
      ],
      startingSlots: [],
      isDynasty: true,
      allowPicks: true,
      sleeperLeague: {},
      seasonGate: null,
    });
    const { findTrades } = await import("@/lib/trade-finder/engine");
    const { loadTendencyContext } = await import("@/lib/trade-finder-tendency-context");
    const { readDeclinedKeys } = await import("@/lib/trade-finder-declines");
    const { gradeSuggestions } = await import("@/lib/trade-finder-grade");
    vi.mocked(loadTendencyContext).mockResolvedValue({} as never);
    vi.mocked(readDeclinedKeys).mockImplementation(passes);
    vi.mocked(gradeSuggestions).mockResolvedValue([]);
    vi.mocked(findTrades).mockReset();
    vi.mocked(findTrades).mockReturnValue({ suggestions: [], consideredTeams: 1, lineupUnavailable: false, notice: null });
    const result = await findLeagueTrade({ sleeperLeagueId: "123", ...over } as never);
    return { result, input: vi.mocked(findTrades).mock.calls[0]?.[0] };
  };

  it("belong to the team the page is showing, and the answer says they were used", async () => {
    savedDealLimits.mockResolvedValue(limits);
    const { result } = await search({ rosterId: 5 });
    expect(loadTradeFinderLeague.mock.calls[0][1]).toMatchObject({ identity: { rosterId: 5 } });
    expect(result).toMatchObject({ ok: true, meta: { limited: true } });
  });

  it("adds nothing to the search when there are none", async () => {
    const { result, input } = await search();
    expect(result).toMatchObject({ ok: true, meta: { limited: false } });
    expect(input).not.toHaveProperty("limits");
  });

  it("are enforced under this search's own filters, with the shared passes", async () => {
    savedDealLimits.mockResolvedValue(limits);
    const { input } = await search({ wantPositions: ["TE"] });
    expect(input).toMatchObject({ limits, wantPositions: ["TE"] });
    expect(input?.excludeKeys).toContain("passed on the game plan");
  });

  it("are left out only on the standard view", async () => {
    savedDealLimits.mockResolvedValue(limits);
    expect((await search({ standardPlan: true })).input).not.toHaveProperty("limits");
    expect((await search({ standardPlan: "yes" })).input).toHaveProperty("limits");
  });

  it("refuse a search that names a player they rule out", async () => {
    savedDealLimits.mockResolvedValue(limits);
    const kept = await search({ offerPlayerIds: [A] });
    expect(kept.result).toMatchObject({ ok: false, error: expect.stringContaining("Kept Player is on your list") });
    const unwanted = await search({ targetPlayerIds: [B] });
    expect(unwanted.result).toMatchObject({ ok: false, error: expect.stringContaining("Unwanted Player is on your list") });
    expect(unwanted.input).toBeUndefined();
  });

  it("refuse a search that names a player on a team left out", async () => {
    savedDealLimits.mockResolvedValue({ skipRosterIds: new Set([2]) });
    const { result, input } = await search({ targetPlayerIds: [B] });
    expect(result).toEqual({
      ok: false,
      error: "Unwanted Player is on a team you left out. Remove that team from your list to search for a deal.",
    });
    expect(input).toBeUndefined();
    expect((await search({ targetPlayerIds: [B], standardPlan: true })).result.ok).toBe(true);
  });

  it("stop the search when the passes cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result, input } = await search({}, async () => {
      throw new Error("down");
    });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("you passed on could not be read") });
    expect(input).toBeUndefined();
  });

  it("stop the search when they cannot be read", async () => {
    savedDealLimits.mockRejectedValue(new Error("down"));
    const { result, input } = await search();
    expect(result.ok).toBe(false);
    expect(input).toBeUndefined();
  });
});

describe("findPortfolioTrade", () => {
  it("searches nothing when the passes cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    loadDeclinedKeysForLeagues.mockRejectedValue(new Error("down"));
    expect((await findPortfolioTrade({ sleeperLeagueIds: ["123"], sleeperUserId: "456" })).ok).toBe(false);
    expect(findCrossLeagueTrade).not.toHaveBeenCalled();
  });

  it("names the leagues whose saved choices could not be read", async () => {
    const choicesUnread = [{ sleeperLeagueId: "123", name: "Home" }];
    findCrossLeagueTrade.mockResolvedValue({ sleeperLeagues: new Map(), suggestions: [], nextCursor: 0, examined: 1, remaining: 0, unreadable: 1, customized: [], choicesUnread });
    expect(await findPortfolioTrade({ sleeperLeagueIds: ["123"], sleeperUserId: "456" })).toMatchObject({ ok: true, choicesUnread });
  });

  it("walks the portfolio on ffbeacon when the request names another source", async () => {
    await findPortfolioTrade({
      sleeperLeagueIds: ["123"],
      sleeperUserId: "456",
      source: "fantasycalc",
    });
    expect(findCrossLeagueTrade).toHaveBeenCalledTimes(1);
    expect(findCrossLeagueTrade.mock.calls[0][1]).toMatchObject({
      sourceSlug: "ffbeacon",
    });
  });

  it("grades every league from the walk's own load, at the same time, and keeps that load on the server", async () => {
    const { gradeSuggestions } = await import("@/lib/trade-finder-grade");
    const one = { league_id: "123", secret: "one" };
    const two = { league_id: "456", secret: "two" };
    const deal = (key: string, sleeperLeagueId: string) => ({ key, league: { sleeperLeagueId } });
    findCrossLeagueTrade.mockResolvedValue({
      sleeperLeagues: new Map([["123", one], ["456", two]]),
      suggestions: [deal("a", "123"), deal("b", "456"), deal("c", "123")],
      nextCursor: 1,
      examined: 2,
      remaining: 0,
      unreadable: 0,
    });
    // The first league's grade waits for the second to start: one after another
    // would never finish.
    let secondStarted = () => {};
    const started = new Promise<void>((resolve) => (secondStarted = resolve));
    vi.mocked(gradeSuggestions).mockReset();
    vi.mocked(gradeSuggestions).mockImplementation((async (
      _admin: unknown,
      league: { league_id: string },
      deals: { key: string }[],
    ) => {
      if (league.league_id === "456") secondStarted();
      else await started;
      return deals.map((d) => ({ verdict: d.key }));
    }) as never);

    const result = await findPortfolioTrade({
      sleeperLeagueIds: ["123", "456"],
      sleeperUserId: "456",
      source: "fantasycalc",
    });
    expect(loadTradeFinderLeague).not.toHaveBeenCalled();
    expect(vi.mocked(gradeSuggestions).mock.calls.map((c) => c[1])).toEqual([one, two]);
    expect(result).toMatchObject({
      ok: true,
      grades: [{ verdict: "a" }, { verdict: "b" }, { verdict: "c" }],
    });
    expect(result).not.toHaveProperty("sleeperLeagues");
    expect(JSON.stringify(result)).not.toContain("secret");
  });
});

describe("listSavedSuggestions", () => {
  it("answers a failed read as an error, never as an empty list", async () => {
    vi.mocked(loadSavedTrades).mockResolvedValueOnce(null);
    expect(await listSavedSuggestions()).toEqual({
      ok: false,
      error: "Your saved trades could not be loaded. Press Saved to try again.",
    });
  });

  it("passes on how many bookmarks could not be read", async () => {
    vi.mocked(loadSavedTrades).mockResolvedValueOnce({ saved: [], skipped: 2 });
    expect(await listSavedSuggestions()).toEqual({ ok: true, saved: [], skipped: 2 });
  });
});
