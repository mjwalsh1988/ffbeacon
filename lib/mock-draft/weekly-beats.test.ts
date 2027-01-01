import { describe, expect, it } from "vitest";
import { beatCount, beatCountWords, weeklyBeats } from "./weekly-beats";

const p = (week: number, points: number | null, playerId = "a") => ({ playerId, week, points });
const g = (week: number, points: number | null, gp = 1, playerId = "a") => ({ playerId, week, points, gp });

describe("weeklyBeats", () => {
  it("puts each game at its week, a bye as null and a missed game as out", () => {
    const weeks = weeklyBeats([p(1, 10), p(3, 10), p(4, 10)], [g(1, 14.26), g(3, 4), g(4, null, 0)]).get("a");
    expect(weeks).toEqual([4.3, null, -6, "out"]);
    expect(beatCount(weeks!)).toEqual({ beat: 1, graded: 3 });
    expect(beatCountWords(2026, weeks!)).toBe("2026: beat his projection in 1 of 3 games.");
  });
  it("reads rows in any order and keeps a near miss a miss and a tie a beat", () => {
    const weeks = weeklyBeats([p(2, 10), p(1, 10)], [g(1, 9.99), g(2, 10)]).get("a");
    expect(weeks).toEqual([-0.1, 0]);
    expect(beatCount(weeks!).beat).toBe(1);
  });
  it("leaves out a player with no graded week, and a week that is not settled", () => {
    expect(weeklyBeats([p(1, 10), p(2, null)], [g(2, 8)]).size).toBe(0);
  });
});
