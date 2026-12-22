/**
 * The in-memory list of accounts suspended from league pages.
 *
 * Pinned here: a league view does not cost a database read, the list is read
 * at most once a minute, a list too old is read before it answers, and every
 * failure lets the reader through.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_AGE_MS,
  REFRESH_INTERVAL_MS,
  isAccountSuspended,
  reloadSuspendedAccounts,
  resetSuspendedAccounts,
} from "@/lib/account-tracking/suspension";

const SUSPENDED = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function listFetch(ids: string[]) {
  const fetchMock = vi.fn(
    async (_url: string, _init: RequestInit) =>
      new Response(JSON.stringify(ids.map((user_id) => ({ user_id }))), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** A `defer` that collects tasks, the way after() holds them until the response is out. */
function deferred() {
  const tasks: Array<() => Promise<void>> = [];
  return {
    defer: (task: () => Promise<void>) => {
      tasks.push(task);
    },
    run: async () => {
      for (const task of tasks.splice(0)) await task();
    },
    tasks,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  resetSuspendedAccounts();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("isAccountSuspended", () => {
  it("reads the suspended ids once, with the secret key and a deadline, and answers from them", async () => {
    const fetchMock = listFetch([SUSPENDED]);
    const d = deferred();

    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(true);
    expect(await isAccountSuspended(OTHER, d.defer)).toBe(false);
    expect(await isAccountSuspended(SUSPENDED.toUpperCase(), d.defer)).toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("https://example.supabase.co/rest/v1/account_signup_records?");
    expect(url).toContain("select=user_id");
    expect(url).toContain("suspended_at=not.is.null");
    expect((init.headers as Record<string, string>).apikey).toBe("test-secret");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(d.tasks).toHaveLength(0);
  });

  it("does not read the database on every league view", async () => {
    const fetchMock = listFetch([SUSPENDED]);
    const d = deferred();
    for (let i = 0; i < 500; i += 1) {
      await isAccountSuspended(i % 2 ? SUSPENDED : OTHER, d.defer);
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(d.tasks).toHaveLength(0);
  });

  it("refreshes at most once a minute, behind the response", async () => {
    const fetchMock = listFetch([]);
    const d = deferred();
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(false);

    // Suspended in the database now. Inside the minute nothing is read.
    listFetch([SUSPENDED]);
    vi.advanceTimersByTime(REFRESH_INTERVAL_MS - 1);
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(false);
    expect(d.tasks).toHaveLength(0);

    // After it, the view is answered from the set in hand and the refresh is
    // deferred, so the reader does not wait on it.
    vi.advanceTimersByTime(1);
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(false);
    expect(d.tasks).toHaveLength(1);
    await d.run();
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shares one read between views that arrive together on a fresh instance", async () => {
    const fetchMock = listFetch([SUSPENDED]);
    const d = deferred();
    const answers = await Promise.all([
      isAccountSuspended(SUSPENDED, d.defer),
      isAccountSuspended(SUSPENDED, d.defer),
      isAccountSuspended(OTHER, d.defer),
    ]);
    expect(answers).toEqual([true, true, false]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails open when the first read fails, and does not retry on every view", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("network down");
    });
    vi.stubGlobal("fetch", fetchMock);
    const d = deferred();
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(false);
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // A minute later it tries again, and this time it loads.
    listFetch([SUSPENDED]);
    vi.advanceTimersByTime(REFRESH_INTERVAL_MS);
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(true);
  });

  it("keeps the last known set when a later refresh fails", async () => {
    listFetch([SUSPENDED]);
    const d = deferred();
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(true);

    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    vi.advanceTimersByTime(REFRESH_INTERVAL_MS);
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(true);
    await d.run();
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(true);
    expect(await isAccountSuspended(OTHER, d.defer)).toBe(false);
  });

  it("treats nobody as suspended when the database is not configured", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    const fetchMock = listFetch([SUSPENDED]);
    const d = deferred();
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("has the change at once after an admin reload on this instance", async () => {
    listFetch([]);
    const d = deferred();
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(false);

    listFetch([SUSPENDED]);
    await reloadSuspendedAccounts();
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(true);
    expect(d.tasks).toHaveLength(0);
  });

  it("waits for a fresh read when the list in hand is too old", async () => {
    listFetch([]);
    const d = deferred();
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(false);

    // The instance sat idle. Suspended in the meantime.
    listFetch([SUSPENDED]);
    vi.advanceTimersByTime(MAX_AGE_MS);
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(true);
    expect(d.tasks).toHaveLength(0);

    // Lifted in the meantime: not refused even once.
    listFetch([]);
    vi.advanceTimersByTime(MAX_AGE_MS);
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(false);
  });

  it("answers from the loaded list when the refresh cannot be deferred", async () => {
    listFetch([SUSPENDED]);
    const d = deferred();
    expect(await isAccountSuspended(SUSPENDED, d.defer)).toBe(true);
    vi.advanceTimersByTime(REFRESH_INTERVAL_MS);
    const broken = () => {
      throw new Error("no request scope");
    };
    expect(await isAccountSuspended(SUSPENDED, broken)).toBe(true);
  });
});
