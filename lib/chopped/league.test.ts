import { describe, it, expect } from "vitest";
import {
  FINAL_WEEK_VERIFIED,
  LAST_FANTASY_WEEK,
  aliveFraction,
  choppedWeeks,
  chopsPerWeek,
  eliminatedWeek,
  isAliveRoster,
  isChoppedLeague,
  resolveFinalWeek,
} from "./league";

describe("isChoppedLeague", () => {
  it("accepts a Sleeper league of type 3", () => {
    expect(isChoppedLeague({ type: 3 })).toBe(true);
  });

  it("accepts type 3 with elimination explicitly enabled", () => {
    expect(isChoppedLeague({ type: 3, disable_elimination: 0 })).toBe(true);
  });

  it("rejects a chopped league with elimination disabled and nobody out", () => {
    expect(isChoppedLeague({ type: 3, disable_elimination: 1 })).toBe(false);
    expect(isChoppedLeague({ type: 3, disable_elimination: 1 }, [null, null])).toBe(false);
  });

  it("believes Sleeper's eliminations over the disable_elimination flag", () => {
    // The 32 team league: flag on, four rosters already chopped in weeks 1 and 2.
    expect(isChoppedLeague({ type: 3, disable_elimination: 1 }, [null, 2, 2, 1, 1, null])).toBe(true);
  });

  it("never turns a non-chopped type into chopped, whatever the rosters say", () => {
    expect(isChoppedLeague({ type: 2 }, [1, 2])).toBe(false);
  });

  it("rejects redraft, keeper and dynasty", () => {
    expect(isChoppedLeague({ type: 0 })).toBe(false);
    expect(isChoppedLeague({ type: 1 })).toBe(false);
    expect(isChoppedLeague({ type: 2 })).toBe(false);
  });

  it("rejects a missing settings object", () => {
    expect(isChoppedLeague(null)).toBe(false);
    expect(isChoppedLeague(undefined)).toBe(false);
    expect(isChoppedLeague({})).toBe(false);
  });

  it("reads a numeric string type, which is how jsonb sometimes comes back", () => {
    expect(isChoppedLeague({ type: "3" })).toBe(true);
    expect(isChoppedLeague({ type: "3", disable_elimination: "1" })).toBe(
      false,
    );
  });
});

describe("eliminatedWeek", () => {
  it("reads a real elimination week", () => {
    expect(eliminatedWeek({ eliminated: 6 })).toBe(6);
  });

  it("treats zero as alive rather than week zero", () => {
    expect(eliminatedWeek({ eliminated: 0 })).toBeNull();
  });

  it("treats null and an absent field as alive", () => {
    expect(eliminatedWeek({ eliminated: null })).toBeNull();
    expect(eliminatedWeek({})).toBeNull();
    expect(eliminatedWeek(null)).toBeNull();
    expect(eliminatedWeek(undefined)).toBeNull();
  });

  it("ignores a value it cannot read as a week", () => {
    expect(eliminatedWeek({ eliminated: "" })).toBeNull();
    expect(eliminatedWeek({ eliminated: "nope" })).toBeNull();
    expect(eliminatedWeek({ eliminated: -3 })).toBeNull();
  });
});

describe("isAliveRoster", () => {
  it("is alive for eliminated 0, null and absent", () => {
    expect(isAliveRoster({ eliminated: 0 })).toBe(true);
    expect(isAliveRoster({ eliminated: null })).toBe(true);
    expect(isAliveRoster({})).toBe(true);
    expect(isAliveRoster(null)).toBe(true);
  });

  it("is not alive once a real week is recorded", () => {
    expect(isAliveRoster({ eliminated: 1 })).toBe(false);
    expect(isAliveRoster({ eliminated: 14, locked: 1 })).toBe(false);
  });
});

describe("resolveFinalWeek", () => {
  it("leaves one week per remaining team after this one", () => {
    // Twelve alive in week 5: week 5 chops one, and ten more weeks finish it.
    expect(resolveFinalWeek(5, 12).finalWeek).toBe(15);
  });

  it("ends this week when two teams are left", () => {
    expect(resolveFinalWeek(9, 2).finalWeek).toBe(9);
  });

  it("caps at the last fantasy week", () => {
    expect(resolveFinalWeek(3, 32).finalWeek).toBe(LAST_FANTASY_WEEK);
  });

  it("falls behind the current week once a single team is left", () => {
    expect(resolveFinalWeek(9, 1).finalWeek).toBe(8);
  });

  it("never claims to be verified, because last_chopped_leg is not the final week", () => {
    expect(resolveFinalWeek(5, 12).finalWeekVerified).toBe(false);
    expect(FINAL_WEEK_VERIFIED).toBe(false);
  });

  it("with two chops a week, needs half as many weeks", () => {
    // 28 alive in week 3, two a week: 27 chops take 14 weeks, weeks 3 to 16.
    expect(resolveFinalWeek(3, 28, 2).finalWeek).toBe(16);
    // Three left: this week's two chops leave one.
    expect(resolveFinalWeek(9, 3, 2).finalWeek).toBe(9);
  });

  it("treats a missing or junk per-week count as one", () => {
    expect(resolveFinalWeek(5, 12, 0).finalWeek).toBe(15);
    expect(resolveFinalWeek(5, 12, Number.NaN).finalWeek).toBe(15);
  });

  it("survives junk inputs without producing NaN", () => {
    expect(
      Number.isFinite(resolveFinalWeek(Number.NaN, Number.NaN).finalWeek),
    ).toBe(true);
  });
});

describe("chopsPerWeek", () => {
  it("is one before anyone has gone", () => {
    expect(chopsPerWeek([])).toBe(1);
    expect(chopsPerWeek([null, null])).toBe(1);
  });

  /** One entry per roster: the week it went out, from a count for each week. */
  const chops = (...counts: number[]) =>
    counts.flatMap((n, i) => Array<number>(n).fill(i + 1));

  it("is one for a league that always chops one", () => {
    expect(chopsPerWeek([null, ...chops(1, 1, 1, 1)])).toBe(1);
  });

  it("is two for a league that always chops two", () => {
    expect(chopsPerWeek([null, ...chops(2, 2, 2, 2)])).toBe(2);
  });

  it("drops back to one after an early run of two", () => {
    expect(chopsPerWeek(chops(2, 1, 1, 1))).toBe(1);
    expect(chopsPerWeek(chops(2, 2, 2, 2, 1, 1))).toBe(1);
    expect(chopsPerWeek(chops(2, 1, 1))).toBe(1);
  });

  it("believes a latest week that cut fewer", () => {
    expect(chopsPerWeek(chops(2, 2, 1))).toBe(1);
  });

  it("follows a league that moved from one to two over the last three weeks", () => {
    expect(chopsPerWeek(chops(1, 1, 1, 2, 2))).toBe(2);
    expect(chopsPerWeek(chops(1, 2, 2))).toBe(2);
  });

  it("gives a tie to the more recent week, with fewer than three weeks on record", () => {
    expect(chopsPerWeek(chops(1, 2))).toBe(2);
    expect(chopsPerWeek(chops(2, 1))).toBe(1);
    expect(chopsPerWeek(chops(1, 2, 3))).toBe(3);
    expect(chopsPerWeek(chops(2))).toBe(2);
  });

  it("does not read a week with nothing on record as a week of no chops", () => {
    // Weeks 2 and 4 are missing: the last three chop weeks are 1, 3 and 5.
    expect(chopsPerWeek([1, 3, 3, 5, 5, null])).toBe(2);
    expect(chopsPerWeek([1, 3, 5, 5])).toBe(1);
  });
});

describe("choppedWeeks", () => {
  it("runs from the current week through the final week", () => {
    expect(choppedWeeks(5, 8)).toEqual([5, 6, 7, 8]);
  });

  it("is a single week when the season ends this week", () => {
    expect(choppedWeeks(9, 9)).toEqual([9]);
  });

  it("is empty when the league is already decided", () => {
    expect(choppedWeeks(9, 8)).toEqual([]);
  });
});

describe("aliveFraction", () => {
  it("is the share of the field still in", () => {
    expect(aliveFraction(6, 12)).toBe(0.5);
  });

  it("is zero for a league with no teams rather than NaN", () => {
    expect(aliveFraction(0, 0)).toBe(0);
  });

  it("clamps to the 0 to 1 range", () => {
    expect(aliveFraction(14, 12)).toBe(1);
    expect(aliveFraction(-2, 12)).toBe(0);
  });
});
