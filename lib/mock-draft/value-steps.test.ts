import { describe, expect, it } from "vitest";
import { player, rookiePick } from "@/components/mock-draft/draft/draft-fixtures";
import { dropsInList, dropWords, nextBestGap, topValue, valueGroups, valueSteps } from "./value-steps";

const LINEUP = { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, SUPER_FLEX: 0, K: 0, DEF: 0 };
const backs = (...values: (number | null)[]) =>
  values.map((value, i) => player(i + 1, { position: "RB", value, overallRank: i + 1 }));

describe("valueSteps", () => {
  it("marks the player before a sharp drop, with two or more on each side", () => {
    const pool = backs(1000, 980, 960, 700, 690, 680, 500, 495);
    expect([...valueSteps(pool, 12, LINEUP)].sort()).toEqual(["p:3", "p:6"]);
  });
  it("marks nothing in a smooth line, or beside one player alone", () => {
    expect(valueSteps(backs(1000, 980, 960, 940, 920), 12, LINEUP).size).toBe(0);
    expect(valueSteps(backs(2000, 1000, 990, 980), 12, LINEUP).size).toBe(0);
  });
  it("keeps at most six, the largest, and stops at the players a league starts", () => {
    const long = backs(...Array.from({ length: 40 }, (_, i) => Math.round(10000 * 0.85 ** Math.floor(i / 2))));
    expect(valueSteps(long, 12, LINEUP).size).toBe(6);
    // Two teams start six backs at most, so nine are looked at.
    const deep = backs(100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90, 20, 19, 18);
    expect(valueSteps(deep, 2, LINEUP).size).toBe(0);
  });
  it("leaves out players with no value, rookie picks and kickers", () => {
    const pool = [rookiePick(1), player(9, { position: "K", value: 50 }), ...backs(null, null)];
    expect(valueSteps(pool, 12, LINEUP).size).toBe(0);
  });
});

describe("the value words", () => {
  it("compares with the next best left at the same position", () => {
    const [first, second, third] = backs(1000, 400, null);
    expect(nextBestGap(first, [first, second, third, player(8, { value: 900 })])).toBe(600);
    expect(nextBestGap(first, [first, third])).toBeNull();
    expect(nextBestGap(third, [first])).toBeNull();
    expect(topValue([rookiePick(1, 9000), second, first])).toBe(1000);
    expect(dropWords(3)).toBe("Big drop after this. 3 left above it.");
  });
});

describe("dropsInList", () => {
  const pool = backs(1000, 980, 960, 700, 690, 680);
  const groups = valueGroups(pool, valueSteps(pool, 12, LINEUP));

  it("puts the drop after the last player above it who is left", () => {
    expect([...dropsInList(["p:1", "p:3", "p:4", "p:5"], groups)]).toEqual([[1, 2]]);
  });
  it("draws none once everyone above it is gone, or where the order mixes both sides", () => {
    expect(dropsInList(["p:4", "p:5"], groups).size).toBe(0);
    expect(dropsInList(["p:1", "p:4", "p:3", "p:5"], groups)).toEqual(new Map());
    expect(dropsInList(["p:4", "p:1"], groups).size).toBe(0);
  });
});
