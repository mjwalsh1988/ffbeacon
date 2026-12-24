import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ fails: false, enqueue: vi.fn(), state: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: async () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({}),
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  ensureSleeperUserId: vi.fn(),
  loadSavedSleeperHandle: async (_client: unknown, options?: { onReadFailed: () => void }) => {
    if (m.fails) options?.onReadFailed();
    return null;
  },
}));
vi.mock("@/lib/sleeper", () => ({ currentNflSeason: () => "2026", getSleeperLeagues: vi.fn() }));
vi.mock("@/lib/league-bulk-sync", () => ({
  BULK_SYNC_COOLDOWN_SECONDS: 1,
  enqueueBulkLeagueSync: m.enqueue,
  loadBulkSyncState: m.state,
}));
vi.mock("@/lib/league-sync-wake", () => ({ wakeLeagueSyncWorker: vi.fn() }));

import { POST } from "./route";

const post = async () => {
  const res = await POST(
    new Request("http://test/api/leagues/bulk-sync", { method: "POST", headers: { "x-requested-with": "ff-beacon" } }),
  );
  return { status: res.status, error: ((await res.json()) as { error: string }).error };
};

beforeEach(() => {
  m.fails = false;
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
