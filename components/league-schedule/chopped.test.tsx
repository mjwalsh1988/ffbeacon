import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ScheduleMatchup, ScheduleMatchupSide, ScheduleTeam } from "@/lib/league-schedule/types";
import { MatchupRow } from "./matchup-row";
import { TeamSeason } from "./team-season";

function side(rosterId: number, more: Partial<ScheduleMatchupSide>): ScheduleMatchupSide {
  return {
    sleeperRosterId: rosterId,
    teamName: `Team ${rosterId}`,
    ownerHandle: null,
    ownerAvatarId: null,
    record: { wins: 0, losses: 0, ties: 0 },
    pulseRank: null,
    actual: null,
    projectedSet: null,
    projectedOptimal: null,
    sigma: null,
    pointsLeftOnBench: null,
    won: false,
    ...more,
  };
}

const matchup: ScheduleMatchup = {
  matchupId: 1,
  week: 13,
  isFinal: false,
  home: side(1, { outWeek: 12 }),
  away: side(2, { projectedSet: 101.5 }),
  homeWinProb: null,
};

describe("a chopped team on the matchup pages", () => {
  it("says so on the card and still shows the live side's projection", () => {
    const html = renderToStaticMarkup(
      <MatchupRow matchup={matchup} sleeperLeagueId="1" linkUsername={null} isCurrent chopped />,
    );
    expect(html).toContain("Chopped in week 12");
    expect(html).toContain("Projected");
    expect(html).toContain("101.5");
    expect(html).not.toContain("No projection");
    expect(html).not.toContain("0.0");
  });

  it("shows the chopped state and marks the later weeks in the team view", () => {
    const team: ScheduleTeam = {
      sleeperRosterId: 1,
      rosterRowId: "r1",
      teamName: "Team 1",
      ownerHandle: null,
      ownerUserId: null,
      coOwnerIds: [],
      eliminatedWeek: 12,
      ownerAvatarId: null,
      record: { wins: 0, losses: 0, ties: 0 },
      pointsFor: 0,
      pulseRank: null,
      sosPoints: null,
      sosRank: null,
    };
    const html = renderToStaticMarkup(
      <TeamSeason
        team={team}
        own
        rows={[{ week: 13, isFinal: false, isCurrent: true, isPlayoffWeek: false, matchup, chopped: true }]}
        sleeperLeagueId="1"
        linkUsername={null}
        playoffWeekStart={15}
        sosState="not-scored"
        chopped
        summary={{
          remainingSosRank: null,
          remainingSosPoints: null,
          projectedWins: null,
          hardest: null,
          easiest: null,
          h2h: [],
        }}
      />,
    );
    expect(html).toContain("You were chopped in week 12");
    expect(html).toContain("Chopped in week 12");
    expect(html).not.toContain("open the matchup");
  });

  it("leaves the notice to the page when it is already shown above", () => {
    const html = renderToStaticMarkup(
      <TeamSeason
        team={{
          sleeperRosterId: 1,
          rosterRowId: "r1",
          teamName: "Team 1",
          ownerHandle: null,
          ownerUserId: null,
          coOwnerIds: [],
          eliminatedWeek: 12,
          ownerAvatarId: null,
          record: { wins: 0, losses: 0, ties: 0 },
          pointsFor: 0,
          pulseRank: null,
          sosPoints: null,
          sosRank: null,
        }}
        own
        choppedShownAbove
        rows={[]}
        sleeperLeagueId="1"
        linkUsername={null}
        playoffWeekStart={15}
        sosState="not-scored"
        chopped
        summary={{
          remainingSosRank: null,
          remainingSosPoints: null,
          projectedWins: null,
          hardest: null,
          easiest: null,
          h2h: [],
        }}
      />,
    );
    expect(html).not.toContain("You were chopped");
  });
});

describe("a week awaiting its final", () => {
  it("shows the scores as final pending, with no winner", () => {
    const html = renderToStaticMarkup(
      <MatchupRow
        matchup={{
          ...matchup,
          awaitingFinal: true,
          home: side(1, { actual: 101.5 }),
          away: side(2, { actual: 88 }),
        }}
        sleeperLeagueId="1"
        linkUsername={null}
        isCurrent={false}
      />,
    );
    expect(html).toContain("Final pending");
    expect(html).toContain("101.5");
    expect(html).not.toContain("Won");
    expect(html).not.toContain("Best lineup");
    expect(html).not.toContain("In progress");
  });
});
