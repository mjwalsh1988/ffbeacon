import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { pickOf, SEATS } from "../board/board-fixtures";
import { LINEUP } from "../draft/draft-fixtures";
import { Strengths, type StrengthsProps } from "./strengths";

const PICKS = [
  pickOf(1, 1, 1, { position: "WR", value: 900 }),
  pickOf(2, 2, 2, { position: "WR", value: 700 }),
  pickOf(3, 3, 3, { position: "WR", value: null }),
];
const draw = (over: Partial<StrengthsProps> = {}) =>
  renderToStaticMarkup(
    <Strengths seats={SEATS} picks={PICKS} lineup={LINEUP} mySeat={2} focusSeat={2} sourceName="FF Beacon" {...over} />,
  );

it("says where the reader stands at each position, and who is strongest", () => {
  const html = draw();
  // The sentence has the figures. The picture's name does not say them again.
  expect(html.match(/Your team is 2nd of 3 with 700\. Team 1, Jo is strongest with 900\./g)).toHaveLength(1);
  const label = /aria-label="(Wide receivers[^"]*)"/.exec(html)![1];
  expect(label).toBe("Wide receivers: one bar for each of the 3 teams, from weakest to strongest. The bar for your team is marked.");
  expect(html).toContain("By FF Beacon value, not by points.");
  expect(html).toContain("1 player with no market value is left out.");
});

it("has a table of every team, and no value in words", () => {
  const html = draw();
  const table = html.slice(html.indexOf("<table"));
  expect(table.match(/<th scope="row"/g)).toHaveLength(3);
  expect(table).toContain("Team 2, Sam (You)");
  expect(table).toContain("700, 2nd");
  expect(table).toContain("No market value");
  expect(table).not.toContain(">0<");
});

it("names the team it picks out for a watcher, and none with no winner", () => {
  expect(draw({ mySeat: null, focusSeat: 1 })).toContain("Team 1, Jo is strongest with 900.");
  const none = draw({ mySeat: null, focusSeat: null });
  expect(none).not.toContain("Your team");
  expect(none).not.toContain("bg-lamp");
});

it("gives the scrolling table a name of its own", () => {
  expect(draw()).toMatch(/role="region" aria-label="Value and place by team, scrolls sideways"/);
});
