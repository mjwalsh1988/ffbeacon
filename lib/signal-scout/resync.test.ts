import { describe, expect, it } from "vitest";
import type { ActiveRoundDto } from "./round-engine";
import { mayHaveBeenSaved, needsResync, readActiveResync } from "./resync";

const clue = (clueKey: string) => ({ clueKey, tier: "weak", label: clueKey, displayValue: "x", revealOrder: 1 });
const round = (over: Partial<ActiveRoundDto> = {}) =>
  ({ score: 1000, wrongGuesses: 0, revealedClues: [clue("age")], badReads: [], ...over }) as ActiveRoundDto;
const read = (over: Partial<Parameters<typeof readActiveResync>[0]>) =>
  readActiveResync({ action: "hint", code: "network", message: "Network error.", before: round(), after: round(), ...over });

describe("which failures read the round again", () => {
  it("covers lost replies and an out of date screen, not plain refusals", () => {
    for (const code of ["network", "server_error", "round_not_active", "not_found", "guess_duplicate"] as const) {
      expect(needsResync(code)).toBe(true);
    }
    for (const code of ["rate_limited", "tier_disabled", "session_unchecked", "guess_out_of_pool"] as const) {
      expect(needsResync(code)).toBe(false);
    }
    expect(mayHaveBeenSaved("round_not_active")).toBe(false);
  });
});

describe("readActiveResync", () => {
  it("treats a hint whose clue opened as bought", () => {
    const after = round({ score: 900, revealedClues: [clue("age"), clue("weight")] });
    expect(read({ after })).toEqual({ newClueKey: "weight", message: null, offerRefresh: false });
  });

  it("says so when points went but no clue opened", () => {
    const reading = read({ after: round({ score: 900 }) });
    expect(reading.message).toContain("took points");
    expect(reading.offerRefresh).toBe(true);
  });

  it("does not blame the hint for points a wrong guess took", () => {
    expect(read({ after: round({ score: 900, wrongGuesses: 1 }) }).message).toContain("No points have been taken so far");
  });

  it("offers another refresh when nothing has landed yet", () => {
    expect(read({}).offerRefresh).toBe(true);
    expect(read({ action: "guess" }).message).toContain("It has not counted so far");
    expect(read({ action: "skip" }).message).toContain("The round is still open");
  });

  it("treats a guess on the bad reads list as counted", () => {
    const after = round({ score: 900, wrongGuesses: 1, badReads: [{ playerId: "p1", name: "A", position: "WR", team: null }] });
    expect(read({ action: "guess", guessedPlayerId: "p1", after }).message).toBeNull();
  });

  it("keeps the duplicate guess sentence", () => {
    expect(read({ action: "guess", code: "guess_duplicate", message: "You already guessed that player." })).toEqual({
      newClueKey: null,
      message: "You already guessed that player.",
      offerRefresh: false,
    });
  });

  it("never calls a round that is still active over", () => {
    expect(read({ code: "round_not_active", message: "That round is no longer active." }).message).toBe(
      "The round changed before that went through. It is up to date now.",
    );
  });
});
