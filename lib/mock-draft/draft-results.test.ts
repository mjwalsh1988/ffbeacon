import { describe, expect, it } from "vitest";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "@/lib/on-the-clock/default-settings";
import type { PlayerProjection, ProjectionBoard } from "@/lib/on-the-clock/projection-board";
import { awardsWithoutGrades, computeDraftResults, SHARED_AWARD_IDS, stealsOf, withOurAwards, type DraftResultsInput, type StoredAward } from "./draft-results";
import { shownScore } from "@/lib/draft-grading/scale";
import { adpPlaces, compareSteals } from "./pick-value";
import { NO_PROJECTIONS } from "./grade-words";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "./test-fixtures";
import type { LineupSlots, PoolEntry, RoomPick } from "./types";

const LINEUP: LineupSlots = { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, SUPER_FLEX: 1, K: 1, DEF: 1 };

/** Sleeper ADP near our own rank, so some picks beat it and some do not. */
function withAdp(pool: PoolEntry[]): PoolEntry[] {
  return pool.map((entry) =>
    entry.kind === "player" ? { ...entry, adp: entry.overallRank + ((entry.overallRank * 7) % 11) } : entry,
  );
}

function projections(pool: readonly PoolEntry[]): ProjectionBoard {
  const players = pool.flatMap((entry): PlayerProjection[] => {
    if (entry.kind !== "player") return [];
    const points = entry.position === "K" || entry.position === "DEF" ? 5 : Math.max(1, 22 - entry.positionRank / 4);
    return [
      {
        playerId: entry.playerId,
        position: entry.position,
        weeks: [1, 2].map((week) => ({ week, points, sigma: 1, opponent: null, oppMult: 1 })),
        seasonPoints: points * 2,
        pointsPerWeek: points,
        beatRate: 0.5,
        reliability: 1,
        availability: null,
        shownAvailability: null,
        weeksRuledOut: 0,
        ratioStdev: null,
        weeksPlayed: 10,
      },
    ];
  });
  return {
    version: "test",
    scoringSignature: "",
    season: 2027,
    fromWeek: 1,
    weeks: [1, 2],
    scoringBase: "pts_ppr",
    projectionSource: "test-source",
    players: Object.fromEntries(players.map((player) => [player.playerId, player])),
  };
}

function input(rookieRounds = 0, over: Partial<DraftResultsInput> = {}): DraftResultsInput {
  const pool = withAdp(buildSyntheticPool({ rookieRounds, kickersAndDefenses: true }));
  const picks = simulateDraft({ roomId: "room", pool, format: syntheticFormat(true), lineup: LINEUP });
  return {
    teams: 12,
    lineup: LINEUP,
    picks,
    pool,
    board: null,
    throughWeek: 14,
    display: { min: 1, max: 99, sharpness: 1 },
    gradeSettings: DEFAULT_ON_THE_CLOCK_SETTINGS.grades,
    awardSettings: DEFAULT_ON_THE_CLOCK_SETTINGS,
    now: new Date("2026-12-31T12:00:00Z"),
    projectionWindow: null,
    builtFrom: {
      valueSourceName: "FF Beacon",
      formatSlug: "dynasty-ppr-sflex",
      formatName: "Superflex",
      poolProjectionSource: "test-source",
      poolCapturedAt: "2026-12-31T00:00:00Z",
    },
    ...over,
  };
}

const keys = (parts: readonly { key: string }[]) => parts.map((part) => part.key);

describe("computeDraftResults", () => {
  it("grades value alone with no projections and rookie picks off, and says why", () => {
    const { grades, lineups, projectionSource } = computeDraftResults(input());
    expect(lineups).toBeNull();
    expect(projectionSource).toBeNull();
    expect(grades).toHaveLength(12);
    for (const grade of grades ?? []) {
      expect(keys(grade.components)).toEqual(["market"]);
      expect(grade.components[0].weight).toBe(1);
      // Nothing about trades or rookie picks: this room never offered them.
      expect(keys(grade.omitted)).toEqual(["lineup", "construction", "reliability"]);
      expect(grade.omitted.map((part) => part.why)).toEqual([NO_PROJECTIONS, NO_PROJECTIONS, NO_PROJECTIONS]);
    }
    const text = JSON.stringify(grades);
    for (const wrong of ["could not be read", "future picks", "traded", "grade settings", "in the league"]) {
      expect(text).not.toContain(wrong);
    }
  });

  it("counts rookie picks when some were drafted", () => {
    const { grades } = computeDraftResults(input(4));
    expect(keys(grades?.[0].components ?? [])).toEqual(["market", "future"]);
    expect(JSON.stringify(grades)).toMatch(/Holds \d+ future picks?, \d+% of the value of their whole team\./);
  });

  it("marks nobody down for rookie picks that have no market value", () => {
    const given = input(4);
    const pool = given.pool.map((entry) => (entry.kind === "rookie_pick" ? { ...entry, estimatedValue: null } : entry));
    const { grades } = computeDraftResults({ ...given, pool });
    expect(keys(grades?.[0].components ?? [])).toEqual(["market"]);
    expect(grades?.[0].omitted.find((part) => part.key === "future")?.why).toBe(
      "These rookie picks have no market value yet.",
    );
  });

  it("ranks lineups with projections, by the engine's own rank", () => {
    const given = input();
    const { grades, lineups, projectionSource } = computeDraftResults({ ...given, board: projections(given.pool) });
    expect(projectionSource).toBe("test-source");
    const byRank = [...(lineups ?? [])].sort((a, b) => Number(a.rank) - Number(b.rank));
    expect(byRank).toHaveLength(12);
    expect(byRank[0].rank).toBe(1);
    const points = byRank.map((row) => Number(row.points));
    expect(points).toEqual([...points].sort((a, b) => b - a));
    const first = grades?.[0];
    expect(keys(first?.components ?? [])).toEqual(["market", "lineup", "construction", "reliability"]);
    const rank = lineups?.find((row) => row.seat === first?.rosterId)?.rank;
    expect(first?.components[1].evidence).toMatch(new RegExp(` ${rank}(st|nd|rd|th) in the room\\.$`));
    // A kicker scores least nearly everywhere, which is no hole in a roster.
    expect(JSON.stringify(grades)).not.toContain("loses the most points");
  });

  it("treats projections for weeks already behind the draft as none", () => {
    const given = input();
    const { lineups } = computeDraftResults({ ...given, board: projections(given.pool), throughWeek: 0 });
    expect(lineups).toBeNull();
  });

  it("opens the review with the grade in words, and names no person", () => {
    const { grades } = computeDraftResults(input());
    for (const grade of grades ?? []) {
      expect(grade.review).toMatch(/^[A-F][+-]?, (tied for )?\d+(st|nd|rd|th) of 12 in the room\./);
      expect(grade).toMatchObject({ ownerName: `Team ${grade.rosterId}`, teamName: null, isYou: false });
    }
  });

  it("works the grades out while grading is switched off, so they are not lost", () => {
    const gradeSettings = { ...DEFAULT_ON_THE_CLOCK_SETTINGS.grades, enabled: false };
    expect(computeDraftResults(input(0, { gradeSettings })).grades).toHaveLength(12);
  });

  it("keeps the projection window only when projections were used", () => {
    const projectionWindow = { season: 2027, fromWeek: 1, throughWeek: 14 };
    expect(computeDraftResults(input(0, { projectionWindow })).projectionWindow).toBeNull();
    const given = input(0, { projectionWindow });
    const results = computeDraftResults({ ...given, board: projections(given.pool) });
    expect(results).toMatchObject({ resultsVersion: 3, projectionWindow, poolProjectionSource: "test-source" });
  });
});

describe("awards and steals", () => {
  const given = input();
  const results = computeDraftResults({ ...given, board: projections(given.pool) });

  it("stores only awards worth sharing, in order, each with a seat and the engine's words", () => {
    const awards = results.awards ?? [];
    expect(awards.length).toBeGreaterThan(0);
    const places = awards.map((award) => SHARED_AWARD_IDS.indexOf(award.id as (typeof SHARED_AWARD_IDS)[number]));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(places).not.toContain(-1);
    for (const award of awards) {
      expect(Object.keys(award).sort()).toEqual(["category", "id", "metric", "seat", "title"]);
      expect(award.seat).toBeGreaterThanOrEqual(1);
      expect(award.seat).toBeLessThanOrEqual(12);
      expect(award.title).not.toBe("");
    }
    const lineup = results.lineups?.find((row) => row.rank === 1);
    expect(awards.find((award) => award.id === "best-starting-lineup")?.seat).toBe(lineup?.seat);
  });

  it("gives no lineup award without projections", () => {
    const ids = computeDraftResults(given).awards?.map((award) => award.id) ?? [];
    expect(ids).toContain("steal-of-draft");
    for (const id of ["best-starting-lineup", "long-game", "most-reliable", "iron-man", "most-balanced"]) {
      expect(ids).not.toContain(id);
    }
  });

  it("says the awards are unknown without their settings, never that none were won", () => {
    expect(computeDraftResults({ ...given, awardSettings: undefined }).awards).toBeNull();
  });

  it("stores the steals of the one rule, best first, with the places behind each", () => {
    expect(results.steals).toEqual(
      stealsOf(given.picks, adpPlaces(given.pool)).map((steal) => ({ ...steal, surplus: expect.any(Number) })),
    );
    expect(results.steals.length).toBeGreaterThan(0);
    expect(results.steals.length / given.picks.length).toBeLessThanOrEqual(0.2);
    expect(results.steals).toEqual([...results.steals].sort(compareSteals));
    for (const steal of results.steals) expect(steal.place - steal.rank).toBeGreaterThanOrEqual(steal.gap);
  });

  it("goes by rank alone with no draft position data", () => {
    const pool = given.pool.map((entry) => (entry.kind === "player" ? { ...entry, adp: null } : entry));
    const { steals, awards } = computeDraftResults({ ...given, pool });
    expect(steals.map((steal) => steal.pickNo)).toEqual(stealsOf(given.picks).map((steal) => steal.pickNo));
    expect(steals.length).toBeGreaterThan(0);
    expect(awards?.find((award) => award.id === "steal-of-draft")?.seat).toBe(steals[0].seat);
  });

  it("gives the Steal of the Draft to the best steal", () => {
    const [best] = results.steals;
    expect(results.awards?.filter((award) => award.id === "steal-of-draft")).toEqual([
      expect.objectContaining({ seat: best.seat, metric: expect.stringMatching(/, ranked \d+(st|nd|rd|th), taken \d+(st|nd|rd|th)$/) }),
    ]);
    const settings = structuredClone(DEFAULT_ON_THE_CLOCK_SETTINGS);
    settings.awards.enabled["steal-of-draft"] = false;
    const off = computeDraftResults({ ...given, awardSettings: settings });
    expect(off.awards?.some((award) => award.id === "steal-of-draft")).toBe(false);
  });

  it("names the high ranked player who fell far, not the late bench player who fell further", () => {
    const filler = { kind: "player", position: "WR", value: null, seat: 3 };
    const at = (pickNo: number, over = {}) =>
      ({ ...filler, pickNo, playerId: `p${pickNo}`, name: `Player ${pickNo}`, overallRank: pickNo, ...over }) as RoomPick;
    const picks = Array.from({ length: 240 }, (_, i) => at(i + 1));
    picks[84] = at(85, { overallRank: 43, name: "Early Star", seat: 1 });
    picks[228] = at(229, { overallRank: 182, name: "Late Bench", seat: 2 });
    const steals = stealsOf(picks);
    expect(steals.map((steal) => steal.playerName)).toEqual(["Early Star", "Late Bench"]);
    const [award] = withOurAwards([], { steals, grades: null, teams: 12, gives: () => true });
    expect(award).toMatchObject({ id: "steal-of-draft", seat: 1, metric: "Early Star, ranked 43rd, taken 85th" });
  });

  it("gives Best Drafter to the top grade, in every simulated room", () => {
    for (const rookieRounds of [0, 4]) {
      const pool = withAdp(buildSyntheticPool({ rookieRounds, kickersAndDefenses: true }));
      for (const roomId of ["a", "b", "c", "d"]) {
        const picks = simulateDraft({ roomId, pool, format: syntheticFormat(true), lineup: LINEUP });
        for (const board of [null, projections(pool)]) {
          const { awards, grades } = computeDraftResults(input(rookieRounds, { pool, picks, board }));
          const top = grades?.find((grade) => grade.rank === 1);
          const best = awards?.filter((award) => award.id === "best-drafter");
          expect(best).toEqual([
            expect.objectContaining({
              seat: top?.rosterId,
              metric: `Highest grade in the room, ${shownScore(top!.score)} out of 100`,
            }),
          ]);
        }
      }
    }
  }, 30_000);

  it("gives no Best Drafter without grades, and drops it where grades are held back", () => {
    const options = { steals: [], teams: 12, gives: () => true };
    expect(withOurAwards([], { ...options, grades: null })).toEqual([]);
    const grades = [{ rosterId: 4, rank: 1, score: 95.5 }, { rosterId: 2, rank: 2, score: 95.5 }];
    const given = withOurAwards([], { ...options, grades });
    // Two teams with the top score both won it.
    const metric = "Tied for the highest grade in the room, 95 out of 100";
    expect(given).toEqual([
      expect.objectContaining({ id: "best-drafter", seat: 4, metric }),
      expect.objectContaining({ id: "best-drafter", seat: 2, metric }),
    ]);
    expect(awardsWithoutGrades(given)).toEqual([]);
    expect(awardsWithoutGrades(null)).toBeNull();
  });

  it("counts a round for the Bargain Bin Award only when its best pick was a steal by our rule", () => {
    const steal = (seat: number, pickNo: number) =>
      ({ seat, pickNo, playerId: String(pickNo), playerName: "x", position: "WR", place: pickNo, rank: 1, gap: 9, big: false, surplus: null });
    const award = (steals: ReturnType<typeof steal>[]) =>
      withOurAwards([], { steals, grades: null, teams: 12, gives: (id) => id === "round-steals" });
    // Best first. Team 2 has two in round 3, and only the best of a round counts.
    const steals = [steal(1, 30), steal(2, 31), steal(2, 32), steal(1, 40), steal(2, 60)];
    expect(award(steals)).toEqual([
      { id: "round-steals", seat: 1, title: "The Bargain Bin Award", category: "Most Rounds Won", metric: "Best steal of the round 2 times" },
    ]);
    // One round each is not a run of bargains.
    expect(award([steal(1, 30), steal(2, 60)])).toEqual([]);
    const winners = results.awards?.filter((one) => one.id === "round-steals") ?? [];
    for (const winner of winners) expect(results.steals.some((one) => one.seat === winner.seat)).toBe(true);
  });

  it("gives no Steal of the Draft when there was no steal, and is safe to run twice", () => {
    const award = (id: StoredAward["id"], metric: string): StoredAward => ({ id, seat: 1, title: "t", category: "c", metric });
    const old = [
      award("best-drafter", "+30,791 value over market across 20 picks"),
      award("steal-of-draft", "+4,276 over the market price of pick 27"),
      award("round-steals", "Best pick of the round 5 times"),
      award("late-round-haul", "Plus 5,211 of value from round 15 on"),
      award("scarcity-read", "Took 9,100 more than the next man up at their positions"),
    ];
    const options = { steals: [], grades: null, teams: 12, gives: () => true };
    const once = withOurAwards(old, options);
    expect(once.map(({ id, metric }) => [id, metric])).toEqual([
      ["late-round-haul", "Most value from round 15 on"],
      ["scarcity-read", "Took players just before the biggest drop-offs"],
    ]);
    expect(withOurAwards(once, options)).toEqual(once);
  });
});
