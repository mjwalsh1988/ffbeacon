import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MatchupRow } from "@/components/league-schedule/matchup-row";
import type {
  ScheduleBoard,
  ScheduleMatchup,
  ScheduleMatchupSide,
} from "@/lib/league-schedule/types";
import { WeekSummary } from "./week-summary";

function side(
  sleeperRosterId: number,
  over: Partial<ScheduleMatchupSide> = {},
): ScheduleMatchupSide {
  return {
    sleeperRosterId,
    teamName: `Team ${sleeperRosterId}`,
    ownerHandle: null,
    ownerAvatarId: null,
    record: { wins: 1, losses: 0, ties: 0 },
    pulseRank: null,
    actual: null,
    projectedSet: 111.4,
    projectedOptimal: 120,
    sigma: null,
    pointsLeftOnBench: null,
    won: false,
    ...over,
  };
}

function matchup(over: Partial<ScheduleMatchup> = {}): ScheduleMatchup {
  return {
    matchupId: 1,
    week: 5,
    isFinal: false,
    home: side(1),
    away: side(2),
    homeWinProb: 0.62,
    ...over,
  };
}

function board(matchups: ScheduleMatchup[], over: Partial<ScheduleBoard> = {}): ScheduleBoard {
  return {
    currentWeek: 5,
    chopped: false,
    teams: [],
    weeks: [{ week: 5, isFinal: false, isCurrent: true, isPlayoffWeek: false, matchups }],
    ...over,
  } as ScheduleBoard;
}

function render(value: ScheduleBoard, rosterId = 2) {
  return renderToStaticMarkup(
    <WeekSummary
      board={value}
      sleeperRosterId={rosterId}
      sleeperLeagueId="900"
      linkUsername={null}
      action={<span data-stub="action" />}
    />,
  );
}

describe("WeekSummary", () => {
  it("draws the reader's matchup exactly as the board row does", () => {
    const mine = matchup();
    const html = render(board([matchup({ home: side(3), away: side(4) }), mine]));
    const row = renderToStaticMarkup(
      <MatchupRow
        matchup={mine}
        sleeperLeagueId="900"
        linkUsername={null}
        isCurrent
        emphasize={false}
      />,
    );
    expect(html).toContain(row);
    expect(html).not.toContain("Team 3");
    expect(html).toContain("Your week 5 matchup</h2>");
  });

  it("links to the full matchup and the lineups page, and holds the action once", () => {
    const html = render(board([matchup()]));
    expect(html).toContain("Open the full matchup");
    expect(html).toContain('href="/leagues/900/matchups/5/1"');
    expect(html).toContain('href="/leagues/900/lineups"');
    expect(html.split('data-stub="action"')).toHaveLength(2);
  });

  it("says so when the reader has no matchup this week", () => {
    const html = render(board([matchup()]), 9);
    expect(html).toContain("You have no matchup in week 5");
    expect(html).not.toContain("Open the full matchup");
    expect(html).toContain('data-stub="action"');
  });

  it("says the games are over past the last week and names no week", () => {
    const html = render(board([matchup()], { currentWeek: 19 }));
    expect(html).toContain("Your matchup</h2>");
    expect(html).toContain("The games for this season are over.");
    expect(html).not.toContain("week 19");
    expect(html).not.toContain("Check your lineup for swaps");
  });

  it("says a week we do not hold is missing, not a week without a matchup", () => {
    const html = render(board([matchup()], { currentWeek: 6, missingWeeks: [6] }));
    expect(html).toContain("We do not have the games for week 6 yet.");
    expect(html).not.toContain("You have no matchup");
  });

  it("says a chopped league has no head-to-head and draws no pairing", () => {
    const html = render(board([matchup()], { chopped: true }));
    expect(html).toContain("This is a chopped league");
    expect(html).not.toContain("Team 1");
    expect(html).not.toContain("Open the full matchup");
  });

  it("says the reader was chopped, with no matchup, lineup link or action", () => {
    const teams = [{ sleeperRosterId: 2, teamName: "Team 2", eliminatedWeek: 4 }];
    for (const currentWeek of [5, 19]) {
      const html = render(
        board([matchup()], { chopped: true, currentWeek, teams: teams as ScheduleBoard["teams"] }),
      );
      expect(html).toContain("Your season</h2>");
      expect(html).toContain("You were chopped in week 4");
      expect(html).toContain("</h3>");
      expect(html).not.toContain("<a ");
      expect(html).not.toContain('data-stub="action"');
    }
  });

  it("keeps the chopped league summary for a reader who is still in", () => {
    const teams = [{ sleeperRosterId: 2, teamName: "Team 2", eliminatedWeek: null }];
    const html = render(board([], { chopped: true, teams: teams as ScheduleBoard["teams"] }));
    expect(html).toContain("This is a chopped league");
    expect(html).toContain("Check your lineup for swaps");
    expect(html).toContain('data-stub="action"');
  });

  it("says a missing projection and win chance in words", () => {
    const none = { projectedSet: null, projectedOptimal: null };
    const html = render(
      board([matchup({ home: side(1, none), away: side(2, none), homeWinProb: null })]),
    );
    expect(html).toContain("No projection");
    expect(html).toContain("No win chance for this matchup yet.");
    expect(html).not.toContain(">0.0<");
  });

  it("offers no matchup link for a bye", () => {
    const html = render(board([matchup({ home: side(2), away: null, homeWinProb: null })]));
    expect(html).toContain("No opponent this week.");
    expect(html).not.toContain("Open the full matchup");
    expect(html).not.toContain("No win chance");
  });
});
