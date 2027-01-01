import { describe, expect, it } from "vitest";
import { player, rookiePick, taken } from "@/components/mock-draft/draft/draft-fixtures";
import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import { currentRun, recentPicks, runJustStarted, runWords } from "./position-run";

/** "W" a receiver, "R" a back, "." a rookie pick. */
const picksOf = (line: string) =>
  [...line].map((letter, i) => {
    const position: DraftPosition = letter === "W" ? "WR" : "RB";
    return taken(letter === "." ? rookiePick(i + 1) : player(i + 1, { position }), i + 1);
  });

describe("position runs", () => {
  it("needs five of the last eight, rookie picks counted among the eight", () => {
    expect(currentRun(picksOf("WWWWRRRR"))).toBeNull();
    expect(currentRun(picksOf("W.W.WRWW"))).toEqual({ position: "WR", count: 5 });
    expect(runWords({ position: "WR", count: 5 })).toBe("Run on receivers: 5 of the last 8.");
  });
  it("starts once, and again only after it has fallen under three", () => {
    expect(runJustStarted(picksOf("RRRWWWWW"))).toMatchObject({ position: "WR" });
    expect(runJustStarted(picksOf("RRRWWWWWW"))).toBeNull();
    // Down to four of eight and back to five: the same run.
    expect(runJustStarted(picksOf("RRRWWWWWRRRRW"))).toBeNull();
    expect(runJustStarted(picksOf("WWWWWRRRRRR.WWWWW"))).toMatchObject({ position: "WR" });
  });
  it("gives the last picks oldest first", () => {
    expect(recentPicks(picksOf("RWRW").reverse(), 2).map((pick) => pick.pickNo)).toEqual([3, 4]);
  });
});
