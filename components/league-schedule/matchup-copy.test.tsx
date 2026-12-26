/** What the matchup pages say when there is no opponent, schedule or projection. */

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { MatchupView } from "@/lib/league-schedule/types";
import { MatchupTable } from "./matchup-table";
import { ScheduleEmpty } from "./schedule-empty";

const view = {
  week: 7,
  isFinal: false,
  resultsVisible: false,
  home: {
    teamName: "Night Owls",
    slots: [],
    bench: [],
    projectedTotal: 0,
    optimalTotal: 0,
    pointsLeftOnBench: 0,
    actualTotal: 0,
  },
  away: null,
} as unknown as MatchupView;


describe("MatchupTable with no opponent", () => {
  it("says Sleeper paired the roster with nobody outside the playoffs", () => {
    const html = renderToStaticMarkup(<MatchupTable view={view} playoffs={false} />);
    expect(html).toContain("Night Owls has no opponent in week 7.");
    expect(html).toContain("Sleeper paired this roster with nobody this week.");
    expect(html).not.toContain("odd number");
  });

  it("gives a bye or the bracket as the reason in the playoffs", () => {
    const html = renderToStaticMarkup(<MatchupTable view={view} playoffs />);
    expect(html).toContain("Night Owls has no opponent in week 7.");
    expect(html).toContain("This team has a bye or is out of the bracket this week.");
  });
});

describe("ScheduleEmpty", () => {
  it("says the season's games are not posted", () => {
    const html = renderToStaticMarkup(<ScheduleEmpty kind="no-schedule" season={2026} />);
    expect(html).toContain(
      "Sleeper has not posted this league&#x27;s 2026 games yet. They appear here once it does.",
    );
  });

  it("reads as a sentence with no season", () => {
    const html = renderToStaticMarkup(<ScheduleEmpty kind="no-schedule" season={null} />);
    expect(html).toContain("Sleeper has not posted this league&#x27;s games yet.");
  });

  it("says what projections need", () => {
    const html = renderToStaticMarkup(<ScheduleEmpty kind="no-projections" season={2026} />);
    expect(html).toContain(
      "Projected points, win chances and strength of schedule are not ready yet. They need a finished draft and a posted schedule. Reload after the next sync.",
    );
  });
});
