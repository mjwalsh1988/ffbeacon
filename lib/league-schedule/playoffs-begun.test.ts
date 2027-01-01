import { describe, expect, it } from "vitest";
import { hasPlayoffBracket, playoffsHaveBegun } from "./playoffs-begun";

const at = (currentWeek: number | null, status = "in_season", hasPlayoffResult = false) =>
  playoffsHaveBegun({ status, currentWeek, playoffWeekStart: 15, hasPlayoffResult });

describe("playoffsHaveBegun", () => {
  it("is false before the playoff start week and true from it", () => {
    expect(at(14)).toBe(false);
    expect(at(15)).toBe(true);
    expect(at(19)).toBe(true);
  });

  it("stays true for a finished league whatever the week reads", () => {
    expect(at(1, "complete")).toBe(true);
    expect(at(null, "complete")).toBe(true);
    expect(at(1, "post_season")).toBe(true);
  });

  it("is false for an undrafted league whatever the week reads", () => {
    expect(at(17, "pre_draft")).toBe(false);
    expect(at(17, "drafting")).toBe(false);
    expect(at(17, "drafting", true)).toBe(false);
  });

  it("needs a stored result when the week could not be read", () => {
    expect(at(null)).toBe(false);
    expect(at(null, "in_season", true)).toBe(true);
  });
});

describe("hasPlayoffBracket", () => {
  it("is only for a league with playoffs that is not chopped", () => {
    expect(hasPlayoffBracket(true, false)).toBe(true);
    expect(hasPlayoffBracket(false, false)).toBe(false);
    expect(hasPlayoffBracket(true, true)).toBe(false);
  });
});
