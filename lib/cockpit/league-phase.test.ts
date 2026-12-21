import { describe, expect, it } from "vitest";
import { leaguePhaseLabel, leaguePhaseLabels } from "./league-phase";

describe("leaguePhaseLabel", () => {
  it("names the draft states", () => {
    expect(leaguePhaseLabel({ status: "drafting" })).toBe("Drafting now");
    expect(leaguePhaseLabel({ status: "pre_draft" })).toBe("Draft not started");
  });

  it("names the week for a season in play", () => {
    expect(leaguePhaseLabel({ status: "in_season", settings: { leg: 1 } })).toBe(
      "Week 1",
    );
    expect(leaguePhaseLabel({ status: "in_season", settings: { leg: 7 } })).toBe(
      "Week 7",
    );
    expect(
      leaguePhaseLabel({ status: "post_season", settings: { leg: 16 } }),
    ).toBe("Week 16");
  });

  it("never says Week 0, a negative week or a fraction", () => {
    expect(
      leaguePhaseLabel({ status: "in_season", settings: { leg: 0 } }),
    ).toBeNull();
    expect(
      leaguePhaseLabel({ status: "in_season", settings: { leg: -1 } }),
    ).toBeNull();
    expect(
      leaguePhaseLabel({ status: "post_season", settings: { leg: 2.5 } }),
    ).toBeNull();
    expect(
      leaguePhaseLabel({ status: "in_season", settings: { leg: Number.NaN } }),
    ).toBeNull();
  });

  it("has no week to name without settings or without a leg", () => {
    expect(leaguePhaseLabel({ status: "in_season" })).toBeNull();
    expect(leaguePhaseLabel({ status: "in_season", settings: {} })).toBeNull();
    expect(leaguePhaseLabel({ status: "post_season" })).toBeNull();
    expect(
      leaguePhaseLabel({
        status: "in_season",
        settings: { leg: "7" as unknown as number },
      }),
    ).toBeNull();
  });

  it("names a finished season", () => {
    expect(leaguePhaseLabel({ status: "complete" })).toBe("Season complete");
    expect(leaguePhaseLabel({ status: "complete", settings: { leg: 17 } })).toBe(
      "Season complete",
    );
  });

  it("ignores the week outside a season in play", () => {
    expect(leaguePhaseLabel({ status: "drafting", settings: { leg: 3 } })).toBe(
      "Drafting now",
    );
    expect(leaguePhaseLabel({ status: "pre_draft", settings: { leg: 3 } })).toBe(
      "Draft not started",
    );
  });

  it("gives nothing for a status it does not know", () => {
    expect(leaguePhaseLabel({ status: "" })).toBeNull();
    expect(leaguePhaseLabel({ status: "something_else" })).toBeNull();
    expect(leaguePhaseLabel({ status: "IN_SEASON", settings: { leg: 4 } })).toBeNull();
  });
});

describe("leaguePhaseLabels", () => {
  it("keys the labels by league id and leaves out a league with none", () => {
    expect(
      leaguePhaseLabels([
        { league_id: "1", status: "in_season", settings: { leg: 7 } },
        { league_id: "2", status: "drafting" },
        { league_id: "3", status: "in_season" },
        { league_id: "4", status: "complete" },
        { league_id: "5", status: "pre_draft" },
      ]),
    ).toEqual({
      "1": "Week 7",
      "2": "Drafting now",
      "4": "Season complete",
      "5": "Draft not started",
    });
  });

  it("is empty for no leagues", () => {
    expect(leaguePhaseLabels([])).toEqual({});
  });
});
