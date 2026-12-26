import { describe, expect, it } from "vitest";
import {
  boardChangeSummary,
  describeBoardChange,
  rankerChoiceText,
  type BoardChange,
} from "./board-change";

const ids = (s: string) => s.split("");

describe("describeBoardChange", () => {
  it("does not count players the run placed but never saved", () => {
    expect(describeBoardChange(ids("abcd"), ids("abcdefg"), ids("bacd"))).toEqual({
      added: 0,
      removed: 0,
      reordered: true,
    });
  });

  it("does not count a player the run left off but never saved", () => {
    expect(describeBoardChange(ids("abcd"), ids("acd"), ids("abdc"))).toEqual({
      added: 0,
      removed: 0,
      reordered: true,
    });
  });

  it("counts what the reader added and removed", () => {
    expect(describeBoardChange(ids("abcd"), ids("abcd"), ids("abcxy"))).toEqual({
      added: 2,
      removed: 1,
      reordered: false,
    });
  });
});

const change: BoardChange = {
  boardMark: "m",
  counts: { added: 2, removed: 1, reordered: true },
};
const unknown: BoardChange = { boardMark: "m", counts: null };
const running = { finishing: false, drewTiers: false };

describe("the words for the choice", () => {
  it("says what the reader did", () => {
    expect(boardChangeSummary(change)).toBe(
      "Since then you added 2 players, removed 1 player and changed the order.",
    );
    expect(boardChangeSummary(unknown)).toBeNull();
  });

  it("gives no counts when the last save cannot be established", () => {
    expect(rankerChoiceText(unknown, running)).toBe(
      "Beacon Ranker saves its list over your board and the run carries on. Your changes to the list will be replaced. Tier lines stay at their ranks, except any past the end of the list.",
    );
  });

  it("still says the changes go when no count comes out", () => {
    const none = { boardMark: "m", counts: { added: 0, removed: 0, reordered: false } };
    expect(rankerChoiceText(none, running)).toContain("Your changes to the list will be replaced.");
  });

  it("says when choosing the Ranker's list also finishes the run", () => {
    const text = rankerChoiceText(change, { finishing: true, drewTiers: true });
    expect(text).toContain("saves its list over your board and finishes the run.");
    expect(text).toContain("The tier lines from this run replace the ones on the board.");
    expect(text).not.toContain("Tier lines stay");
  });
});
