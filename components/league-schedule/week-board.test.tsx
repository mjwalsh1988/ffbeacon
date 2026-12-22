import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ScheduleMatchupSide, ScheduleWeekView } from "@/lib/league-schedule/types";
import { WeekBoard } from "./week-board";

const side = (id: number, over: Partial<ScheduleMatchupSide> = {}): ScheduleMatchupSide => ({
  sleeperRosterId: id,
  teamName: `Team ${id}`,
  ownerHandle: null,
  ownerAvatarId: null,
  record: { wins: 0, losses: 0, ties: 0 },
  pulseRank: null,
  actual: null,
  projectedSet: null,
  liveScore: null,
  projectedOptimal: null,
  sigma: null,
  roundTotal: null,
  pointsLeftOnBench: null,
  won: false,
  outWeek: null,
  ...over,
});

const week = (over: Partial<ScheduleWeekView>, home: ScheduleMatchupSide): ScheduleWeekView => ({
  week: 16,
  isFinal: false,
  isCurrent: false,
  isPlayoffWeek: false,
  matchups: [
    { matchupId: null, week: 16, isFinal: false, home, away: null, homeWinProb: null, leg: null },
  ],
  ...over,
});

const render = (view: ScheduleWeekView, props: { chopped?: boolean; past?: boolean }) =>
  renderToStaticMarkup(
    <WeekBoard week={view} sleeperLeagueId="1" linkUsername={null} {...props} />,
  );

describe("WeekBoard", () => {
  it("never speaks of games, byes or brackets in a chopped league", () => {
    const html = render(week({ awaitingFinal: true }, side(1, { actual: 101 })), { chopped: true });
    expect(html).toContain("1 team still in. Final pending.");
    expect(html).not.toMatch(/\bgames?\b|bye|bracket|No opponent this week/i);
  });

  it("puts the status after the card heading", () => {
    const view = week({ awaitingFinal: true }, side(1, { actual: 101 }));
    view.matchups[0].awaitingFinal = true;
    const html = render(view, {});
    expect(html.indexOf("Final pending</span>")).toBeGreaterThan(html.indexOf("</h3>"));
  });

  it("does not call a past week with nothing stored unplayed", () => {
    const html = render(week({}, side(1)), { past: true });
    expect(html).toContain("1 game. No scores are stored for this week.");
    expect(html).toContain("Score not available");
    expect(html).not.toMatch(/none played|Best lineup|No projection/);
  });
});
