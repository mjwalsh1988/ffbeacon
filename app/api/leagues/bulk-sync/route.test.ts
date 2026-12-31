import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  fails: false,
  saved: null as { username: string; sleeperUserId: string } | null,
  enqueue: vi.fn(),
  state: vi.fn(),
  leagues: vi.fn(),
  clear: vi.fn(),
  slot: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }));
vi.mock("@/lib/sleeper-leagues/cached-league-list", () => ({ clearMemberLeagueList: m.clear }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: async () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({}),
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  ensureSleeperUserId: vi.fn(),
  loadSavedSleeperHandle: async (_client: unknown, options?: { onReadFailed: () => void }) => {
    if (m.fails) options?.onReadFailed();
    return m.saved;
  },
}));
vi.mock("@/lib/sleeper", () => ({ currentNflSeason: () => "2026", getSleeperLeaguesOrNull: m.leagues }));
vi.mock("@/lib/league-bulk-sync", () => ({
  BULK_SYNC_COOLDOWN_SECONDS: 1,
  enqueueBulkLeagueSync: m.enqueue,
  loadBulkSyncState: m.state,
}));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: m.slot }));
vi.mock("@/lib/league-sync-wake", () => ({ wakeLeagueSyncWorker: vi.fn() }));

import { GET, POST } from "./route";

const post = async () => {
  const res = await POST(
    new Request("http://test/api/leagues/bulk-sync", { method: "POST", headers: { "x-requested-with": "ff-beacon" } }),
  );
  return { status: res.status, error: ((await res.json()) as { error: string }).error };
};

beforeEach(() => {
  vi.resetAllMocks();
  m.slot.mockResolvedValue(true);
  m.fails = false;
  m.saved = null;
});

describe("Sync all with no saved account to use", () => {
  it("asks for one only when none is saved", async () => {
    expect(await post()).toMatchObject({ status: 400, error: expect.stringContaining("Save your Sleeper username first") });
    m.fails = true;
    expect(await post()).toEqual({
      status: 503,
      error: "We could not read your saved Sleeper account right now. Try again in a moment.",
    });
    expect(m.state).not.toHaveBeenCalled();
    expect(m.enqueue).not.toHaveBeenCalled();
  });
});

describe("Sync all and the league list", () => {
  beforeEach(() => {
    m.saved = { username: "beacon", sleeperUserId: "777" };
    m.state.mockResolvedValue({ canStart: true });
    m.enqueue.mockResolvedValue({ ok: true, queued: 1 });
  });

  it("asks Sleeper itself, clears the shared list, then queues", async () => {
    m.leagues.mockResolvedValue([{ league_id: "1", name: "Home" }]);
    expect((await post()).status).toBe(200);
    expect(m.leagues).toHaveBeenCalledWith("777", "2026");
    expect(m.clear).toHaveBeenCalledWith("777");
    expect(m.enqueue).toHaveBeenCalledWith({}, "u1", [{ sleeperLeagueId: "1", leagueName: "Home" }]);
  });

  it("still queues when the clear fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.leagues.mockResolvedValue([{ league_id: "1", name: "Home" }]);
    m.clear.mockImplementation(() => {
      throw new Error("no store");
    });
    expect((await post()).status).toBe(200);
    expect(m.enqueue).toHaveBeenCalledTimes(1);
  });

  it("never says there are no leagues when Sleeper did not answer", async () => {
    m.leagues.mockResolvedValue(null);
    expect(await post()).toEqual({
      status: 503,
      error: "Sleeper did not answer, so nothing was queued. Try again in a minute.",
    });
    expect(m.clear).not.toHaveBeenCalled();
    m.leagues.mockResolvedValue([]);
    expect(await post()).toEqual({ status: 400, error: "No active leagues found for 2026." });
    expect(m.enqueue).not.toHaveBeenCalled();
  });
});

describe("Sync all pressed over and over", () => {
  beforeEach(() => {
    m.saved = { username: "beacon", sleeperUserId: "777" };
    m.state.mockResolvedValue({ canStart: true });
  });

  it("stops before Sleeper is asked", async () => {
    m.slot.mockResolvedValue(false);
    expect(await post()).toEqual({
      status: 429,
      error: "Too many tries in a row. Wait a minute, then press Sync all again.",
    });
    expect(m.leagues).not.toHaveBeenCalled();
  });

  it("does not blame the member when the limit cannot be read", async () => {
    m.slot.mockImplementation(async (p: { onFailure: () => void }) => {
      p.onFailure();
      return false;
    });
    expect((await post()).status).toBe(503);
    expect(m.leagues).not.toHaveBeenCalled();
  });
});

describe("Sync all progress that cannot be read", () => {
  it("answers a poll with 503, not an idle state", async () => {
    m.state.mockResolvedValue(null);
    expect((await GET()).status).toBe(503);
  });

  it("still queues, and still reports success, with no state to send", async () => {
    m.saved = { username: "beacon", sleeperUserId: "777" };
    m.state.mockResolvedValue(null);
    m.enqueue.mockResolvedValue({ ok: true, queued: 1 });
    m.leagues.mockResolvedValue([{ league_id: "1", name: "Home" }]);
    expect((await post()).status).toBe(200);
    expect(m.enqueue).toHaveBeenCalledTimes(1);
  });
});
