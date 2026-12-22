import { describe, expect, it } from "vitest";
import {
  resolveStandingState,
  shownStandingState,
  standingStateLabel,
  standingStateOffersSync,
  standingStateReason,
  type StandingStateInput,
} from "./league-standing-state";

const base: StandingStateInput = {
  choppedOutWeek: null,
  synced: true,
  hasRoster: true,
  leagueStatus: "in_season",
  soleSurvivor: false,
};

const resolve = (over: Partial<StandingStateInput>) =>
  resolveStandingState({ ...base, ...over });

describe("resolveStandingState", () => {
  it.each<[Partial<StandingStateInput>, string]>([
    [{ readFailed: true }, "Standing unavailable"],
    [{ choppedOutWeek: 12 }, "Chopped in week 12"],
    [{ synced: false }, "Not yet synced"],
    [{ hasRoster: false }, "No team in this league"],
    [{ leagueStatus: "complete", soleSurvivor: true }, "Last team standing"],
    [{ leagueStatus: "complete" }, "Season over"],
    [{ leagueStatus: "pre_draft" }, "Waiting on the draft"],
    [{ leagueStatus: "drafting" }, "Waiting on the draft"],
    [{}, "No projection yet"],
  ])("%o reads %s", (input, label) => {
    const state = resolve(input);
    expect(standingStateLabel(state)).toBe(label);
    expect(standingStateReason(state)).toMatch(/\.$/);
  });

  it("takes the first match", () => {
    const all = { choppedOutWeek: 3, synced: false, hasRoster: false, leagueStatus: "complete" };
    expect(resolve({ ...all, readFailed: true }).kind).toBe("unavailable");
    expect(resolve(all).kind).toBe("chopped");
    expect(resolve({ ...all, choppedOutWeek: null }).kind).toBe("not-synced");
    expect(resolve({ ...all, choppedOutWeek: null, synced: true }).kind).toBe("no-team");
  });

  it("names the week in the reason", () => {
    expect(standingStateReason({ kind: "chopped", week: 12 })).toBe(
      "Your team was chopped in week 12, so there is nothing left to project.",
    );
  });
});

describe("standingStateOffersSync", () => {
  it("is true only where a sync can help", () => {
    expect(standingStateOffersSync({ kind: "not-calculated" })).toBe(true);
    expect(standingStateOffersSync({ kind: "no-team" })).toBe(true);
    for (const kind of ["unavailable", "season-over", "waiting-draft", "no-projection"] as const) {
      expect(standingStateOffersSync({ kind })).toBe(false);
    }
    expect(standingStateOffersSync({ kind: "chopped", week: 3 })).toBe(false);
  });
});

describe("shownStandingState", () => {
  it("says a synced league in play is not calculated, and leaves other statuses", () => {
    const stored = { status: null, state: { kind: "no-projection" as const } };
    for (const live of ["in_season", "post_season"]) {
      const state = shownStandingState(stored, false, live);
      expect(state).toEqual({ kind: "not-calculated" });
      expect(standingStateLabel(state!)).toBe("Not calculated yet");
      expect(standingStateReason(state!)).toBe(
        "We have this league's rosters but have not run its projection yet. Sync it to calculate.",
      );
    }
    expect(shownStandingState(stored, false, "pre_draft")?.kind).toBe("no-projection");
  });

  const summary = (kind: "waiting-draft" | "no-projection" | "season-over") => ({
    status: null,
    state: { kind },
  });

  it("is null with a tag, and with no entry unless the read failed", () => {
    expect(shownStandingState({ status: {}, state: null }, false, "in_season")).toBeNull();
    expect(shownStandingState(null, false, "in_season")).toBeNull();
    expect(shownStandingState(undefined, true, "in_season")).toEqual({ kind: "unavailable" });
  });

  it("moves a stored state on to the live league status", () => {
    expect(shownStandingState(summary("waiting-draft"), false, "pre_draft")?.kind).toBe(
      "waiting-draft",
    );
    expect(shownStandingState(summary("waiting-draft"), false, "in_season")?.kind).toBe(
      "not-calculated",
    );
    expect(shownStandingState(summary("no-projection"), false, "complete")?.kind).toBe(
      "season-over",
    );
  });
});
