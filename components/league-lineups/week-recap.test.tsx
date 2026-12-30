/** An opponent with no stored points is not "no opponent". */
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { buildWeekRecap } from "@/lib/league-lineups/recap";
import type { LineupOpponent, LineupOptimization } from "@/lib/league-lineups/types";
import { WeekRecapPanel } from "./week-recap";

vi.mock("@/components/player-headshot", () => ({ PlayerHeadshot: () => null }));

const recap = buildWeekRecap({
  groups: [],
  optimization: { pointsLeftOnBench: 0 } as LineupOptimization,
  actualTotal: 101,
  opponentActual: null,
});

const render = (opponent: LineupOpponent | null) =>
  renderToStaticMarkup(
    <WeekRecapPanel recap={recap} opponent={opponent} week={5} decisionsHref="/d" />,
  );

describe("a settled week with no result", () => {
  it("says the opponent's points are not available", () => {
    const html = render({ teamName: "Team B", actual: null } as LineupOpponent);
    expect(html).toContain("The points for Team B are not available, so there is no result to report.");
    expect(html).not.toContain("published no opponent");
  });

  it("keeps the no-opponent sentence when there is none", () => {
    expect(render(null)).toContain("Sleeper published no opponent for this week");
  });
});

describe("a week whose score the commissioner set", () => {
  const set = buildWeekRecap({
    groups: [],
    optimization: { pointsLeftOnBench: 12.4, optimalTotal: 145.85, efficiency: 0.915 } as LineupOptimization,
    actualTotal: 0,
    opponentActual: 120,
    scoreOverridden: true,
  });

  it("counts ungraded slots in the best lineup through Sleeper's own total", () => {
    const idp = buildWeekRecap({
      groups: [],
      optimization: { pointsLeftOnBench: 5, optimalTotal: 135, efficiency: 0.96 } as LineupOptimization,
      actualTotal: 150,
      opponentActual: null,
      scoreOverridden: true,
      calculatedTotal: 160,
    });
    expect(idp.bestPossible).toBe(165);
  });

  it("takes the best lineup and efficiency from the players' points", () => {
    expect(set).toMatchObject({
      scored: 0,
      bestPossible: 145.85,
      efficiency: 0.915,
      outcome: "loss",
      bestOutcome: null,
      costTheGame: false,
    });
  });

  it("says who set the score and says nothing about the bench", () => {
    const html = renderToStaticMarkup(
      <WeekRecapPanel
        recap={set}
        opponent={{ teamName: "Team B", actual: 120 } as LineupOpponent}
        week={2}
        decisionsHref="/d"
      />,
    );
    expect(html).toContain("The commissioner set this week");
    expect(html).not.toContain("Your bench would have won");
    expect(html).not.toContain("still would");
  });
});
