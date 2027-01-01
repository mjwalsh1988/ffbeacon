import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { member, SEATS } from "../board/board-fixtures";
import { LineupChart, type LineupChartProps } from "./lineup-chart";

const draw = (lineups: LineupChartProps["lineups"], over: Partial<LineupChartProps> = {}) =>
  renderToStaticMarkup(<LineupChart lineups={lineups} seats={SEATS} {...over} />);

it("summarizes the chart as an image and gives a table under a disclosure", () => {
  const html = draw([
    { seat: 1, rank: 2, points: 118, lowestSpot: "SUPER_FLEX" },
    { seat: 2, rank: 1, points: 142.3, lowestSpot: "K" },
  ]);
  expect(html).toContain(
    'role="img" aria-label="Team 2, Sam leads with 142.3 points a week. Team 1, Jo is last with 118.0."',
  );
  expect(html).toContain("<details");
  expect(html).toContain("Show as a table");
  expect(html).toContain("<caption");
  expect(html).toContain('<th scope="row"');
  expect(html).toContain("Lowest scoring spot");
  expect(html).not.toContain("Weakest");
  expect(html).toContain("Superflex");
  expect(html).toContain("Kicker");
});

it("prints the engine's rank when two teams round to the same points", () => {
  const html = draw([
    { seat: 1, rank: 2, points: 118, lowestSpot: "RB" },
    { seat: 2, rank: 1, points: 118, lowestSpot: "RB" },
  ]);
  const table = html.slice(html.indexOf("<tbody"));
  expect(table).toMatch(/>1<\/td><th[^>]*>Team 2, Sam<.*>2<\/td><th[^>]*>Team 1, Jo</);
});

it("shows a missing projection in words, never zero", () => {
  const html = draw([
    { seat: 1, rank: null, points: null, lowestSpot: null },
    { seat: 2, rank: 1, points: 100, lowestSpot: "RB" },
  ]);
  expect(html).toContain("No projection");
  expect(html).toContain("Not ranked");
  expect(html).toContain('aria-label="Team 2, Sam leads with 100.0 points a week."');
  expect(html).not.toContain(">0.0<");
});

it("keeps two members with the same name apart", () => {
  const html = draw(
    [
      { seat: 1, rank: 1, points: 120, lowestSpot: "RB" },
      { seat: 2, rank: 2, points: 100, lowestSpot: "RB" },
    ],
    { seats: [member(1, "Jo"), member(2, "Jo")] },
  );
  expect(html).toContain("Team 1, Jo leads with 120.0 points a week. Team 2, Jo is last");
});

it.each([null, [], [{ seat: 1, rank: null, points: null, lowestSpot: null }]])(
  "says why there is no chart for %j",
  (lineups) => {
    const html = draw(lineups);
    expect(html).toContain("There are no projections right now, so lineups are not graded.");
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("<table");
  },
);

it("does not call a failed load a draft without projections", () => {
  const html = draw(null, { failed: true });
  expect(html).toContain("Lineup rankings could not be loaded. Refresh the page to try again.");
  expect(html).not.toContain("no projections");
});
