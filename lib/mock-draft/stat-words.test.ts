import { describe, expect, it } from "vitest";
import {
  adpStat,
  ageWords,
  beatRateNote,
  beatRateStat,
  finishStat,
  pointsPerGameStat,
  rookiePickName,
  rookieRankWords,
  stackedStats,
  statText,
  totalPointsStat,
} from "./stat-words";
import type { DrafterStats } from "./types";

const stats: DrafterStats = {
  season: 2026,
  positionFinish: 3,
  pointsPerGame: 24.75,
  totalPoints: 372.4,
  beatRate: 0.619,
  missingReason: null,
};
const nulls: DrafterStats = {
  season: 2026,
  positionFinish: null,
  pointsPerGame: null,
  totalPoints: null,
  beatRate: null,
  missingReason: null,
};

describe("stat words", () => {
  it("writes figures", () => {
    expect(statText(finishStat(stats, "QB"))).toBe("QB3");
    expect(statText(pointsPerGameStat(stats))).toBe("24.8");
    expect(statText(beatRateStat(stats))).toBe("62%");
    expect(statText(totalPointsStat(stats))).toBe("372.4");
    expect(statText(adpStat(14.2))).toBe("14.2");
    expect(rookieRankWords(36)).toBe("Ranks about 36th overall");
  });

  it("says a null in words, never as zero", () => {
    expect(statText(finishStat(nulls, "QB"))).toBe("Not available");
    expect(statText(finishStat(null, "QB"))).toBe("Not available");
    expect(statText(finishStat({ ...nulls, missingReason: "rookie" }, "QB"))).toBe(
      "Rookie, no games yet",
    );
    expect(statText(finishStat({ ...nulls, missingReason: "did_not_play" }, "QB"))).toBe(
      "Did not play in 2026",
    );
    expect(statText(pointsPerGameStat(nulls))).toBe("No games");
    expect(statText(beatRateStat(nulls))).toBe("Not enough games yet");
    expect(statText(totalPointsStat(nulls))).toBe("No games");
    expect(statText(adpStat(null))).toBe("No ADP");
    expect(rookieRankWords(null)).toBe("No market value");
    expect(ageWords(null)).toBeNull();
    expect(ageWords(29.9)).toBe("age 29");
  });

  it("stacks a missed season once, with no suffix and no points per game", () => {
    expect(stackedStats({ ...nulls, missingReason: "did_not_play" }, "RB")).toEqual([
      { words: "Did not play in 2026" },
      { figure: "N/A", suffix: " beat rate", note: "He did not play in 2026 and has fewer than 4 games with a projection, so there is no beat rate." },
    ]);
    expect(stackedStats(stats, "QB").map((p) => ("figure" in p ? p.figure + p.suffix : p.words))).toEqual(
      ["QB3 in 2026", "24.8 PPG", "62% beat rate"],
    );
    expect(stackedStats(null, "QB")).toEqual([{ words: "Stats not available" }]);
  });

  it("says what is not available on a stacked line", () => {
    expect(stackedStats(nulls, "QB")[0]).toEqual({ words: "Finish not available" });
  });

  it("says why there is no beat rate, and nothing where there is one", () => {
    expect(beatRateNote(stats)).toBeNull();
    expect(beatRateNote(null)).toBe("Stats are not available for this player, so there is no beat rate.");
    expect(beatRateNote(nulls)).toBe("He has fewer than 4 games with a projection, so there is no beat rate yet.");
    expect(beatRateNote({ ...nulls, missingReason: "rookie" })).toBe(
      "This rookie has no games yet, so there is no beat rate.",
    );
    expect(beatRateNote({ ...nulls, missingReason: "did_not_play" })).toBe(
      "He did not play in 2026 and has fewer than 4 games with a projection, so there is no beat rate.",
    );
  });

  it("pads a rookie pick number", () => {
    expect(rookiePickName({ classYear: 2027, round: 1, slot: 2 })).toBe("2027 Rookie Pick 1.02");
  });
});
