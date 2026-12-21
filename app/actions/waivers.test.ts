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

vi.mock("server-only", () => ({}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderId: () => leagueReaderId() }));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: (params: unknown) => claimRateLimitSlot(params),
}));
vi.mock("@/lib/site-layout/settings", () => ({ loadSiteLayout: () => loadSiteLayout() }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveSleeperViewer: () => resolveSleeperViewer(),
}));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadViewerCandidates: () => loadViewerCandidates(),
}));
vi.mock("@/lib/faab/settings", () => ({
  loadFaabSettings: async () => ({ userDefaults: { defaultNeed: "medium" } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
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

import { loadWaiverFreeAgents, priceWaiverBid } from "./waivers";

const BID = { sleeperLeagueId: "123456", playerId: "4046", sourceSlug: "ffbeacon" };
const LIST = { sleeperLeagueId: "123456", formatSlug: "redraft-1qb-ppr", sourceSlug: "ffbeacon" };

function expectNothingPriced() {
  expect(runLeagueBid).not.toHaveBeenCalled();
  expect(fetchLeagueFreeAgents).not.toHaveBeenCalled();
}

beforeEach(() => {
  calls.length = 0;
  vi.clearAllMocks();
  leagueRow = { id: "row-1", metadata: { settings: { waiver_type: 2, waiver_budget: 100 } } };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("priceWaiverBid", () => {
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
