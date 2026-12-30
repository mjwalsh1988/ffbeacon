import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const getSleeperMatchups = vi.fn();
const getNflState = vi.fn();
vi.mock("@/lib/sleeper", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sleeper")>();
  return {
    ...actual,
    getSleeperMatchups: (...args: unknown[]) => getSleeperMatchups(...args),
    getNflState: () => getNflState(),
  };
});

import {
  MAX_MATCHUP_WEEK,
  matchupSlateIsSettled,
  normalizeIdList,
  playedWeekIsMissing,
  resolveCurrentWeek,
  syncLeagueMatchups,
  syncLeagueSlate,
  weeksOwedRecheck,
  weeksToFetch,
  type RecheckInput,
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

  it("asks again for a settled past week marked for a recheck", () => {
    const stored = Array.from({ length: 18 }, (_, i) => ({
      ...state(i + 1, true, true),
      recheck: i + 1 === 2,
    }));
    expect(weeksToFetch(stored, 5, false)).toEqual([2, 5, 6, 7]);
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
  playoffWeekStart?: number;
  rosters?: Array<{ sleeper_roster_id: number; points_for: number }>;
  failRosters?: boolean;
  scoringChangedAt?: string;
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
                  playoff_week_start: opts.playoffWeekStart,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "rosters") {
        return {
          select: () => ({
            eq: async () =>
              opts.failRosters
                ? { data: null, error: { message: "rosters read failed" } }
                : { data: opts.rosters ?? [], error: null },
          }),
        };
      }
      if (table === "league_activity") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          order: () => chain,
          limit: () => chain,
          maybeSingle: async () => ({
            data: opts.scoringChangedAt ? { occurred_at: opts.scoringChangedAt } : null,
            error: null,
          }),
        };
        return chain;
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

describe("syncLeagueMatchups: the no-schedule probe", () => {
  beforeEach(() => {
    getSleeperMatchups.mockReset();
  });

  it("stops after one empty answer for a league with nothing stored", async () => {
    getSleeperMatchups.mockResolvedValue([]);
    const result = await syncLeagueMatchups(fakeClient({ stored: [] }).client, "row", "sl", 2026, 3);
    expect(result.noScheduleYet).toBe(true);
    expect(getSleeperMatchups).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["empty", [], true, []],
    ["a failed request", null, false, Array.from({ length: MAX_MATCHUP_WEEK }, (_, i) => i + 1)],
  ])(
    "never tells a league with stored weeks it has no schedule on force, when every week answers %s",
    async (_label, answer, ok, failedWeeks) => {
      getSleeperMatchups.mockResolvedValue(answer);
      const { client, upserts } = fakeClient({ stored: gapSlate(3) });
      const result = await syncLeagueMatchups(client, "row", "sl", 2026, 4, { force: true });
      expect(result.noScheduleYet).toBe(false);
      expect(result.ok).toBe(ok);
      expect(result.failedWeeks).toEqual(failedWeeks);
      expect(upserts).toHaveLength(0);
    },
  );
});

describe("syncLeagueSlate", () => {
  const league = { leagueRowId: "row", sleeperLeagueId: "sl", season: 2026 };

  beforeEach(() => {
    getSleeperMatchups.mockReset();
    getNflState.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the week it synced against", async () => {
    getNflState.mockResolvedValue({ season: "2026", season_type: "regular", week: 3 });
    getSleeperMatchups.mockImplementation(scoredWeek);
    const result = await syncLeagueSlate(fakeClient({ stored: [] }).client, league);
    expect(result.currentWeek).toBe(3);
    expect(result.ok).toBe(true);
  });

  it("makes no matchup request when the week is unknown", async () => {
    getNflState.mockResolvedValue(null);
    const result = await syncLeagueSlate(fakeClient({ stored: [] }).client, league);
    expect(result).toMatchObject({ ok: false, currentWeek: null, failedWeeks: [] });
    expect(getSleeperMatchups).not.toHaveBeenCalled();
  });

  it("turns a throw into ok false", async () => {
    getNflState.mockResolvedValue({ season: "2026", season_type: "regular", week: 3 });
    getSleeperMatchups.mockRejectedValue(new Error("boom"));
    const result = await syncLeagueSlate(fakeClient({ stored: [] }).client, league);
    expect(result).toMatchObject({ ok: false, currentWeek: 3, error: "boom" });
  });
});

/**
 * Weeks 1 to `finalThrough` final, the rest stored in advance with no points,
 * the shape of a league nobody opened for a while. A final week was synced four
 * days after its own kickoff; `syncedAt` times the open weeks.
 */
function gapSlate(finalThrough: number, syncedAt: (week: number) => string = () => beforeWeek1) {
  return Array.from({ length: MAX_MATCHUP_WEEK }, (_, i) => ({
    week: i + 1,
    sleeper_roster_id: 1,
    is_final: i + 1 <= finalThrough,
    points: i + 1 <= finalThrough ? 100 : 0,
    synced_at:
      i + 1 <= finalThrough
        ? new Date(Date.parse(kickoffOf(i + 1)) + 4 * 86_400_000).toISOString()
        : syncedAt(i + 1),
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

describe("syncLeagueMatchups: a commissioner's override", () => {
  beforeEach(() => {
    getSleeperMatchups.mockReset();
  });

  it("stores the override in points and keeps both figures in metadata", async () => {
    getSleeperMatchups.mockResolvedValue([
      { roster_id: 1, matchup_id: 1, points: 133.45, custom_points: 88.41000366210938 },
    ]);
    const { client, upserts } = fakeClient({ stored: [] });
    await syncLeagueMatchups(client, "row", "sl", 2026, 3, { force: true });
    const week1 = upserts.find((r) => r.week === 1);
    expect(week1?.points).toBe(88.41);
    expect(week1?.metadata).toMatchObject({ points: 133.45, custom_points: 88.41000366210938 });
  });

  it("finalizes a past week scored only by the override", async () => {
    getSleeperMatchups.mockResolvedValue([
      { roster_id: 1, matchup_id: 1, points: 0, custom_points: 95 },
    ]);
    const { client, upserts } = fakeClient({ stored: [] });
    await syncLeagueMatchups(client, "row", "sl", 2026, 3, { force: true });
    expect(upserts.find((r) => r.week === 2)).toMatchObject({ points: 95, is_final: true });
  });
});

const HOUR = 3_600_000;
const afterKickoff = (week: number, hours: number) =>
  new Date(Date.parse(kickoffOf(week)) + hours * HOUR).toISOString();

describe("weeksOwedRecheck", () => {
  const kickoffs = new Map(Array.from({ length: 18 }, (_, i) => [i + 1, kickoffOf(i + 1)]));
  const weekState = (week: number, syncedAt: string, points = 100, settled = true) => ({
    week,
    settled,
    syncedAt,
    pointsByRoster: new Map([[1, points]]),
  });
  const owed = (over: Partial<RecheckInput>) =>
    weeksOwedRecheck({
      now: Date.parse(afterKickoff(1, 24)),
      currentWeek: 2,
      weeks: [weekState(1, afterKickoff(1, 20))],
      kickoffs,
      bounds: {},
      playoffWeekStart: null,
      seasonPoints: new Map(),
      scoringChangedAt: null,
      ...over,
    });

  it.each([
    [24, []],
    [33, [1]],
    [73, [1]],
  ])("a week fetched 20 hours after kickoff, looked at %i hours after it", (hours, expected) => {
    expect(owed({ now: Date.parse(afterKickoff(1, hours)) })).toEqual(expected);
  });

  it("leaves alone a week fetched after the window, or with no known kickoff", () => {
    const now = Date.parse(afterKickoff(1, 200));
    expect(owed({ now, weeks: [weekState(1, afterKickoff(1, 73))] })).toEqual([]);
    expect(owed({ now, kickoffs: new Map() })).toEqual([]);
  });

  const late = (week: number, points = 100, settled = true) =>
    weekState(week, afterKickoff(week, 96), points, settled);
  const season = (total: number, over: Partial<RecheckInput> = {}) =>
    owed({
      now: Date.parse(afterKickoff(2, 200)),
      currentWeek: 3,
      weeks: [late(1), late(2)],
      bounds: { lastScoredLeg: 2 },
      playoffWeekStart: 15,
      seasonPoints: new Map([[1, total]]),
      ...over,
    });

  it("asks for the regular season weeks when season points disagree", () => {
    expect(season(200.02)).toEqual([]);
    expect(season(200.1)).toEqual([1, 2]);
    expect(season(0)).toEqual([]);
  });

  it("waits a day, needs a bracket and needs every week of the span final", () => {
    expect(season(200.1, { now: Date.parse(afterKickoff(2, 96 + 23)) })).toEqual([1]);
    expect(season(200.1, { playoffWeekStart: 0 })).toEqual([]);
    expect(season(200.1, { weeks: [late(1), late(2, 100, false)] })).toEqual([]);
  });

  it("asks when scoring was edited after the fetch, and not before it", () => {
    const now = Date.parse(afterKickoff(1, 200));
    const weeks = [weekState(1, afterKickoff(1, 96))];
    expect(owed({ now, weeks, scoringChangedAt: afterKickoff(1, 100) })).toEqual([1]);
    expect(owed({ now, weeks, scoringChangedAt: afterKickoff(1, 90) })).toEqual([]);
  });

  it("never asks for the current week or a later one", () => {
    expect(
      owed({
        now: Date.parse(afterKickoff(3, 200)),
        weeks: [weekState(2, afterKickoff(2, 1)), weekState(3, afterKickoff(3, 1))],
        scoringChangedAt: afterKickoff(3, 100),
      }),
    ).toEqual([]);
  });
});

describe("syncLeagueMatchups: rechecking finished weeks", () => {
  beforeEach(() => {
    getSleeperMatchups.mockReset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-01T12:00:00Z"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Weeks 1 to 3 final; week 3 was fetched inside its correction window. */
  const stored = () =>
    gapSlate(3).map((r) => (r.week === 3 ? { ...r, synced_at: afterKickoff(3, 20) } : r));
  const answer = (week3: unknown) =>
    getSleeperMatchups.mockImplementation(async (_id: string, week: number) => {
      if (week === 3) return week3;
      return [{ roster_id: 1, matchup_id: 1, points: 0 }];
    });
  const sync = (opts: Partial<Parameters<typeof fakeClient>[0]> = {}, force = false) => {
    const fake = fakeClient({ stored: stored(), ...opts });
    return syncLeagueMatchups(fake.client, "row", "sl", 2026, 4, { force }).then((result) => ({
      result,
      ...fake,
    }));
  };
  const row = (points: number) => [{ roster_id: 1, matchup_id: 1, points }];

  it("writes a corrected score, which stays final and is reported as changed", async () => {
    answer(row(100.1));
    const { result, upserts } = await sync();
    expect(asked()).toEqual([3, 4, 5, 6]);
    expect(upserts.find((r) => r.week === 3)).toMatchObject({ points: 100.1, is_final: true });
    expect(result.finalWeeksChanged).toEqual([3]);
  });

  it("does not report an identical score as changed", async () => {
    answer(row(100));
    const { result } = await sync();
    expect(result.finalWeeksChanged).toEqual([]);
  });

  it("keeps a failed recheck out of failedWeeks and writes nothing for the week", async () => {
    answer(null);
    const { result, upserts, touched } = await sync();
    expect(result).toMatchObject({ ok: true, failedWeeks: [], recheckFailedWeeks: [3] });
    expect(upserts.map((r) => r.week)).not.toContain(3);
    expect(touched).toEqual([]);
  });

  it.each([
    ["an empty answer", []],
    ["an answer with no score", row(0)],
  ])("only records the time of asking for %s", async (_label, week3) => {
    answer(week3);
    const { upserts, touched } = await sync();
    expect(upserts.map((r) => r.week)).not.toContain(3);
    expect(touched).toEqual([3]);
  });

  it("does not let a forced answer with no score overwrite a scored final week", async () => {
    getSleeperMatchups.mockResolvedValue(row(0));
    const { upserts, touched } = await sync({}, true);
    expect(upserts.map((r) => r.week)).not.toContain(3);
    expect(touched).toEqual([1, 2, 3]);
  });

  it("keeps scored final weeks when an offseason answer for weeks 1 to 3 is all zeros", async () => {
    getSleeperMatchups.mockResolvedValue(row(0));
    const { client, upserts } = fakeClient({ stored: gapSlate(3) });
    await syncLeagueMatchups(client, "row", "sl", 2026, 1);
    expect(asked()).toEqual(expect.arrayContaining([1, 2, 3]));
    expect(upserts.filter((r) => Number(r.week) <= 3)).toEqual([]);
  });

  it("still syncs when the season points read fails", async () => {
    answer(row(100.1));
    const { result } = await sync({ failRosters: true, playoffWeekStart: 15, lastScoredLeg: 3 });
    expect(result.ok).toBe(true);
    expect(result.finalWeeksChanged).toEqual([3]);
  });

  it("rechecks the season when the stored points do not add up", async () => {
    getSleeperMatchups.mockImplementation(scoredWeek);
    await sync({
      stored: gapSlate(3),
      playoffWeekStart: 15,
      lastScoredLeg: 3,
      rosters: [{ sleeper_roster_id: 1, points_for: 310 }],
    });
    expect(asked()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
