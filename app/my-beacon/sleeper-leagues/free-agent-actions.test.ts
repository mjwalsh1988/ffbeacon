import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ claim: vi.fn(), refresh: vi.fn(), find: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({}),
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: m.claim }));
vi.mock("@/lib/league-on-demand-sync", () => ({ refreshStaleLeagues: m.refresh }));
vi.mock("@/lib/free-agent-finder", () => ({ findFreeAgentLeagues: m.find, MAX_SEARCHED_LEAGUES: 40 }));
vi.mock("@/lib/free-agent-reserve-notice", () => ({ loadReserveNotice: async () => null }));

import { searchFreeAgent } from "./free-agent-actions";

const search = () =>
  searchFreeAgent({ sleeperPlayerId: "4046", sleeperLeagueIds: ["123"], sleeperUserId: null });

beforeEach(() => {
  vi.resetAllMocks();
});

describe("searchFreeAgent", () => {
  it("does nothing once the per-minute limit refuses", async () => {
    m.claim.mockResolvedValue(false);
    expect(await search()).toEqual({
      ok: false,
      error: "We could not run that search just now. Try again in a minute.",
    });
    expect(m.claim).toHaveBeenCalledWith({ bucket: "free_agent_search", max: 20, windowSeconds: 60 });
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("says which leagues were searched on old rosters", async () => {
    m.claim.mockResolvedValue(true);
    m.refresh.mockResolvedValue({
      outdated: [{ name: "Home", lastSyncedAt: null }],
      checkFailed: false,
    });
    const result = await search();
    expect(result).toMatchObject({ ok: true, staleNotice: expect.stringContaining("Home") });
  });
});
