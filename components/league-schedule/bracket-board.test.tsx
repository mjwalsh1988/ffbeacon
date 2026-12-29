import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BracketGame, BracketSlot, BracketView } from "@/lib/league-schedule/bracket";
import { BracketBoard } from "./bracket-board";

const slot = (rosterId: number, teamName: string, points: number | null): BracketSlot => ({
  team: { rosterId, teamName, ownerHandle: null, avatarId: null },
  placeholder: "Team not set yet",
  weeks: [{ week: 15, points }],
  total: points,
});

const game: BracketGame = {
  number: 1,
  weeks: [15],
  label: "Last place game",
  slots: [slot(1, "Alder", 61.3), slot(2, "Birch", null)],
  status: "final",
  advancing: 1,
  advancingTag: "Finishes last",
  sentence: "Alder finishes last. Birch is out of the toilet bowl and finishes next to last.",
  matchup: { week: 15, rosterId: 1 },
  feederOffsets: [],
  feedsNext: false,
};

const view = (over: Partial<BracketView>): BracketView => ({
  style: "toilet",
  state: "ready",
  playoffWeekStart: 15,
  entrants: [{ team: slot(1, "Alder", null).team!, seed: null, status: "Finished last" }],
  rounds: [{ round: 1, label: "Final, week 15", cells: [{ type: "game", game }], places: [] }],
  ...over,
});

const render = (brackets: { championship: BracketView; losers: BracketView } | null) =>
  renderToStaticMarkup(
    <BracketBoard brackets={brackets} sleeperLeagueId="1" linkUsername={null} ownRosterId={1} />,
  );

const championship = view({ style: "championship", state: "not_started", entrants: [], rounds: [] });

describe("BracketBoard", () => {
  it("keeps the heading order, one text node per figure and toilet bowl words", () => {
    const html = render({ championship, losers: view({}) });
    expect([...html.matchAll(/<h([1-6])/g)].map((m) => Number(m[1]))).toEqual([2, 2, 3, 3, 4]);
    expect(html.split("61.3")).toHaveLength(2);
    expect(html).toContain("61.3 points");
    expect(html).toContain("The lower score moves on. The last team left finishes last.");
    expect(html).toContain("Game 1: Alder vs Birch");
    expect(html).toContain("/leagues/1/matchups/15/1");
    expect(html).toContain("Your team");
    // On Alder's row, ahead of Birch's.
    expect(html).toMatch(/Finishes last<\/span>.*61\.3 points.*Birch/);
    expect(html).toContain("Score not available");
    expect(html).not.toMatch(/\bWon\b|Seed/);
  });

  it("says the empty, failed, early and no playoff states in words", () => {
    expect(render({ championship, losers: view({ state: "failed" }) })).toContain(
      "We could not read this bracket from Sleeper. Open the page again in a few minutes.",
    );
    const html = render({ championship, losers: view({ state: "empty" }) });
    expect(html).toContain("The bracket is set when the playoffs start in week 15.");
    expect(html).toContain("This league has no toilet bowl.");
    expect(render(null)).toContain("This league plays no playoff bracket");
  });
});
