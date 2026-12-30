import { beforeEach, describe, expect, it, vi } from "vitest";

const sleeper = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("server-only", () => ({}));
const cache = vi.hoisted(() => ({ keys: [] as string[] }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => unknown, key: string[]) => {
    cache.keys.push(key.join("|"));
    return fn;
  },
}));
vi.mock("@/lib/sleeper", () => ({ getSleeperMatchups: sleeper.get }));

import { loadLiveLineups } from "./live-lineups";

const NOW = Date.parse("2026-12-27T20:00:00Z");
const MINUTE = 60_000;

function load(rows: object[], latestKickoffMs: number, nowMs = NOW) {
  const query = {
    select: () => query,
    eq: () => query,
    then: (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null }),
  };
  return loadLiveLineups({ from: () => query } as never, {
    leagueRowId: "l",
    sleeperLeagueId: "1",
    season: 2026,
    week: 16,
    latestKickoffMs,
    nowMs,
  });
}
const stored = (agoMinutes: number, isFinal = false) => ({
  sleeper_roster_id: 1,
  starter_ids: ["stored"],
  is_final: isFinal,
  synced_at: new Date(NOW - agoMinutes * MINUTE).toISOString(),
});
const startersOf = (rows: Awaited<ReturnType<typeof load>>) => rows?.[0].starter_ids;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  sleeper.get.mockResolvedValue([{ roster_id: 1, matchup_id: 2, points: 5, starters: ["fresh", "0"], players: [] }]);
});

describe("which copy of the lineups is used once games begin", () => {
  it("asks Sleeper when the stored copy is from before the latest kickoff", async () => {
    expect(startersOf(await load([stored(3)], NOW - 2 * MINUTE))).toEqual(["fresh", "0"]);
  });

  it("never finds an answer from an earlier minute or kickoff", async () => {
    cache.keys.length = 0;
    await load([], NOW - 5 * MINUTE);
    await load([], NOW - 5 * MINUTE, NOW + MINUTE);
    await load([], NOW - MINUTE);
    expect(new Set(cache.keys).size).toBe(3);
  });

  it("uses a stored copy from just now, or from after the games ended", async () => {
    expect(startersOf(await load([stored(3)], NOW - 60 * MINUTE))).toEqual(["stored"]);
    expect(startersOf(await load([stored(30)], NOW - 300 * MINUTE))).toEqual(["stored"]);
    expect(startersOf(await load([stored(900, true)], NOW - MINUTE))).toEqual(["stored"]);
    expect(sleeper.get).not.toHaveBeenCalled();
  });

  it("shows the commissioner's override, rounded", async () => {
    sleeper.get.mockResolvedValue([
      { roster_id: 1, matchup_id: 2, points: 5, custom_points: 88.41000366210938 },
    ]);
    expect((await load([], NOW - 60 * MINUTE))?.[0].points).toBe(88.41);
  });

  it("falls back to a stored copy only when it is from after the kickoff", async () => {
    sleeper.get.mockResolvedValue(null);
    expect(startersOf(await load([stored(30)], NOW - 60 * MINUTE))).toEqual(["stored"]);
    expect(await load([stored(90)], NOW - 60 * MINUTE)).toBeNull();
    expect(await load([], NOW - 60 * MINUTE)).toBeNull();
  });
});
