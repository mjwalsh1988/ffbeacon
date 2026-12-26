import { describe, expect, it } from "vitest";
import { turnPhase, waitingSentence } from "./turn-state";

const draft = (draftStatus: string, draftType = "snake", pickCount = 0) => ({
  draftStatus,
  draftType,
  pickCount,
});

describe("turnPhase", () => {
  it("separates a draft that has not started, a pause and an auction from a live turn", () => {
    expect(turnPhase(draft("pre_draft"))).toBe("not-started");
    expect(turnPhase(draft("paused", "snake", 3))).toBe("paused");
    expect(turnPhase(draft("drafting", "auction"))).toBe("auction");
    expect(turnPhase(draft("drafting"))).toBe("live");
    // A status that lags behind the first picks is a live draft.
    expect(turnPhase(draft("pre_draft", "snake", 2))).toBe("live");
  });
});

describe("waitingSentence", () => {
  const opts = { mine: false, team: "Sam", pickLabel: "pick 4 overall, R1.4" };
  it("never says anyone is on the clock", () => {
    for (const phase of ["not-started", "paused", "auction"] as const) {
      for (const mine of [true, false]) {
        expect(waitingSentence(phase, { ...opts, mine })).not.toContain("on the clock");
      }
    }
    expect(waitingSentence("not-started", opts)).toBe("The draft has not started. First pick: Sam.");
  });
});
