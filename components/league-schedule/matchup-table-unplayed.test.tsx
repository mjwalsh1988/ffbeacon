/** The matchup table before a player's game has kicked off. */
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MatchupTable } from "./matchup-table";

const player = {
  sleeperId: "1",
  name: "Sam Test",
  position: "TE",
  team: "DET",
  injuryStatus: null,
  nflOpponent: "SF",
  nflIsHome: true,
  projected: 13.7,
  actual: null,
  notPlayedYet: true,
};

const slot = {
  token: "TE",
  label: "TE",
  description: "tight end",
  group: "TE",
  projectable: true,
  order: 0,
};

const view = {
  week: 16,
  isFinal: false,
  resultsVisible: true,
  away: null,
  home: {
    teamName: "Team One",
    slots: [{ slot, player }],
    scoredTotal: 50,
    projectedTotal: 110,
    unprojectedSlots: 0,
  },
};

describe("MatchupTable before a player's game", () => {
  it("says so in the cell, the button name and the note, never 0.0", () => {
    const html = renderToStaticMarkup(
      createElement(MatchupTable, {
        view,
        playoffs: false,
      } as unknown as ComponentProps<typeof MatchupTable>),
    );
    expect(html).toContain(">Not played yet<");
    expect(html).toContain("not played yet");
    expect(html).toContain("shows Not played yet.");
    expect(html).not.toContain("0.0 proj");
    expect(html).not.toContain(">0.0<");
  });
});
