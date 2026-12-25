import { describe, it, expect, vi, beforeEach } from "vitest";

const getSleeperMatchups = vi.fn();
vi.mock("@/lib/sleeper", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sleeper")>();
  return { ...actual, getSleeperMatchups: (...args: unknown[]) => getSleeperMatchups(...args) };
});

import {
  MAX_MATCHUP_WEEK,
  matchupSlateIsSettled,
  normalizeIdList,
  playedWeekIsMissing,
  resolveCurrentWeek,
  syncLeagueMatchups,
  weeksToFetch,
  type StoredWeekState,
} from "./league-matchups";

describe("normalizeIdList", () => {
  it("keeps Sleeper's empty-slot placeholder", () => {
    expect(normalizeIdList(["11", "0", "22"])).toEqual(["11", "0", "22"]);
  });

  it("turns a non-string into an empty string instead of removing it", () => {
    expect(normalizeIdList(["11", 22, null, undefined, { id: 3 }])).toEqual([
      "11",
      "",
      "",
      "",
      "",
    ]);
  });

  it("returns an empty array for anything that is not an array", () => {
    expect(normalizeIdList(null)).toEqual([]);
    expect(normalizeIdList(undefined)).toEqual([]);
    expect(normalizeIdList("11,22")).toEqual([]);
    expect(normalizeIdList({ 0: "11" })).toEqual([]);
  });

  it("returns exactly as many entries as it was given", () => {
    for (const input of [[], ["11"], ["11", "0"], ["0", "0", "0", "44"]]) {
      expect(normalizeIdList(input)).toHaveLength(input.length);
    }
  });

  /**
   * GUARD. This is not a duplicate of the first test, it is the reason the
   * first test is allowed to be that boring.
   *
   * `starters` is POSITIONAL: index i is the i-th startable slot of the
   * league's roster_positions, and "0" means the manager left that slot empty.
   * A `.filter(validPlayerId)` here looks like harmless cleanup and it is not:
   * removing the placeholder shifts every player below it up one slot, so the
   * Schedule page renders a lineup nobody set. The array is stored verbatim and
   * every reader filters at read time.
   *
   * If this assertion fails, someone reintroduced the filter. Do not fix the
   * test. Fix the filter, and read lib/league-schedule/lineups.ts on the way.
   */
  it("must not shorten the array: the length IS the slot alignment", () => {
    expect(normalizeIdList(["1", "0", "2"])).toHaveLength(3);
    expect(normalizeIdList(["1", "0", "2"])[2]).toBe("2");
  });
});

describe("weeksToFetch", () => {
  const state = (
    week: number,
    settled: boolean,
    scored: boolean,
  ): StoredWeekState => ({ week, settled, scored });

  it("asks for the whole season when nothing is stored", () => {
    expect(weeksToFetch([], 5, false)).toHaveLength(18);
  });

  it("asks for the whole season on force, however much is stored", () => {
    const stored = Array.from({ length: 18 }, (_, i) => state(i + 1, true, true));
    expect(weeksToFetch(stored, 5, true)).toHaveLength(18);
  });

  it("refreshes the current week and the two ahead of it", () => {
    const stored = Array.from({ length: 18 }, (_, i) => state(i + 1, true, true));
    expect(weeksToFetch(stored, 5, false)).toEqual([5, 6, 7]);
  });

  it("fills a gap in the stored slate", () => {
    const stored = Array.from({ length: 18 }, (_, i) => state(i + 1, true, true)).filter(
      (s) => s.week !== 2,
    );
    expect(weeksToFetch(stored, 10, false)).toEqual([2, 10, 11, 12]);
  });

  it("keeps chasing a past week that has points but has not settled", () => {
    // THE BUG THIS CLOSES. The window used to run forward only, so a week last
    // written mid-Sunday kept its half-played scores forever once Sleeper moved
    // on. Week 3 scored and is not final, so it is asked for again even though
    // it is seven weeks behind.
    const stored = Array.from({ length: 18 }, (_, i) =>
      state(i + 1, i + 1 !== 3, true),
    );
    expect(weeksToFetch(stored, 10, false)).toContain(3);
  });

  it("stops chasing a stale week that never scored, so an abandoned league costs nothing", () => {
    const stored = Array.from({ length: 18 }, (_, i) =>
      state(i + 1, false, false),
    );
    const targets = weeksToFetch(stored, 10, false);
    // The lookback is three weeks, so 7, 8 and 9 are still chased and 6 is not.
    expect(targets).toContain(7);
    expect(targets).not.toContain(6);
    expect(targets).not.toContain(1);
  });

  it("leaves a settled past week alone", () => {
    const stored = Array.from({ length: 18 }, (_, i) => state(i + 1, true, true));
    expect(weeksToFetch(stored, 10, false)).not.toContain(9);
  });
});

describe("resolveCurrentWeek", () => {
  it("returns null, not week 1, when Sleeper's NFL state did not answer", () => {
    expect(resolveCurrentWeek(null, 2026, 15)).toBeNull();
  });

  it("treats the NFL postseason as every fantasy week played", () => {
    expect(resolveCurrentWeek({ season: "2026", season_type: "post", week: 19 }, 2026, 15)).toBe(
      MAX_MATCHUP_WEEK + 1,
    );
  });

  it("reads the regular season week and floors the preseason to week 1", () => {
    expect(resolveCurrentWeek({ season: "2026", season_type: "regular", week: 9 }, 2026, 15)).toBe(9);
    expect(resolveCurrentWeek({ season: "2026", season_type: "pre", week: 0 }, 2026, 15)).toBe(1);
  });

  it("calls a past season fully played", () => {
    expect(resolveCurrentWeek({ season: "2026", season_type: "regular", week: 3 }, 2025, 15)).toBe(
      MAX_MATCHUP_WEEK + 1,
    );
  });
});

type StoredRow = {
  week: number;
  sleeper_roster_id: number;
  is_final: boolean;
  points: number;
  synced_at?: string;
};

/** Week n's last kickoff: Tuesday 01:15 UTC, a week apart from 2026-09-15. */
const kickoffOf = (week: number) =>
  new Date(Date.UTC(2026, 8, 15, 1, 15) + (week - 1) * 7 * 86_400_000).toISOString();
const beforeWeek1 = "2026-09-01T12:00:00Z";
/** A day after week n's last kickoff. */
const afterWeek = (week: number) =>
  new Date(Date.parse(kickoffOf(week)) + 86_400_000).toISOString();

/** A fake client holding stored matchup rows, the league row, and the upserts it saw. */
function fakeClient(opts: {
  stored: StoredRow[];
  frozenAt?: string | null;
  lastScoredLeg?: number;
  startWeek?: number;
  noCalendar?: boolean;
  failRead?: boolean;
}) {
  const upserts: Array<Record<string, unknown>> = [];
  const touched: number[] = [];
  const client = {
    from(table: string) {
      if (table === "leagues") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  frozen_at: opts.frozenAt ?? null,
                  last_scored_leg: opts.lastScoredLeg,
                  start_week: opts.startWeek,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "nfl_game_odds") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          not: async () => ({
            data: Array.from({ length: opts.noCalendar ? 0 : MAX_MATCHUP_WEEK }, (_, i) => ({
              week: i + 1,
              kickoff_at: kickoffOf(i + 1),
            })),
            error: null,
          }),
        };
        return chain;
      }
      // Applies eq on is_final and lte on week, as the settled reads use them.
      const read = (rows: StoredRow[]) => ({
        eq: (column: string, value: unknown) =>
          read(column === "is_final" ? rows.filter((r) => r.is_final === value) : rows),
        lte: (_column: string, value: number) => read(rows.filter((r) => r.week <= value)),
        then: (resolve: (v: { data: StoredRow[]; error: null }) => unknown) =>
          Promise.resolve(
            opts.failRead
              ? { data: null as unknown as StoredRow[], error: null }
              : { data: rows, error: null },
          ).then(resolve),
      });
      return {
        select: () => read(opts.stored),
        update: () => ({
          eq: () => ({
            eq: () => ({
              in: async (_column: string, weeks: number[]) => {
                touched.push(...weeks);
                return { error: null };
              },
            }),
          }),
        }),
        upsert: async (rows: Array<Record<string, unknown>>) => {
          upserts.push(...rows);
          return { error: null };
        },
      };
    },
  };
  return { client: client as never, upserts, touched };
}

describe("syncLeagueMatchups", () => {
  beforeEach(() => {
    getSleeperMatchups.mockReset();
  });

  it("makes no Sleeper request for a frozen league", async () => {
    const { client, upserts } = fakeClient({ stored: [], frozenAt: "2026-11-13T00:00:00Z" });
    const result = await syncLeagueMatchups(client, "row", "sl", 2025, MAX_MATCHUP_WEEK + 1, {
      force: true,
    });
    expect(result.ok).toBe(true);
    expect(getSleeperMatchups).not.toHaveBeenCalled();
    expect(upserts).toHaveLength(0);
  });

  it("never writes a stored final row back as unfinished", async () => {
    // Week 9 settled for both rosters. The current week resolved lower than
    // before (5), so the fresh answer alone would call week 9 unplayed.
    const stored = Array.from({ length: MAX_MATCHUP_WEEK }, (_, i) => [
      { week: i + 1, sleeper_roster_id: 1, is_final: i + 1 === 9, points: 100 },
      { week: i + 1, sleeper_roster_id: 2, is_final: i + 1 === 9, points: 90 },
    ]).flat();
    const { client, upserts } = fakeClient({ stored });
    getSleeperMatchups.mockImplementation(async (_id: string, week: number) => [
      { roster_id: 1, matchup_id: 1, points: week === 9 ? 101 : 0, starters: [], players: [] },
      { roster_id: 2, matchup_id: 1, points: week === 9 ? 91 : 0, starters: [], players: [] },
    ]);
    await syncLeagueMatchups(client, "row", "sl", 2026, 5, { force: true });
    const week9 = upserts.filter((r) => r.week === 9);
    expect(week9).toHaveLength(2);
    expect(week9.every((r) => r.is_final === true)).toBe(true);
    // An unplayed future week with nothing stored as final stays open.
    expect(upserts.filter((r) => r.week === 12).every((r) => r.is_final === false)).toBe(true);
  });
});

/**
 * Weeks 1 to `finalThrough` final, the rest stored in advance with no points,
 * the shape of a league nobody opened for a while.
 */
function gapSlate(finalThrough: number, syncedAt: (week: number) => string = () => beforeWeek1) {
  return Array.from({ length: MAX_MATCHUP_WEEK }, (_, i) => ({
    week: i + 1,
    sleeper_roster_id: 1,
    is_final: i + 1 <= finalThrough,
    points: i + 1 <= finalThrough ? 100 : 0,
    synced_at: syncedAt(i + 1),
  }));
}

const asked = () => getSleeperMatchups.mock.calls.map((c) => c[1] as number).sort((a, b) => a - b);
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const scoredWeek = async () => [
  { roster_id: 1, matchup_id: 1, points: 90, starters: [], players: [] },
];

describe("syncLeagueMatchups: weeks missed between visits", () => {
  beforeEach(() => {
    getSleeperMatchups.mockReset();
  });

  it("collects a ten week gap once the league shows those weeks were played", async () => {
    getSleeperMatchups.mockImplementation(scoredWeek);
    const { client, upserts } = fakeClient({ stored: gapSlate(3), lastScoredLeg: 13 });
    await syncLeagueMatchups(client, "row", "sl", 2026, 14);
    expect(asked()).toEqual(range(4, 16));
    expect(upserts.filter((r) => r.is_final).map((r) => r.week)).toEqual(range(4, 13));
  });

  it("leaves weeks before the league's start week alone", async () => {
    getSleeperMatchups.mockImplementation(scoredWeek);
    const { client } = fakeClient({ stored: gapSlate(0), lastScoredLeg: 13, startWeek: 6 });
    await syncLeagueMatchups(client, "row", "sl", 2026, 14);
    expect(asked()).toEqual(range(6, 16));
  });

  it("does not ask again for a week answered with no points after its games", async () => {
    getSleeperMatchups.mockImplementation(scoredWeek);
    const { client } = fakeClient({ stored: gapSlate(3, afterWeek), lastScoredLeg: 13 });
    await syncLeagueMatchups(client, "row", "sl", 2026, 14);
    // The volatile window and the three week lookback only.
    expect(asked()).toEqual(range(11, 16));
  });

  it("keeps the three week rule when the last scored week is missing", async () => {
    getSleeperMatchups.mockImplementation(scoredWeek);
    const { client } = fakeClient({ stored: gapSlate(3) });
    await syncLeagueMatchups(client, "row", "sl", 2026, 14);
    expect(asked()).toEqual(range(11, 16));
  });

  it("never reads a repair's empty first answer as a league with no schedule", async () => {
    getSleeperMatchups.mockImplementation(async (_id: string, week: number) =>
      week === 4 ? [] : scoredWeek(),
    );
    const { client, upserts } = fakeClient({ stored: gapSlate(3), lastScoredLeg: 13 });
    const result = await syncLeagueMatchups(client, "row", "sl", 2026, 14);
    expect(result.noScheduleYet).toBe(false);
    expect(asked()).toEqual(range(4, 16));
    expect(upserts.map((r) => r.week)).toContain(5);
  });

  it("saves the weeks that answered and reports the one that did not", async () => {
    getSleeperMatchups.mockImplementation(async (_id: string, week: number) =>
      week === 7 ? null : scoredWeek(),
    );
    const { client, upserts } = fakeClient({ stored: gapSlate(3), lastScoredLeg: 13 });
    const result = await syncLeagueMatchups(client, "row", "sl", 2026, 14);
    expect(result.ok).toBe(false);
    expect(result.failedWeeks).toEqual([7]);
    expect(upserts.map((r) => r.week)).not.toContain(7);
    expect(upserts.map((r) => r.week)).toContain(8);
  });
});

describe("the settled rule on the stored slate", () => {
  const bounds = { lastScoredLeg: 13, startWeek: 1 };

  it("calls a finished league unsettled while an old played week was never asked for", async () => {
    const { client } = fakeClient({ stored: gapSlate(3) });
    expect(await matchupSlateIsSettled(client, "row", 2026, 13, 1)).toBe(false);
    expect(await playedWeekIsMissing(client, "row", 2026, bounds)).toBe(true);
  });

  it("settles weeks answered with no points after their games, recent ones included", async () => {
    const { client } = fakeClient({ stored: gapSlate(3, afterWeek) });
    expect(await matchupSlateIsSettled(client, "row", 2026, 13, 1)).toBe(true);
    expect(await playedWeekIsMissing(client, "row", 2026, bounds)).toBe(false);
  });

  it("ignores weeks before the start week", async () => {
    const stored = gapSlate(0, (w) => (w < 6 ? beforeWeek1 : afterWeek(w)));
    const { client } = fakeClient({ stored });
    expect(await matchupSlateIsSettled(client, "row", 2026, 13, 6)).toBe(true);
    expect(await playedWeekIsMissing(client, "row", 2026, { lastScoredLeg: 13, startWeek: 6 })).toBe(
      false,
    );
  });

  it("counts a played week with no rows as missing, but not a scored week still open", async () => {
    const stored = gapSlate(13).map((r) => (r.week === 13 ? { ...r, is_final: false } : r));
    expect(await playedWeekIsMissing(fakeClient({ stored }).client, "row", 2026, bounds)).toBe(false);
    const holed = stored.filter((r) => r.week !== 5);
    expect(
      await playedWeekIsMissing(fakeClient({ stored: holed }).client, "row", 2026, bounds),
    ).toBe(true);
  });
});

describe("syncLeagueMatchups: answers that write no row", () => {
  beforeEach(() => {
    getSleeperMatchups.mockReset();
  });

  it.each([
    ["an empty answer records that the week was asked for", [], [4]],
    ["a failed request leaves the week to be asked again", null, []],
  ])("%s", async (_label, answer, expected) => {
    getSleeperMatchups.mockImplementation(async (_id: string, week: number) =>
      week === 4 ? answer : scoredWeek(),
    );
    const { client, touched } = fakeClient({ stored: gapSlate(3), lastScoredLeg: 13 });
    await syncLeagueMatchups(client, "row", "sl", 2026, 14);
    expect(touched).toEqual(expected);
  });

  it("fetches an old played week when the kickoff calendar is empty", async () => {
    getSleeperMatchups.mockImplementation(scoredWeek);
    const { client } = fakeClient({
      stored: gapSlate(3, afterWeek),
      lastScoredLeg: 13,
      noCalendar: true,
    });
    await syncLeagueMatchups(client, "row", "sl", 2026, 14);
    expect(asked()).toEqual(range(4, 16));
  });
});

describe("the settled rule: late starts and failed reads", () => {
  it("excuses weeks before the start week even inside the lookback", async () => {
    const stored = gapSlate(0).map((r) =>
      r.week === 12 || r.week === 13 ? { ...r, is_final: true, points: 100 } : r,
    );
    const { client } = fakeClient({ stored });
    expect(await matchupSlateIsSettled(client, "row", 2026, 13, 12)).toBe(true);
  });

  it("calls a week missing when the slate cannot be read", async () => {
    const { client } = fakeClient({ stored: gapSlate(13), failRead: true });
    expect(await playedWeekIsMissing(client, "row", 2026, { lastScoredLeg: 13 })).toBe(true);
  });
});
