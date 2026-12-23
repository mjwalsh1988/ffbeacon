import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ScheduleMatchupSide, ScheduleTeam, SosState } from "@/lib/league-schedule/types";
import { TeamSeason, type SeasonRow } from "./team-season";

const team: ScheduleTeam = {
  sleeperRosterId: 1,
  rosterRowId: "r1",
  teamName: "Team 1",
  ownerHandle: null,
  ownerUserId: null,
  coOwnerIds: [],
  eliminatedWeek: null,
  ownerAvatarId: null,
  record: { wins: 0, losses: 0, ties: 0 },
  pointsFor: 0,
  pulseRank: null,
  sosPoints: null,
  sosRank: null,
};

function render(sosState: SosState, chopped: boolean): string {
  return renderToStaticMarkup(
    <TeamSeason
      team={team}
      own
      rows={[]}
      sleeperLeagueId="1"
      linkUsername={null}
      playoffWeekStart={15}
      sosState={sosState}
      chopped={chopped}
      summary={{
        remainingSosRank: 3,
        remainingSosPoints: 112.4,
        projectedWins: null,
        hardest: { startWeek: 5, endWeek: 7, opponentPoints: 120 },
        easiest: null,
        h2h: [],
      }}
    />,
  );
}

describe("the team view's schedule tiles", () => {
  it("says no games are left even when an old row still holds a figure", () => {
    const html = render("season-over", false);
    expect(html).toContain("No games left");
    expect(html).not.toContain("112.4");
  });

  it("ranks the games left when there are some", () => {
    const html = render("ready", false);
    expect(html).toContain("112.4");
    expect(html).toContain("Weeks 5 to 7");
    expect(html).toContain("This team plays every opponent once.");
  });

  it("says nothing about opponents in a chopped league", () => {
    const html = render("ready", true);
    expect(html).not.toContain("every opponent");
    expect(html).not.toContain("Weeks 5 to 7");
  });
});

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

function week(
  number: number,
  isFinal: boolean,
  self: Partial<ScheduleMatchupSide>,
): SeasonRow {
  return {
    week: number,
    isFinal,
    isCurrent: false,
    isPlayoffWeek: false,
    matchup: {
      matchupId: 1,
      week: number,
      isFinal,
      home: side(1, self),
      away: side(2, { actual: isFinal ? 90 : null }),
      homeWinProb: null,
    },
  };
}

function renderRows(chopped: boolean, rows: SeasonRow[], eliminatedWeek: number | null) {
  const html = renderToStaticMarkup(
    <TeamSeason
      team={{ ...team, eliminatedWeek }}
      own
      rows={rows}
      sleeperLeagueId="1"
      linkUsername={null}
      playoffWeekStart={3}
      sosState="ready"
      chopped={chopped}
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
  const text = (part: string) =>
    part
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  return {
    html,
    headers: [...html.matchAll(/<th scope="col"[^>]*>(.*?)<\/th>/g)].map((m) => text(m[1])),
    rows: [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((m) => text(m[1])),
  };
}

describe("the ordinary team table", () => {
  it("keeps its columns and its row", () => {
    const view = renderRows(false, [week(1, true, { actual: 101.5, won: true })], null);
    expect(view.headers).toEqual([
      "Week",
      "Opponent",
      "Result or projection",
      "Win chance",
      "Difficulty",
    ]);
    expect(view.rows[1]).toBe(
      "Week 1 Final Week 1, open the matchup against Team 2 0-0 101.5 to 90.0 Won Game is final Not available",
    );
  });
});

describe("the chopped team table", () => {
  const rows = [
    week(1, true, { actual: 101.5 }),
    week(2, true, { actual: 71.2 }),
    week(3, false, {}),
  ];

  it("has week, score and outcome only, with no opponent, chance or playoffs", () => {
    const view = renderRows(true, rows, null);
    expect(view.headers).toEqual(["Week", "Score or projection", "Outcome"]);
    expect(view.html).not.toMatch(/opponent|win chance|head to head|Playoffs|matchup against|Team 2/i);
  });

  it("says a settled week was survived and a future week is not played", () => {
    const view = renderRows(true, [rows[0], week(3, false, { projectedOptimal: 110 })], null);
    expect(view.rows[1]).toBe("Week 1 , open the lineups 101.5 Score Survived");
    expect(view.rows[2]).toBe("Week 3 , open the lineups 110.0 Best lineup Not played yet");
  });

  it("names a missing projection in words", () => {
    expect(renderRows(true, rows, null).rows[3]).toContain("No projection Not played yet");
  });

  it("marks the chop week and the weeks after it", () => {
    const view = renderRows(true, rows, 2);
    expect(view.rows[2]).toBe("Week 2 , open the lineups 71.2 Score Chopped");
    expect(view.rows[3]).toBe("Week 3 Chopped in week 2");
  });
});
