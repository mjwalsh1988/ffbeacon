/** The shared 15 minute league list: what is stored, what is not, and for whom. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SleeperLeague } from "@/lib/sleeper";

type Stored = { body: string; at: number; tags: string[] };
type Options = { revalidate: number; tags: string[] };

const h = vi.hoisted(() => ({
  sleeper: vi.fn(),
  store: new Map<string, unknown>(),
  background: [] as Promise<unknown>[],
  mode: "next" as "next" | "missing" | "broken",
}));

// Behaves as Next 15.5 does: nothing is stored when the loader throws, and an
// expired entry is handed back once while a refresh runs behind it.
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, keyParts: string[], options: Options) => async () => {
    if (h.mode === "missing") throw new Error("Invariant: incrementalCache missing in unstable_cache");
    if (h.mode === "broken") throw new Error("cache is down");
    const key = keyParts.join("|");
    const save = (value: unknown) =>
      void h.store.set(key, { body: JSON.stringify(value), at: Date.now(), tags: options.tags });
    const held = h.store.get(key) as Stored | undefined;
    if (held) {
      if (Date.now() - held.at > options.revalidate * 1000) {
        h.background.push(fn().then(save, () => {}));
      }
      return JSON.parse(held.body);
    }
    const value = await fn();
    save(value);
    return value;
  },
  revalidateTag: (tag: string) => {
    for (const [key, held] of h.store) if ((held as Stored).tags.includes(tag)) h.store.delete(key);
  },
}));
vi.mock("@/lib/sleeper", () => ({ getSleeperLeaguesOrNull: h.sleeper }));

import { clearMemberLeagueList, getMemberLeagueListOrNull as read } from "./cached-league-list";

const list = (...ids: string[]) =>
  ids.map((league_id) => ({ league_id, name: league_id }) as SleeperLeague);
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
  h.store.clear();
  h.background = [];
  h.mode = "next";
  h.sleeper.mockReset().mockResolvedValue(list("1"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("getMemberLeagueListOrNull", () => {
  it("asks Sleeper once in 15 minutes", async () => {
    expect(await read("7", "2026")).toEqual(list("1"));
    vi.advanceTimersByTime(14 * MINUTE);
    expect(await read("7", "2026")).toEqual(list("1"));
    expect(h.sleeper).toHaveBeenCalledTimes(1);
    expect(h.sleeper).toHaveBeenCalledWith("7", "2026");
  });

  it("gives the fresh list, not the expired one, for one request", async () => {
    await read("7", "2026");
    vi.advanceTimersByTime(16 * MINUTE);
    h.sleeper.mockClear().mockResolvedValue(list("1", "2"));
    expect(await read("7", "2026")).toEqual(list("1", "2"));
    await Promise.all(h.background);
    expect(h.sleeper).toHaveBeenCalledTimes(1);
    // The refresh was stored, so the next read is free.
    expect(await read("7", "2026")).toEqual(list("1", "2"));
    expect(h.sleeper).toHaveBeenCalledTimes(1);
  });

  it("answers null when the refresh of an expired list fails", async () => {
    await read("7", "2026");
    vi.advanceTimersByTime(16 * MINUTE);
    h.sleeper.mockResolvedValue(null);
    expect(await read("7", "2026")).toBeNull();
  });

  it("does not store a failure", async () => {
    h.sleeper.mockResolvedValueOnce(null);
    expect(await read("7", "2026")).toBeNull();
    expect(h.store.size).toBe(0);
    expect(await read("7", "2026")).toEqual(list("1"));
    expect(h.sleeper).toHaveBeenCalledTimes(2);
  });

  it("treats a request that threw as a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.sleeper.mockRejectedValueOnce(new Error("down"));
    expect(await read("7", "2026")).toBeNull();
    expect(h.store.size).toBe(0);
  });

  it("serves an empty list as [] without storing it", async () => {
    h.sleeper.mockResolvedValueOnce([]);
    expect(await read("7", "2026")).toEqual([]);
    expect(h.store.size).toBe(0);
    expect(await read("7", "2026")).toEqual(list("1"));
  });

  it("keeps each account and each season apart", async () => {
    h.sleeper.mockImplementation(async (user: string, season: string) => list(`${user}-${season}`));
    for (let pass = 0; pass < 2; pass += 1) {
      expect(await read("7", "2026")).toEqual(list("7-2026"));
      expect(await read("8", "2026")).toEqual(list("8-2026"));
      expect(await read("7", "2025")).toEqual(list("7-2025"));
    }
    expect(h.sleeper).toHaveBeenCalledTimes(3);
  });

  it("stores only seasons from 2017 to next year", async () => {
    for (const season of ["2016", "2028", "9999", "20", "abcd"]) {
      await read("7", season);
      await read("7", season);
    }
    expect(h.store.size).toBe(0);
    expect(h.sleeper).toHaveBeenCalledTimes(10);
    await read("7", "2017");
    await read("7", "2027");
    expect(h.store.size).toBe(2);
  });

  it("serves a list too large to store", async () => {
    const huge = [{ league_id: "1", name: "x".repeat(1_600_000) }];
    h.sleeper.mockResolvedValue(huge);
    expect(await read("7", "2026")).toEqual(huge);
    expect(h.sleeper).toHaveBeenCalledTimes(1);
    expect(h.store.size).toBe(0);
  });

  it("shares one request between reads that arrive together", async () => {
    await Promise.all([read("7", "2026"), read("7", "2026"), read("7", "2026")]);
    expect(h.sleeper).toHaveBeenCalledTimes(1);
  });

  it("asks Sleeper directly where there is no Next cache", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    h.mode = "missing";
    expect(await read("7", "2026")).toEqual(list("1"));
    expect(error).not.toHaveBeenCalled();
    h.mode = "broken";
    expect(await read("7", "2026")).toEqual(list("1"));
    expect(error).toHaveBeenCalledTimes(1);
    expect(h.sleeper).toHaveBeenCalledTimes(2);
  });
});

describe("league chat", () => {
  const chatty = [{ league_id: "1", name: "1", last_author_id: "9", last_message_time: 1 }];

  it("is stripped from a fetched, an uncached and a handed list", async () => {
    h.sleeper.mockResolvedValue(chatty);
    expect(await read("7", "2026")).toEqual(list("1"));
    expect(await read("7", "1999")).toEqual(list("1"));
    clearMemberLeagueList("8", { season: "2026", answer: chatty as unknown as SleeperLeague[] });
    expect(await read("8", "2026")).toEqual(list("1"));
    expect(JSON.stringify([...h.store.values()])).not.toContain("last_");
  });
});

describe("clearMemberLeagueList", () => {
  it("forgets every season for that account and no other", async () => {
    await read("7", "2026");
    await read("7", "2025");
    await read("77", "2026");
    clearMemberLeagueList("7");
    h.sleeper.mockClear();
    await read("77", "2026");
    expect(h.sleeper).not.toHaveBeenCalled();
    await read("7", "2026");
    await read("7", "2025");
    expect(h.sleeper).toHaveBeenCalledTimes(2);
  });

  it("does not let a request from before the clear answer a read after it", async () => {
    let finishOld!: (value: unknown) => void;
    h.sleeper.mockReturnValueOnce(new Promise((resolve) => (finishOld = resolve)));
    const before = read("7", "2026");
    h.sleeper.mockResolvedValue(list("new"));
    vi.advanceTimersByTime(10);
    clearMemberLeagueList("7");
    expect(await read("7", "2026")).toEqual(list("new"));
    // Neither handed back nor stored over the newer list.
    finishOld(list("old"));
    expect(await before).toEqual(list("new"));
    expect(await read("7", "2026")).toEqual(list("new"));
  });

  it("uses and stores the answer it is handed, with no second request", async () => {
    clearMemberLeagueList("7", { season: "2026", answer: list("fresh") });
    expect(await read("7", "2026")).toEqual(list("fresh"));
    expect(h.store.size).toBe(1);
    vi.advanceTimersByTime(MINUTE);
    expect(await read("7", "2026")).toEqual(list("fresh"));
    expect(h.sleeper).not.toHaveBeenCalled();
    // It was for that season and that account only.
    await read("7", "2025");
    await read("8", "2026");
    expect(h.sleeper).toHaveBeenCalledTimes(2);
  });

  it("serves an empty answer it is handed for a few seconds, and never stores it", async () => {
    clearMemberLeagueList("7", { season: "2026", answer: [] });
    expect(await read("7", "2026")).toEqual([]);
    expect(h.store.size).toBe(0);
    expect(h.sleeper).not.toHaveBeenCalled();
    vi.advanceTimersByTime(6_000);
    expect(await read("7", "2026")).toEqual(list("1"));
  });

  it("drops a handed answer at the next clear", async () => {
    clearMemberLeagueList("7", { season: "2026", answer: list("fresh") });
    clearMemberLeagueList("7");
    expect(await read("7", "2026")).toEqual(list("1"));
  });
});
