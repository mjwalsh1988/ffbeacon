import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PulseTeam } from "@/lib/league-power-pulse-data";
import { ProjectedChampion } from "./projected-champion";
import { PulseDetail } from "./pulse-detail";

function team(id: number, over: Record<string, unknown> = {}): PulseTeam {
  return {
    rosterRowId: `r${id}`,
    sleeperRosterId: id,
    teamName: `Team ${id}`,
    ownerHandle: null,
    ownerAvatarId: null,
    powerPulse: 50,
    drivers: [],
    weekly: [],
    starters: [],
    positionRanks: {},
    positionPoints: {},
    playoff: null,
    chopped: false,
    titleOdds: 0.25,
    expectedPointsPerWeek: 100,
    scorePointsRank: null,
    projectedRecord: null,
    record: { wins: 2, losses: 2, ties: 0 },
    sosRank: null,
    sosPoints: null,
    depthDropoffPct: null,
    lineupEfficiency: null,
    reliabilityScore: null,
    rankDivergence: null,
    ...over,
  } as unknown as PulseTeam;
}

describe("the champion case on schedule strength", () => {
  it("counts only the teams with a schedule left", () => {
    const html = renderToStaticMarkup(
      <ProjectedChampion
        teams={[
          team(1, { titleOdds: 0.6, sosRank: 3, sosPoints: 90 }),
          team(2, { sosRank: 1, sosPoints: 110 }),
          team(3, { sosRank: 2, sosPoints: 100 }),
          team(4),
          team(5),
          team(6),
        ]}
        simulationRuns={1000}
      />,
    );
    expect(html).toContain("the 1st lightest slate");
  });
});

describe("the schedule hint with no schedule left", () => {
  const hint = (phase: "regular" | "playoffs" | "complete") =>
    renderToStaticMarkup(
      <PulseDetail
        team={team(1, { playoff: { phase, seed: null, status: null, finalPlace: null } })}
        teamCount={4}
        teamHref="/leagues/1/teams/1"
      />,
    );

  it("calls the score the final record once the season is complete", () => {
    expect(hint("complete")).toContain("No regular season games left. This score is the final record.");
  });

  it("calls it the record so far during the playoffs", () => {
    expect(hint("playoffs")).toContain("This score is the record so far.");
  });

  it("does not say the season is over while it is still on", () => {
    const html = hint("regular");
    expect(html).toContain("No remaining schedule to grade.");
    expect(html).not.toContain("No regular season games left.");
  });
});
