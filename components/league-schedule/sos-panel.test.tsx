/** What the strength of schedule table says about its two figures. */

import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ScheduleBoard } from "@/lib/league-schedule/types";

vi.mock("@/lib/league-schedule/insights", () => ({
  buildSosRows: () => [
    {
      sleeperRosterId: 1,
      teamName: "Night Owls",
      ownerHandle: null,
      remainingRank: 1,
      remainingPoints: 108.2,
      playedRank: 3,
    },
  ],
}));
vi.mock("@/lib/league-schedule/notices", () => ({ scheduleTableIsEmpty: () => false }));

import { SosPanel } from "./sos-panel";

const render = (sosState: ScheduleBoard["sosState"]) =>
  renderToStaticMarkup(
    <SosPanel board={{ sosState, teams: [] } as unknown as ScheduleBoard} insightWeeks={[]} />,
  );

const MEANING =
  "Left is opponent points per week in games to come. Played is the rank of the schedule so far. Rank 1 is the hardest.";

describe("SosPanel", () => {
  it("shows the meaning once, in a visible table caption", () => {
    const html = render("ready");
    expect(html).toContain(
      '<span class="sr-only">Every team by strength of schedule. </span>' + MEANING + "</caption>",
    );
    expect(html).not.toContain('<caption class="sr-only"');
    expect(html.split(MEANING)).toHaveLength(2);
  });

  it("keeps the short headings and names them in full, with no repeat in the cells", () => {
    const html = render("ready");
    expect(html).toContain('Left<span class="sr-only">: opponent points per week, games left</span>');
    expect(html).toContain('Played<span class="sr-only">: rank of the schedule already played</span>');
    expect(html).toContain("<span>108.2</span>");
    expect(html).toContain('3rd<span class="sr-only"> hardest</span>');
  });

  it("keeps the hidden caption and the panel line once the season is over", () => {
    const html = render("season-over");
    expect(html).toContain('<caption class="sr-only">Every team by the schedule already played.');
    expect(html).toContain("The regular season is over, so there are no games left to rank.");
    expect(html).not.toContain("Left");
  });
});
