import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { statColumns } from "./stat-shaping";
import { GameLogTable } from "./game-log-table";

describe("GameLogTable headers", () => {
  it("puts each full name on its own column", () => {
    const html = renderToStaticMarkup(
      <GameLogTable position="WR" season={2026} rows={[]} pending={[]} scoringLabel="PPR" />,
    );
    const headers = [...html.matchAll(/<th [^>]*aria-label="([^"]+)"[^>]*>([^<]*)<\/th>/g)];
    expect(headers.map((m) => [m[2], m[1]])).toEqual([
      ["Wk", "Week"],
      ["Opp", "Opponent"],
      ["Tgt", "Targets"],
      ["Rec", "Receptions"],
      ["Rec Yd", "Receiving yards"],
      ["Rec TD", "Receiving touchdowns"],
      ["Rush Yd", "Rushing yards"],
      ["Snap%", "Share of team snaps"],
      ["Proj", "Projected points"],
      ["+/-", "Points above or below projection"],
    ]);
  });

  it("names every stat column at every position", () => {
    const names: Record<string, string> = {
      "Cmp/Att": "Completions and attempts",
      "Pass Yd": "Passing yards",
      "Pass TD": "Passing touchdowns",
      INT: "Interceptions thrown",
      "Rush Yd": "Rushing yards",
      "Rush TD": "Rushing touchdowns",
      Car: "Carries",
      Tgt: "Targets",
      Rec: "Receptions",
      "Rec Yd": "Receiving yards",
      "Rec TD": "Receiving touchdowns",
    };
    for (const position of ["QB", "RB", "WR", "TE", "K"]) {
      for (const col of statColumns(position)) expect(col.name).toBe(names[col.label]);
    }
  });
});
