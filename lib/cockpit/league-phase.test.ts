import { describe, expect, it } from "vitest";
import * as phase from "./league-phase";

type League = { status: string; settings?: Record<string, number> };

// The cases below are about a league's own week: the calendar gives none.
const leaguePhaseLabel = (league: League) => phase.leaguePhaseLabel(league, null);
const leagueInPlayoffs = (league: League) => phase.leagueInPlayoffs(league, null);
const leaguePlayoffFlags = (leagues: (League & { league_id: string })[]) =>
  phase.leaguePlayoffFlags(leagues, null);
const leaguePhaseLabels = (leagues: (League & { league_id: string })[]) =>
  phase.leaguePhaseLabels(leagues, null);

describe("the calendar week", () => {
  const at = (leg: number, extra: Record<string, number> = {}): League => ({
    status: "in_season",
    settings: { leg, ...extra },
  });

  it("is shown in place of a league's own late week", () => {
    expect(phase.leaguePhaseLabel(at(15), 16)).toBe("Week 16");
    expect(
      phase.leaguePhaseLabel({ status: "post_season", settings: { leg: 15 } }, 16),
    ).toBe("Week 16");
    expect(
      phase.leaguePhaseLabels([{ league_id: "1", ...at(15) }], 16),
    ).toEqual({ "1": "Week 16" });
  });

  it("gives way to the league's week when it cannot answer", () => {
    expect(phase.leaguePhaseLabel(at(15), null)).toBe("Week 15");
  });

  it("names no week past the regular season", () => {
    expect(phase.leaguePhaseLabel(at(17), 19)).toBeNull();
    expect(phase.leaguePhaseLabel(at(19), null)).toBeNull();
    expect(phase.leaguePhaseLabel(at(17), 18)).toBe("Week 18");
  });

  it("keeps the Playoffs flag past week 18, with no week named", () => {
    const league = at(17, { playoff_week_start: 15 });
    expect(phase.leaguePhaseLabel(league, 19)).toBeNull();
    expect(phase.leagueInPlayoffs(league, 19)).toBe(true);
    expect(phase.leagueInPlayoffs(at(19, { playoff_week_start: 15 }), null)).toBe(true);
  });

  it("names no week for a league with no usable week of its own", () => {
    expect(phase.leaguePhaseLabel(at(0), 16)).toBeNull();
    expect(phase.leaguePhaseLabel({ status: "in_season" }, 16)).toBeNull();
  });

  it("leaves the other statuses alone", () => {
    expect(phase.leaguePhaseLabel({ status: "complete" }, 16)).toBe("Season complete");
    expect(phase.leaguePhaseLabel({ status: "drafting" }, 16)).toBe("Drafting now");
  });

  it("decides the playoffs on the same week", () => {
    const league = at(14, { playoff_week_start: 15 });
    expect(phase.leagueInPlayoffs(league, 15)).toBe(true);
    expect(phase.leagueInPlayoffs(league, null)).toBe(false);
    expect(phase.leaguePlayoffFlags([{ league_id: "1", ...league }], 15)).toEqual({ "1": true });
    expect(phase.leagueInPlayoffs({ status: "post_season" }, 19)).toBe(true);
  });
});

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

describe("leagueInPlayoffs", () => {
  it("counts post_season as the playoffs", () => {
    expect(leagueInPlayoffs({ status: "post_season" })).toBe(true);
    expect(
      leagueInPlayoffs({ status: "post_season", settings: { leg: 16 } }),
    ).toBe(true);
  });

  it("counts an in_season league once its week reaches playoff_week_start", () => {
    const at = (leg: number) => ({
      status: "in_season",
      settings: { leg, playoff_week_start: 15 },
    });
    expect(leagueInPlayoffs(at(14))).toBe(false);
    expect(leagueInPlayoffs(at(15))).toBe(true);
    expect(leagueInPlayoffs(at(17))).toBe(true);
  });

  it("is false with no playoff_week_start, a start of 0, or no week", () => {
    expect(
      leagueInPlayoffs({ status: "in_season", settings: { leg: 16 } }),
    ).toBe(false);
    expect(
      leagueInPlayoffs({
        status: "in_season",
        settings: { leg: 16, playoff_week_start: 0 },
      }),
    ).toBe(false);
    expect(
      leagueInPlayoffs({
        status: "in_season",
        settings: { playoff_week_start: 15 },
      }),
    ).toBe(false);
    expect(leagueInPlayoffs({ status: "in_season" })).toBe(false);
  });

  it("is never true for a complete, drafting or pre-draft league", () => {
    const settings = { leg: 17, playoff_week_start: 15 };
    expect(leagueInPlayoffs({ status: "complete", settings })).toBe(false);
    expect(leagueInPlayoffs({ status: "drafting", settings })).toBe(false);
    expect(leagueInPlayoffs({ status: "pre_draft", settings })).toBe(false);
    expect(leagueInPlayoffs({ status: "" })).toBe(false);
  });
});

describe("leaguePlayoffFlags", () => {
  it("keys the playoff leagues by id and leaves out the rest", () => {
    expect(
      leaguePlayoffFlags([
        {
          league_id: "1",
          status: "in_season",
          settings: { leg: 15, playoff_week_start: 15 },
        },
        { league_id: "2", status: "in_season", settings: { leg: 7 } },
        { league_id: "3", status: "post_season" },
        { league_id: "4", status: "complete", settings: { leg: 17 } },
      ]),
    ).toEqual({ "1": true, "3": true });
    expect(leaguePlayoffFlags([])).toEqual({});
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
