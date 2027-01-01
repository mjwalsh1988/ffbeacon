import { describe, expect, it } from "vitest";
import { markCountWords, marksOf, marksOfSteals } from "./pick-marks";
import { judgePick } from "./pick-value";

describe("pick marks", () => {
  const judged = new Map([
    [1, judgePick({ place: 1, overallRank: 1, adpPlace: null })],
    [40, judgePick({ place: 40, overallRank: 20, adpPlace: 30 })],
    [41, judgePick({ place: 41, overallRank: 60, adpPlace: null })],
  ]);

  it("marks only steals and reaches, with the places beside the rank", () => {
    const marks = marksOf(judged);
    expect([...marks.keys()]).toEqual([40, 41]);
    expect(marks.get(40)).toEqual({ kind: "steal", places: 20 });
    expect(marks.get(41)).toEqual({ kind: "reach", places: -19 });
    expect(markCountWords(marks)).toBe("1 steal, 1 reach so far.");
  });

  it("reads a saved draft's own steals and counts those alone", () => {
    const marks = marksOfSteals([{ pickNo: 7, place: 30, rank: 9, big: true }]);
    expect(marks.get(7)).toEqual({ kind: "big_steal", places: 21 });
    expect(markCountWords(marks, { finished: true, stored: true })).toBe("1 steal.");
    expect(markCountWords(new Map(), { finished: true })).toBe("0 steals, 0 reaches.");
  });
});
