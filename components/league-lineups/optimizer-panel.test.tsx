import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { LineupMove, LineupOptimization, LineupPlayer } from "@/lib/league-lineups/types";
import { OptimizerPanel } from "./optimizer-panel";

const compare = { sleeperLeagueId: "900", sleeperRosterId: 3 };
const LINK_TEXT = "Compare in Who Should I Start";

function player(name: string, position = "WR"): LineupPlayer {
  return { sleeperId: name, name, position } as LineupPlayer;
}

function move(over: Partial<LineupMove> = {}): LineupMove {
  return {
    inPlayer: player("Ann Able"),
    outPlayer: player("Bo Baker", "RB"),
    slotLabel: "FLEX",
    slotDescription: "flex",
    pointsGained: 4.2,
    requiresRosterMove: false,
    ...over,
  };
}

function optimization(moves: LineupMove[]): LineupOptimization {
  return {
    setTotal: 100,
    optimalTotal: 104.2,
    pointsLeftOnBench: 4.2,
    efficiency: 0.96,
    moves,
    unlistedGain: 0,
    ungradedSlotCount: 0,
    unavailable: false,
  };
}

function render(
  moves: LineupMove[],
  props: { compare?: typeof compare; isFinal?: boolean } = { compare },
) {
  return renderToStaticMarkup(
    <OptimizerPanel
      optimization={optimization(moves)}
      isFinal={props.isFinal ?? false}
      week={5}
      compare={props.compare}
    />,
  );
}

describe("OptimizerPanel Who Should I Start link", () => {
  it("opens the tool with the two players, the league and the roster", () => {
    const html = render([move()]);
    expect(html).toContain(
      'href="/tools/who-should-i-start?p=Ann+Able%2CBo+Baker&amp;league=900&amp;roster=3&amp;week=5"',
    );
    expect(html).toContain(LINK_TEXT);
    expect(html).toContain(": Ann Able and Bo Baker");
    expect(html).toContain("min-h-11");
  });

  it("gives one link to each swap that replaces a player", () => {
    const html = render([move(), move({ inPlayer: player("Cy Cole"), outPlayer: null })]);
    expect(html.split(LINK_TEXT)).toHaveLength(2);
  });

  it("has no link for an empty slot or a position the tool does not compare", () => {
    expect(render([move({ outPlayer: null })])).not.toContain(LINK_TEXT);
    expect(render([move({ outPlayer: player("Di Dunn", "LB") })])).not.toContain(LINK_TEXT);
    expect(render([move({ inPlayer: player("Di Dunn", "DL") })])).not.toContain(LINK_TEXT);
  });

  it("has no link when the page passes no league, or on a settled week", () => {
    expect(render([move()], {})).not.toContain(LINK_TEXT);
    expect(render([move()], { compare, isFinal: true })).not.toContain(LINK_TEXT);
  });

  it("leaves the swap's own words and figures as they were", () => {
    const without = render([move()], {});
    const withLink = render([move()]);
    expect(withLink.replace(/<a [^>]*who-should-i-start.*?<\/a>/, "")).toBe(without);
  });
});
