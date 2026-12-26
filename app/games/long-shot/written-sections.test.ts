import { describe, expect, it } from "vitest";
import { DEFAULT_LONG_SHOT_SETTINGS } from "@/lib/long-shot/default-settings";
import { buildLongShotFaq } from "./written-sections";

describe("Long Shot scoring FAQ", () => {
  it("states the roster share bands the game scores by", () => {
    const answer = buildLongShotFaq(DEFAULT_LONG_SHOT_SETTINGS).find((f) => f.question === "How are points decided?")!.answer;
    expect(answer).toContain("60 percent or more is Chalk (10 points)");
    expect(answer).toContain("under 2 percent is a Long Shot (100)");
    expect(answer).not.toContain("quarter of answers");
  });
});
