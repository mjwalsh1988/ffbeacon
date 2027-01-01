import { describe, expect, it } from "vitest";
import { AVERAGE_TEAM_SENTENCE, GRADE_SCALE, letterFor, gradeText, spokenGrade, splitReview, withCurrentLetter } from "./scale";

/** Written out again on purpose: a change to the scale has to change this too. */
const TABLE: [string, number, string][] = [
  ["A+", 93, "A"],
  ["A", 88, "A-"],
  ["A-", 83, "B+"],
  ["B+", 78, "B"],
  ["B", 73, "B-"],
  ["B-", 68, "C+"],
  ["C+", 63, "C"],
  ["C", 48, "C-"],
  ["C-", 42, "D+"],
  ["D+", 36, "D"],
  ["D", 29, "D-"],
  ["D-", 20, "F"],
];

describe("letterFor", () => {
  it.each(TABLE)("gives %s from %d, and the next letter down just below it", (letter, from, below) => {
    expect(letterFor(from)).toBe(letter);
    expect(letterFor(from - 0.1)).toBe(below);
  });

  it("covers both ends", () => {
    expect(letterFor(100)).toBe("A+");
    expect(letterFor(0)).toBe("F");
  });

  it("falls strictly, with no letter used twice", () => {
    const from = GRADE_SCALE.map((step) => step.from);
    expect(from.every((value, i) => i === 0 || value < from[i - 1])).toBe(true);
    expect(new Set(GRADE_SCALE.map((step) => step.letter)).size).toBe(TABLE.length + 1);
  });

  it("gives an average team the letter the sentence names", () => {
    for (const score of [50, 55, 60]) {
      expect(AVERAGE_TEAM_SENTENCE).toContain(`which is a ${gradeText(letterFor(score))}.`);
    }
  });
});

it("shows a grade as the letter with its sign", () => {
  expect(["A+", "B-", "C"].map(gradeText)).toEqual(["A+", "B-", "C"]);
});

it("says the sign as a word for a screen reader", () => {
  expect(["A+", "B-", "C"].map(spokenGrade)).toEqual(["A plus", "B minus", "C"]);
});

it("splits a review after its letter", () => {
  expect(splitReview("C- so far, 1st.")).toEqual({ letter: "C-", rest: " so far, 1st." });
  expect(splitReview("Better than most.")).toEqual({ letter: null, rest: "Better than most." });
});

describe("withCurrentLetter", () => {
  const rest = "3rd of 12 in the room. Their best moment was D- Smith, B- pick.";
  it.each([
    ["D+, ", "C, "],
    ["D plus, ", "C, "],
    ["F, ", "C, "],
    ["D+ so far, ", "C so far, "],
    ["D plus so far, ", "C so far, "],
  ])("rewrites a review that opens %j", (before, after) => {
    const stored = { score: 51.2, letter: "D+", review: before + rest, rank: 3 };
    const now = withCurrentLetter(stored);
    expect(now).toEqual({ score: 51.2, letter: "C", review: after + rest, rank: 3 });
    expect(withCurrentLetter(now)).toEqual(now);
    expect(stored.letter).toBe("D+");
  });

  it("writes the letter with its sign", () => {
    expect(withCurrentLetter({ score: 45, letter: "D", review: "D, 9th of 12." }).review).toBe("C-, 9th of 12.");
  });

  it.each(["B minus, ", "B- so far, ", "B plus so far, "])("drops the spelled sign from a stored %j", (opening) => {
    const review = withCurrentLetter({ score: 70, letter: "B-", review: `${opening}9th of 12.` }).review;
    expect(review).toBe(`B-${opening.includes("so far") ? " so far" : ""}, 9th of 12.`);
  });

  it.each(["", "A team that waited.", "Better than most."])("leaves a review that opens %j alone", (review) => {
    expect(withCurrentLetter({ score: 90, letter: "F", review })).toEqual({ score: 90, letter: "A", review });
  });
});
