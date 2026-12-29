import { describe, it, expect } from "vitest";
import {
  adpKeyPreference,
  reliabilityPlayedThrough,
  reliabilityWeekRows,
  scoringSettingsForContext,
  type ExtrasContext,
  type ReliabilityWeekBucket,
} from "./load-extras";
import { projectPlayerWeek } from "@/lib/power-pulse/project";
import { DEFAULT_POWER_PULSE_SETTINGS } from "@/lib/power-pulse/default-settings";
import type { ProjectionRow } from "@/lib/power-pulse/load";

/**
 * Sleeper keys its ADP map WITHOUT a prefix: `ppr`, `half_ppr`, `std`, `2qb`,
 * and the `dynasty_*` variants. The first cut of this reader guessed `adp_ppr`
 * and silently rendered a dash for every player, which is exactly the failure a
 * test catches and a page render does not: a missing number looks like missing
 * data, not like a bug.
 */
describe("ADP flavor preference", () => {
  it("asks for the dynasty superflex key first in a dynasty superflex format", () => {
    expect(adpKeyPreference("pts_ppr", true, true)[0]).toBe("dynasty_2qb");
  });

  it("asks for dynasty PPR first in a dynasty one-quarterback format", () => {
    expect(adpKeyPreference("pts_ppr", true, false)[0]).toBe("dynasty_ppr");
  });

  it("asks for redraft superflex first in a redraft superflex format", () => {
    expect(adpKeyPreference("pts_ppr", false, true)[0]).toBe("2qb");
  });

  it("matches the scoring base in a redraft one-quarterback format", () => {
    expect(adpKeyPreference("pts_half_ppr", false, false)[0]).toBe("half_ppr");
    expect(adpKeyPreference("pts_std", false, false)[0]).toBe("std");
    expect(adpKeyPreference("pts_ppr", false, false)[0]).toBe("ppr");
  });

  it("prefers every dynasty key over every redraft key in a dynasty format", () => {
    const order = adpKeyPreference("pts_ppr", true, false);
    const lastDynasty = Math.max(
      ...order.map((k, i) => (k.startsWith("dynasty_") ? i : -1)),
    );
    const firstRedraft = Math.min(
      ...order.map((k, i) => (k.startsWith("dynasty_") ? Number.MAX_SAFE_INTEGER : i)),
    );
    expect(firstRedraft).toBeLessThan(lastDynasty);
    // And the dynasty block leads.
    expect(order[0].startsWith("dynasty_")).toBe(true);
  });

  it("never repeats a key, so a fallback cannot be tried twice", () => {
    for (const dynasty of [true, false]) {
      for (const superflex of [true, false]) {
        for (const scoring of ["pts_ppr", "pts_half_ppr", "pts_std"] as const) {
          const order = adpKeyPreference(scoring, dynasty, superflex);
          expect(new Set(order).size).toBe(order.length);
        }
      }
    }
  });

  it("always offers a fallback, so an unusual format still shows a number", () => {
    const order = adpKeyPreference("pts_std", true, true);
    expect(order.length).toBeGreaterThanOrEqual(6);
    expect(order).toContain("ppr");
  });
});

/**
 * The latent defect from plan section 2.1: projectPlayerWeek used to be
 * called with `scoringSettings: null`, and closestScoringBase(null) always
 * picks pts_std, so a PPR reader saw the standard-scoring column. Section
 * 2.6's fix is scoringSettingsForContext, which builds the same minimal
 * `{ rec }` map lib/league-scoring.ts scoringSettingsForFormat produces, from
 * the ExtrasContext loadBreakdownExtras already holds. These tests pin the
 * fix at the exact seam loadBreakdownExtras uses it at: feeding the built
 * map straight into projectPlayerWeek and checking which stored column comes
 * back.
 */
describe("scoringSettingsForContext feeding projectPlayerWeek", () => {
  const baseContext: ExtrasContext = {
    scoringKey: "pts_ppr",
    formatConfigId: "fmt-1",
    valueSource: "ktc",
    isDynasty: false,
    isSuperflex: false,
    tePremiumPerReception: 0,
  };

  // Distinct per column so a wrong column selection cannot pass by accident.
  const projection: ProjectionRow = {
    playerId: "p1",
    week: 1,
    opponent: null, // neutral: opponentMultiplier(defense, [], null, ...) is 1
    statLine: null,
    ppr: 20,
    halfPpr: 15,
    std: 10,
  };

  function projectWr(context: ExtrasContext) {
    return projectPlayerWeek({
      projection,
      subject: { position: "WR", injuryStatus: null },
      accuracy: null,
      reliability: 1,
      scoringSettings: scoringSettingsForContext(context),
      defense: new Map(),
      defenseSeasons: [],
      week: 1,
      currentWeek: 1,
      settings: DEFAULT_POWER_PULSE_SETTINGS,
    });
  }

  it("a PPR format reads the pts_ppr column, not pts_std", () => {
    const projected = projectWr(baseContext);
    expect(projected?.rawPoints).toBe(20);
    expect(projected?.points).toBe(20);
  });

  it("a half-PPR format reads the pts_half_ppr column", () => {
    const projected = projectWr({ ...baseContext, scoringKey: "pts_half_ppr" });
    expect(projected?.rawPoints).toBe(15);
  });

  it("a standard format reads the pts_std column", () => {
    const projected = projectWr({ ...baseContext, scoringKey: "pts_std" });
    expect(projected?.rawPoints).toBe(10);
  });

  it("uses the connected league's map when it is usable", () => {
    const leagueScoring = { pass_yd: 0.04, pass_td: 4, rec: 0.5, rec_yd: 0.1, rec_td: 6 };
    expect(scoringSettingsForContext({ ...baseContext, leagueScoring })).toBe(leagueScoring);
    // Scored by dot product: 4 catches at 0.5 plus 40 yards at 0.1.
    const projected = projectPlayerWeek({
      projection: { ...projection, statLine: { rec: 4, rec_yd: 40 } },
      subject: { position: "WR", injuryStatus: null },
      accuracy: null,
      reliability: 1,
      scoringSettings: scoringSettingsForContext({ ...baseContext, leagueScoring }),
      defense: new Map(),
      defenseSeasons: [],
      week: 1,
      currentWeek: 1,
      settings: DEFAULT_POWER_PULSE_SETTINGS,
    });
    expect(projected?.rawPoints).toBe(6);
  });

  it("keeps the format map when no league or an unusable one is given", () => {
    for (const leagueScoring of [undefined, null, { rec: 0.5 }]) {
      expect(scoringSettingsForContext({ ...baseContext, leagueScoring })).toEqual({ rec: 1 });
    }
  });

  it("never accidentally falls to pts_std for a PPR reader", () => {
    const projected = projectWr(baseContext);
    expect(projected?.rawPoints).not.toBe(projection.std);
  });
});

/**
 * A visitor reported the fantasy playoff weeks listed as "Did not play" before
 * they had kicked off. A week still to come has a projection and no stats row,
 * and the loader read that as an absence. These pin the difference between a
 * week that has not been played and a week a player sat out.
 */
describe("reliabilityWeekRows", () => {
  /** CIN played in weeks 1 to 5, and every stat line of those weeks is in. */
  const SETTLED = new Map([1, 2, 3, 4, 5].map((w) => [w, new Set(["CIN"])]));
  const played = (projected: number, actual: number): ReliabilityWeekBucket => ({
    projected,
    actual,
    played: true,
    hasStatRow: true,
  });
  const upcoming = (projected: number): ReliabilityWeekBucket => ({
    projected,
    actual: null,
    played: false,
    hasStatRow: false,
    team: "CIN",
  });
  const satOut = (projected: number): ReliabilityWeekBucket => ({
    projected,
    actual: null,
    played: false,
    hasStatRow: true,
  });

  it("drops weeks that have not been played yet and never calls them missed", () => {
    const weeks = new Map<number, ReliabilityWeekBucket>([
      [14, played(16.5, 16.8)],
      [15, played(18.3, 17.6)],
      [16, upcoming(16.6)],
      [17, upcoming(16.7)],
      [18, upcoming(17.5)],
    ]);
    const rows = reliabilityWeekRows(weeks, 15, SETTLED);
    expect(rows.map((r) => r.week)).toEqual([14, 15]);
    expect(rows.some((r) => r.missed)).toBe(false);
  });

  it("keeps a finished week he sat out as missed", () => {
    const weeks = new Map<number, ReliabilityWeekBucket>([
      [4, played(12, 11)],
      [5, satOut(12)],
      [6, played(12, 15)],
    ]);
    const rows = reliabilityWeekRows(weeks, 6, SETTLED);
    expect(rows.map((r) => r.week)).toEqual([4, 5, 6]);
    expect(rows[1]).toEqual({ week: 5, projected: 12, actual: null, missed: true });
  });

  describe("a finished week with no stats row", () => {
    const row = (bucket: ReliabilityWeekBucket, settled: typeof SETTLED | null, first = played(12, 11)) =>
      reliabilityWeekRows(new Map([[4, first], [5, bucket]]), 5, settled).at(-1);
    const unscored = { week: 5, projected: 12, actual: null, missed: false };

    it("is missed once every stat line of the week is in", () => {
      expect(row(upcoming(12), SETTLED)).toEqual({ ...unscored, missed: true });
    });

    it("has no score and is not missed while stats are still to come, or unknown", () => {
      expect(row(upcoming(12), new Map([[4, new Set(["CIN"])]]))).toEqual(unscored);
      expect(row(upcoming(12), null)).toEqual(unscored);
    });

    it("is not missed when he had no team, or one that did not play", () => {
      expect(row({ ...upcoming(12), team: null }, SETTLED)).toEqual(unscored);
      expect(row({ ...upcoming(12), team: "BAL" }, SETTLED)).toEqual(unscored);
    });

    it("is not missed by a player with no stats row all season", () => {
      expect(row(upcoming(12), SETTLED, upcoming(12))).toEqual(unscored);
    });
  });

  it("keeps a game already played in the live week", () => {
    const weeks = new Map<number, ReliabilityWeekBucket>([
      [15, played(18, 17)],
      [16, played(16, 22)],
      [17, upcoming(16)],
    ]);
    expect(reliabilityWeekRows(weeks, 15, SETTLED).map((r) => r.week)).toEqual([15, 16]);
  });

  it("does not call a sat-out row in the live week missed, since his game may not have kicked off", () => {
    const weeks = new Map<number, ReliabilityWeekBucket>([
      [15, played(18, 17)],
      [16, satOut(16)],
    ]);
    expect(reliabilityWeekRows(weeks, 15, SETTLED).map((r) => r.week)).toEqual([15]);
  });

  it("keeps every week of a finished season", () => {
    const weeks = new Map<number, ReliabilityWeekBucket>([
      [17, played(12, 11)],
      [18, satOut(12)],
    ]);
    const rows = reliabilityWeekRows(weeks, Number.POSITIVE_INFINITY, SETTLED);
    expect(rows.map((r) => r.week)).toEqual([17, 18]);
    expect(rows[1].missed).toBe(true);
  });

  it("does not call a week with a zero projection missed", () => {
    const weeks = new Map<number, ReliabilityWeekBucket>([[9, satOut(0)]]);
    expect(reliabilityWeekRows(weeks, 9, SETTLED)[0].missed).toBe(false);
  });
});

describe("reliabilityPlayedThrough", () => {
  it("is the week before the live one while the graded season is running", () => {
    expect(reliabilityPlayedThrough({ season: 2026, currentWeek: 16, gradedSeason: 2026 })).toBe(15);
  });

  it("is zero in week 1, so nothing is finished yet", () => {
    expect(reliabilityPlayedThrough({ season: 2026, currentWeek: 1, gradedSeason: 2026 })).toBe(0);
  });

  it("is all 18 weeks once the regular season is over", () => {
    expect(reliabilityPlayedThrough({ season: 2026, currentWeek: 19, gradedSeason: 2026 })).toBe(18);
  });

  it("keeps every week of an older graded season", () => {
    expect(reliabilityPlayedThrough({ season: 2027, currentWeek: 1, gradedSeason: 2026 })).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it("keeps every week when a season is unknown", () => {
    expect(reliabilityPlayedThrough({ season: null, currentWeek: 1, gradedSeason: 2026 })).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(reliabilityPlayedThrough({ season: 2026, currentWeek: 5, gradedSeason: null })).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});
