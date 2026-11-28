/**
 * The per-account league view counter.
 *
 * Pinned here: a burst of views becomes one database call and never one per
 * view, the buffer is bounded, and the recorder can never throw or hang.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FLUSH_INTERVAL_MS,
  MAX_BUFFERED_ACCOUNTS,
  MAX_LEAGUES_PER_ACCOUNT,
  flushAccountLeagueActivity,
  recordAccountLeagueActivity,
  resetAccountLeagueActivityBuffer,
} from "@/lib/account-tracking/league-activity";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";

function userId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

function okFetch() {
  const fetchMock = vi.fn(
    async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function batchOf(fetchMock: ReturnType<typeof okFetch>, call: number) {
  return JSON.parse(String(fetchMock.mock.calls[call][1].body)).p_batch as Array<{
    user_id: string;
    views: number;
    refusals: number;
    league_ids: string[];
  }>;
}

/** What every write after the first added up to, per account. */
function totalsAfterFirst(fetchMock: ReturnType<typeof okFetch>) {
  const totals: Record<string, { views: number; refusals: number; leagueIds: string[] }> = {};
  for (let call = 1; call < fetchMock.mock.calls.length; call += 1) {
    for (const entry of batchOf(fetchMock, call)) {
      const held = (totals[entry.user_id] ??= { views: 0, refusals: 0, leagueIds: [] });
      held.views += entry.views;
      held.refusals += entry.refusals;
      for (const id of entry.league_ids) if (!held.leagueIds.includes(id)) held.leagueIds.push(id);
    }
  }
  for (const held of Object.values(totals)) held.leagueIds.sort();
  return totals;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  resetAccountLeagueActivityBuffer();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("recordAccountLeagueActivity", () => {
  it("writes the first view after a quiet spell at once, to the batch function", async () => {
    const fetchMock = okFetch();
    await recordAccountLeagueActivity({ userId: USER_A, sleeperLeagueId: "42", refused: false });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://example.supabase.co/rest/v1/rpc/add_account_league_activity");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.apikey).toBe("test-secret");
    expect(headers.authorization).toBe("Bearer test-secret");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(batchOf(fetchMock, 0)).toEqual([
      { user_id: USER_A, views: 1, refusals: 0, league_ids: ["42"] },
    ]);
  });

  it("turns a burst into one call that carries every account's totals", async () => {
    const fetchMock = okFetch();
    await recordAccountLeagueActivity({ userId: USER_A, sleeperLeagueId: "42", refused: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 300 views inside the interval: nothing is written.
    for (let i = 0; i < 200; i += 1) {
      await recordAccountLeagueActivity({
        userId: USER_A,
        sleeperLeagueId: String(100 + (i % 3)),
        refused: i % 50 === 0,
      });
    }
    for (let i = 0; i < 100; i += 1) {
      await recordAccountLeagueActivity({ userId: USER_B, sleeperLeagueId: "7", refused: false });
    }
    // 300 views became a handful of writes, not 300: one account piling up a
    // burst is written every so often while it happens, and never per view.
    const duringBurst = fetchMock.mock.calls.length;
    expect(duringBurst).toBeGreaterThan(1);
    expect(duringBurst).toBeLessThanOrEqual(15);

    // The next view after the interval writes whatever is left.
    vi.advanceTimersByTime(FLUSH_INTERVAL_MS);
    await recordAccountLeagueActivity({ userId: USER_B, sleeperLeagueId: "8", refused: true });
    const afterInterval = fetchMock.mock.calls.length;
    expect(afterInterval).toBe(duringBurst + 1);

    // Nothing was dropped and nothing was counted twice.
    expect(totalsAfterFirst(fetchMock)).toEqual({
      [USER_A]: { views: 200, refusals: 4, leagueIds: ["100", "101", "102"] },
      [USER_B]: { views: 101, refusals: 1, leagueIds: ["7", "8"] },
    });

    // And the buffer is empty afterwards.
    await flushAccountLeagueActivity();
    expect(fetchMock).toHaveBeenCalledTimes(afterInterval);
  });

  it("does not write again inside the interval", async () => {
    const fetchMock = okFetch();
    await recordAccountLeagueActivity({ userId: USER_A, sleeperLeagueId: "1", refused: false });
    vi.advanceTimersByTime(FLUSH_INTERVAL_MS - 1);
    await recordAccountLeagueActivity({ userId: USER_A, sleeperLeagueId: "1", refused: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("holds a bounded number of accounts between writes", async () => {
    const fetchMock = okFetch();
    await recordAccountLeagueActivity({ userId: userId(0), sleeperLeagueId: "1", refused: false });
    for (let i = 1; i <= MAX_BUFFERED_ACCOUNTS + 250; i += 1) {
      await recordAccountLeagueActivity({ userId: userId(i), sleeperLeagueId: "1", refused: false });
    }
    // An account already held is still counted when the buffer is full.
    await recordAccountLeagueActivity({ userId: userId(1), sleeperLeagueId: "2", refused: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await flushAccountLeagueActivity();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const batch = batchOf(fetchMock, 1);
    expect(batch).toHaveLength(MAX_BUFFERED_ACCOUNTS);
    expect(batch[0]).toEqual({ user_id: userId(1), views: 2, refusals: 1, league_ids: ["1", "2"] });
  });

  it("holds a bounded number of league ids per account and keeps counting views", async () => {
    const fetchMock = okFetch();
    await recordAccountLeagueActivity({ userId: USER_B, sleeperLeagueId: "1", refused: false });
    for (let i = 0; i < MAX_LEAGUES_PER_ACCOUNT + 40; i += 1) {
      await recordAccountLeagueActivity({
        userId: USER_A,
        sleeperLeagueId: String(1000 + i),
        refused: false,
      });
    }
    await flushAccountLeagueActivity();
    // Every view is counted across the writes, and no single write carries
    // more league ids than the bound.
    expect(totalsAfterFirst(fetchMock)[USER_A].views).toBe(MAX_LEAGUES_PER_ACCOUNT + 40);
    for (let call = 1; call < fetchMock.mock.calls.length; call += 1) {
      for (const entry of batchOf(fetchMock, call)) {
        expect(entry.league_ids.length).toBeLessThanOrEqual(MAX_LEAGUES_PER_ACCOUNT);
      }
    }
  });

  it("counts the view but drops a league id that is not a plain number", async () => {
    const fetchMock = okFetch();
    await recordAccountLeagueActivity({
      userId: USER_A,
      sleeperLeagueId: "42; drop table",
      refused: false,
    });
    expect(batchOf(fetchMock, 0)).toEqual([
      { user_id: USER_A, views: 1, refusals: 0, league_ids: [] },
    ]);
  });

  it("ignores something that is not an account id", async () => {
    const fetchMock = okFetch();
    await recordAccountLeagueActivity({ userId: "not-a-uuid", sleeperLeagueId: "1", refused: false });
    await recordAccountLeagueActivity({
      userId: undefined as unknown as string,
      sleeperLeagueId: "1",
      refused: false,
    });
    await flushAccountLeagueActivity();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws when the network is down, the answer is an error, or the write times out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    await expect(
      recordAccountLeagueActivity({ userId: USER_A, sleeperLeagueId: "1", refused: false }),
    ).resolves.toBeUndefined();

    resetAccountLeagueActivityBuffer();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    await expect(
      recordAccountLeagueActivity({ userId: USER_A, sleeperLeagueId: "1", refused: true }),
    ).resolves.toBeUndefined();

    resetAccountLeagueActivityBuffer();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      }),
    );
    await expect(
      recordAccountLeagueActivity({ userId: USER_A, sleeperLeagueId: "1", refused: false }),
    ).resolves.toBeUndefined();
    await expect(flushAccountLeagueActivity()).resolves.toBeUndefined();
  });

  it("does nothing, and does not throw, when the database is not configured", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    const fetchMock = okFetch();
    await expect(
      recordAccountLeagueActivity({ userId: USER_A, sleeperLeagueId: "1", refused: false }),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
