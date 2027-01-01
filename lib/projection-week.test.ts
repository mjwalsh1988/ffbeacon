import { describe, expect, it } from "vitest";
import { gradeProjectedWeek } from "./projection-week";

describe("gradeProjectedWeek", () => {
  it("grades a played week, with a tie as a beat", () => {
    expect(gradeProjectedWeek(10, { gp: 1, points: 12 })).toEqual({ played: true, actual: 12, beat: true });
    expect(gradeProjectedWeek(10, { gp: 1, points: 10 })?.beat).toBe(true);
    expect(gradeProjectedWeek(10, { gp: 1, points: 9.9 })?.beat).toBe(false);
  });
  it("counts a missed week as a miss and a played game with no points as zero", () => {
    expect(gradeProjectedWeek(10, { gp: 0, points: null })).toEqual({ played: false, actual: 0, beat: false });
    expect(gradeProjectedWeek(10, { gp: 1, points: null })).toEqual({ played: true, actual: 0, beat: false });
  });
  it("does not grade a week with no projection or no stat row", () => {
    expect(gradeProjectedWeek(null, { gp: 1, points: 5 })).toBeNull();
    expect(gradeProjectedWeek(0, { gp: 1, points: 5 })).toBeNull();
    expect(gradeProjectedWeek(10, undefined)).toBeNull();
  });
});
