import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { RosterSpot } from "@/lib/mock-draft/roster";
import { LineupCells, LineupRow } from "./lineup-row";

const spot = (position: string | null) => ({ slot: "RB", player: position && { position } }) as unknown as RosterSpot;
const cell = (position: string | null) => renderToStaticMarkup(<LineupRow starters={[spot(position)]} />);

it("fills a taken running back spot with more than the violet of the reader's own heading", () => {
  expect(cell("RB")).toContain("border-ink");
  expect(cell("RB")).toContain("bg-on-violet");
});

it("leaves an open spot dashed and empty", () => {
  expect(cell(null)).toContain("border-dashed");
  expect(cell(null)).not.toContain("bg-");
});

it("lays the big cells out in one row, or two even ones, so no spot is alone on a line", () => {
  const columns = (count: number) =>
    /repeat\((\d+),/.exec(renderToStaticMarkup(<LineupCells starters={Array.from({ length: count }, () => spot(null))} />))?.[1];
  expect([8, 10, 11, 12].map(columns)).toEqual(["8", "10", "6", "6"]);
});
