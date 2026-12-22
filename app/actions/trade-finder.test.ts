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
vi.mock("@/lib/trade-finder-declines", () => ({
  loadDeclinedKeys: vi.fn(),
  loadDeclinedKeysForLeagues: async () => ({}),
  recordDecline: vi.fn(),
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

import { findLeagueTrade, findPortfolioTrade } from "./trade-finder";

beforeEach(() => {
  loadTradeFinderLeague.mockReset();
  loadTradeFinderLeague.mockResolvedValue(null);
  findCrossLeagueTrade.mockReset();
  findCrossLeagueTrade.mockResolvedValue({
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

describe("findPortfolioTrade", () => {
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

  it("grades each league on ffbeacon too", async () => {
    findCrossLeagueTrade.mockResolvedValue({
      suggestions: [{ league: { sleeperLeagueId: "123" } }],
      nextCursor: 1,
      examined: 1,
      remaining: 0,
      unreadable: 0,
    });
    await findPortfolioTrade({
      sleeperLeagueIds: ["123"],
      sleeperUserId: "456",
      source: "fantasycalc",
    });
    expect(loadTradeFinderLeague).toHaveBeenCalledTimes(1);
    expect(loadTradeFinderLeague.mock.calls[0][1]).toMatchObject({
      sourceSlug: "ffbeacon",
    });
  });
});
