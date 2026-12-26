import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CutLinePanel } from "@/components/league-lineups/cut-line-panel";
import type { ChopWeek } from "@/lib/league-lineups/types";

const chop: ChopWeek = {
  score: 50,
  lowestOther: 60,
  lowestTeamName: "Team C",
  chopCount: 1,
  wentOut: null,
  margin: -10,
  survivalChance: 0.2,
  aliveCount: 4,
  alreadyOut: false,
};

const render = (over: Partial<ChopWeek> = {}, isFinal = false) =>
  renderToStaticMarkup(
    createElement(CutLinePanel, { chop: { ...chop, ...over }, week: 6, isFinal }),
  ).replace(/<!-- -->/g, "");

describe("CutLinePanel", () => {
  it("names the lowest score when one team goes out", () => {
    const html = render();
    expect(html).toContain("The lowest score in the league goes out, whoever it played.");
    expect(html).toContain("Lowest score, Team C");
  });

  it("names who went out and draws no comparison when the record does not match", () => {
    const html = render({ chopCount: 2, wentOut: ["Team C", "Team F"], lowestOther: null, margin: null });
    expect(html).toContain("Teams that went out this week: Team C and Team F.");
    expect(html).toContain("Your score");
    expect(html).not.toContain("lowest");
    expect(html).not.toContain("Score to beat");
    expect(html).not.toContain("margin");
  });

  it("says the cut is not recorded yet and never that the team survived", () => {
    const html = render({ survivalChance: null, wentOut: [], lowestOther: null, margin: null }, true);
    expect(html).toContain("Cut not recorded yet");
    expect(html).toContain("No team is recorded as going out this week yet.");
    expect(html).not.toContain("Survived");
  });

  it("says how many go out and calls the figure the score to beat when two do", () => {
    const html = render({ chopCount: 2 });
    expect(html).toContain("The 2 lowest scores in the league go out, whoever they played.");
    expect(html).toContain("Score to beat, Team C");
    expect(html).not.toContain("2nd lowest");
  });
});
