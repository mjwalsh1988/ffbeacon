import { describe, expect, it } from "vitest";
import { resolveSosState } from "./sos-state";

const base = {
  teams: [{ sosPoints: null }, { sosPoints: null }],
  currentWeek: 8,
  playoffWeekStart: 15,
  chopped: false,
  lastWeek: 18,
  noScheduleYet: false,
  missingWeeks: [] as number[],
};

describe("resolveSosState", () => {
  it("is ready when any team has a schedule left in the regular season", () => {
    expect(resolveSosState({ ...base, teams: [{ sosPoints: null }, { sosPoints: 101 }] })).toBe("ready");
    expect(resolveSosState({ ...base, currentWeek: 16, chopped: true, teams: [{ sosPoints: 101 }] })).toBe("ready");
  });

  it("is season over in the playoffs even when a row still holds a figure", () => {
    expect(resolveSosState({ ...base, currentWeek: 15, teams: [{ sosPoints: 101 }] })).toBe("season-over");
    expect(resolveSosState({ ...base, currentWeek: 19, chopped: true, teams: [{ sosPoints: 101 }] })).toBe(
      "season-over",
    );
  });

  it("is season over from the playoff start, or past the last week", () => {
    expect(resolveSosState({ ...base, currentWeek: 15 })).toBe("season-over");
    expect(resolveSosState({ ...base, currentWeek: 19, chopped: true })).toBe("season-over");
    expect(resolveSosState({ ...base, currentWeek: 16, chopped: true })).toBe("not-scored");
  });

  it("is no schedule when the games left are not published", () => {
    expect(resolveSosState({ ...base, noScheduleYet: true })).toBe("no-schedule");
    expect(resolveSosState({ ...base, missingWeeks: [9, 10] })).toBe("no-schedule");
  });

  it("is not scored when the games are there and no figure is", () => {
    expect(resolveSosState(base)).toBe("not-scored");
    // A missing week already played, or a playoff week, leaves no game unranked.
    expect(resolveSosState({ ...base, missingWeeks: [3, 16] })).toBe("not-scored");
  });
});
