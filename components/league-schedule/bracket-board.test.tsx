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
    expect(html).toContain('61.3<span class="sr-only"> points</span>');
    expect(html).toContain("The lower score moves on. The last team left finishes last.");
    expect(html).toContain('Game 1<span class="sr-only">: Alder vs Birch</span>');
    expect(html).toContain("/leagues/1/matchups/15/1");
    expect(html).toContain("Your team");
    expect(html).toContain("Score not available");
    expect(html).not.toMatch(/\bWon\b|Seed/);
  });

  it("puts the outcome in words on the advancing team's row", () => {
    const html = render({ championship, losers: view({}) });
    // After Alder's name and before its points, so ahead of Birch's row.
    expect(html).toMatch(/Alder<\/p>.*Finishes last<\/span>.*61\.3<span.*Birch<\/p>/);
    expect(html.split("Finishes last")).toHaveLength(2);
  });

  it("heads the toilet bowl with a dashed rule and says what it is played for", () => {
    const html = render({ championship, losers: view({}) });
    expect(html).toMatch(/<header class="[^"]*border-dashed[^"]*">/);
    expect(html).toContain("Playing to avoid last place");
    expect(html).toContain("Playing for the title");
  });

  it("sets the championship game apart and reads each seed chip as a seed", () => {
    const final: BracketGame = { ...game, label: "Championship", advancingTag: "Champion" };
    const ready = view({
      style: "championship",
      entrants: [{ team: slot(1, "Alder", null).team!, seed: 1, status: "Champion" }],
      rounds: [
        { round: 1, label: "Final, week 15", cells: [{ type: "game", game: final }], places: [] },
      ],
    });
    const html = render({ championship: ready, losers: view({ state: "empty" }) });
    expect(html).toContain('<article class="band w-full border-2 border-t-6 border-lamp p-4">');
    expect(html).toContain("ss-tag-lamp");
    // The name is a display line with a trophy, not a second small tag.
    expect(html).toMatch(
      /<p class="ss-display[^"]*text-2xl[^"]*"><svg[^>]*aria-hidden="true".*?<\/svg>Championship<\/p>/,
    );
    expect(html).not.toMatch(/ss-tag[^"]*">Championship</);
    expect(html).toContain('<span class="sr-only">Seed </span>1</span> Alder');
    const plain = render({ championship, losers: view({}) });
    expect(plain).not.toContain("border-lamp");
  });

  const twoRounds = (style: BracketView["style"], byeFeeds: boolean) =>
    view({
      style,
      rounds: [
        {
          round: 1,
          label: "Round 1, week 15",
          cells: [
            { type: "bye", team: slot(3, "Cedar", null).team!, feedsNext: byeFeeds },
            { type: "game", game: { ...game, feedsNext: true } },
          ],
          places: [],
        },
        {
          round: 2,
          label: "Final, week 16",
          cells: [{ type: "game", game: { ...game, number: 2, feederOffsets: [-0.3, 0.2] } }],
          places: [],
        },
      ],
    });
  /** The classes of the decorative lines on one side of a row. */
  const lines = (html: string, side: string) =>
    [...html.matchAll(/<span aria-hidden="true" class="([^"]*)"/g)]
      .map((m) => m[1])
      .filter((c) => c.includes(side));

  it("draws connectors solid for the title and dashed for a losers bracket", () => {
    const solid = render({
      championship: twoRounds("championship", true),
      losers: view({ state: "empty" }),
    });
    const dashed = render({ championship, losers: twoRounds("toilet", true) });
    for (const side of ["-right-4", "-left-4"]) {
      expect(lines(solid, side).length).toBeGreaterThan(0);
      expect(lines(solid, side).join(" ")).not.toContain("border-dashed");
      expect(lines(dashed, side).every((c) => c.includes("border-dashed"))).toBe(true);
    }
    // The phone rail ends at the last row; a lone row has none.
    expect(solid.split("-bottom-4")).toHaveLength(2);
    expect(solid.split("h-[34px]")).toHaveLength(2);
  });

  it("draws a line out of a bye only when it leads somewhere", () => {
    const out = (byeFeeds: boolean) =>
      lines(render({ championship, losers: twoRounds("toilet", byeFeeds) }), "-right-4").length;
    expect(out(true)).toBe(2);
    expect(out(false)).toBe(1);
    expect(render({ championship, losers: twoRounds("toilet", true) })).toContain(
      "Cedar has a bye.",
    );
  });

  it("totals a two week game and keeps Final a plain tag", () => {
    const long: BracketGame = {
      ...game,
      slots: [
        {
          ...slot(1, "Alder", 130.5),
          weeks: [
            { week: 15, points: 70 },
            { week: 16, points: 60.5 },
          ],
        },
        {
          ...slot(2, "Birch", 80),
          weeks: [
            { week: 15, points: 80 },
            { week: 16, points: null },
          ],
        },
      ],
    };
    const round = {
      round: 1,
      label: "Final, weeks 15 and 16",
      cells: [{ type: "game" as const, game: long }],
      places: [],
    };
    const html = render({ championship, losers: view({ rounds: [round] }) });
    expect(html).toContain(
      '<span class="ss-label">Total</span> 130.5<span class="sr-only"> points</span>',
    );
    expect(html).toContain(
      '<span class="ss-label">So far</span> 80.0<span class="sr-only"> points</span>',
    );
    expect(html).toContain("Week 16: score not available");
    expect(html).toContain('<span class="ss-tag">Final</span>');
  });

  it("marks your own team on the advancing row", () => {
    const html = render({ championship, losers: view({}) });
    expect(html).toContain('Finishes last</span><span class="ss-tag">Your team</span>');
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
