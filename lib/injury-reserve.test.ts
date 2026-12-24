import { describe, expect, it } from "vitest";
import {
  hiddenAsReserve,
  injuryWords,
  reserveProjectionFromRow,
  isOnReserve,
  NO_TEAM_STATUS,
  reserveClause,
  reserveRefusal,
} from "./injury-reserve";

const out = { availability: "out", points: 0 };

describe("hiddenAsReserve", () => {
  it("hides a player on injured reserve marked out at zero", () => {
    expect(hiddenAsReserve("IR", out)).toBe(true);
  });

  it("hides a reserve player with no row at all", () => {
    expect(hiddenAsReserve("IR", null)).toBe(true);
    expect(hiddenAsReserve("PUP", undefined)).toBe(true);
  });

  it("shows a reserve player who is projected with points", () => {
    expect(hiddenAsReserve("IR", { availability: "projected", points: 14.2 })).toBe(false);
  });

  it("hides a projected row that holds no points", () => {
    expect(hiddenAsReserve("IR", { availability: "projected", points: 0 })).toBe(true);
    expect(hiddenAsReserve("NA", { availability: "projected", points: null })).toBe(true);
  });

  it("never hides a week to week designation or a healthy player", () => {
    for (const status of ["Out", "Doubtful", "Questionable", "Sus", "COV", null]) {
      expect(hiddenAsReserve(status, out)).toBe(false);
      expect(hiddenAsReserve(status, null)).toBe(false);
    }
  });

  it("compares the status trimmed and without case", () => {
    expect(isOnReserve(" ir ")).toBe(true);
    expect(hiddenAsReserve("dnr", out)).toBe(true);
  });
});

describe("the words", () => {
  it("says a projected reserve player is expected back", () => {
    expect(injuryWords("IR", 16, true)).toBe("On injured reserve, projected to play in week 16");
    expect(injuryWords("PUP", 16, true)).toBe(
      "On the physically unable to perform list, projected to play in week 16",
    );
    expect(injuryWords("NA", 16, true)).toBe(
      "Not on the active roster, projected to play in week 16",
    );
  });

  it("leaves the return off when he is not projected", () => {
    expect(injuryWords("IR", 16, false)).toBe("On injured reserve");
  });

  it("names the week to week statuses and nothing for a healthy player", () => {
    expect(injuryWords("Out", 16, true)).toBe("Listed as out");
    expect(injuryWords("Doubtful", 16, true)).toBe("Listed as doubtful");
    expect(injuryWords("Questionable", 16, true)).toBe("Listed as questionable");
    expect(injuryWords("Sus", 16, true)).toBe("Suspended");
    expect(injuryWords("COV", 16, true)).toBe("On the COVID list");
    expect(injuryWords(null, 16, true)).toBeNull();
  });

  it("has a clause for a suspension and for having no team", () => {
    expect(reserveClause("Sus")).toBe("is suspended");
    expect(reserveClause(NO_TEAM_STATUS)).toBe("has no team");
  });

  it("matches the refusal to the status", () => {
    const tail = "and has no projection for week 16, so there is no bid to recommend.";
    expect(reserveRefusal("A Player", "IR", 16)).toBe(`A Player is on injured reserve ${tail}`);
    expect(reserveRefusal("A Player", "PUP", 16)).toBe(
      `A Player is on the physically unable to perform list ${tail}`,
    );
    expect(reserveRefusal("A Player", "DNR", 16)).toBe(
      `A Player is not on an active roster ${tail}`,
    );
  });
});

describe("reserveProjectionFromRow", () => {
  const stored = { availability: "projected", ppr: null, halfPpr: null, std: null };

  it("reads the best stored scoring for an offensive player", () => {
    expect(reserveProjectionFromRow({ ...stored, ppr: 4, halfPpr: 3, std: 2 })).toEqual({
      availability: "projected",
      points: 4,
    });
    expect(reserveProjectionFromRow(undefined)).toBeNull();
  });

  it("counts a defender by his projected line, never a points column", () => {
    const line = { ...stored, statLine: { idp_tkl: 5 } };
    expect(hiddenAsReserve("IR", reserveProjectionFromRow(line, true))).toBe(false);
    expect(hiddenAsReserve("IR", reserveProjectionFromRow({ ...stored, ppr: 9 }, true))).toBe(true);
  });
});
