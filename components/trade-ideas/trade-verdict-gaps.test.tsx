import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { TradeImpact, TeamImpact } from "@/lib/trade-impact/types";
import { TradeVerdict } from "./trade-verdict";
import { simulationGapSentence } from "@/lib/trade-impact/reasons";

vi.mock("@/app/actions/trade-finder", () => ({}));
vi.mock("@/app/actions/trade-impact", () => ({}));

const player = (id: string, name: string, value: number) => ({
  kind: "player" as const,
  playerId: id,
  sleeperId: null,
  name,
  position: "RB",
  team: "PHI",
  value,
  age: 24,
  projPoints: 14.2,
});



const team: TeamImpact = {
  rosterId: 1,
  teamName: "Team A",
  statusKey: "competitor",
  statusLabel: "Contender",
  pulseRank: 1,
  valueBefore: 10000,
  valueAfter: 10500,
  valueDelta: 500,
  ageDelta: -1,
  pickCountDelta: 1,
  lineupBefore: 100,
  lineupAfter: 103,
  lineupDelta: 3,
  weeks: [],
  weeksImproved: 2,
  weeksWorsened: 0,
  incomingStartWeeks: { p1: 3 },
  projectedWinsBefore: 8,
  projectedWinsAfter: 9,
  playoffOddsBefore: 0.5,
  playoffOddsAfter: 0.6,
  titleOddsBefore: 0.1,
  titleOddsAfter: 0.2,
  positionBefore: { RB: 20 },
  positionAfter: { RB: 25 },
  incoming: [
    { ...player("p1", "Alpha One", 3000), isInactive: false },
    {
      kind: "pick",
      key: "pick:2027:1:2",
      label: "2027 R1 Mid",
      season: 2027,
      round: 1,
      pickPosition: "mid",
      originalRosterId: 2,
      isOwnPick: false,
      originalOwnerHandle: null,
      originalTeamName: "Team B",
      positionEstimated: true,
      value: 1000,
    },
  ],
  outgoing: [{ ...player("p2", "Bravo Two", 2500), isInactive: true }],
};

const impact: TradeImpact = {
  mine: team,
  theirs: { ...team, teamName: "Team B" },
  reasons: [
    { kind: "lineup-gain", label: "Lineup gains points", detail: "Your starting lineup gains.", tone: "good" },
    { kind: "direction-fit", label: "Fits your direction", detail: "You are ranked 1st by Power Pulse.", tone: "good" },
    { kind: "value-gain", label: "You gain trade value", detail: "You come out ahead.", tone: "good" },
    { kind: "their-side", label: "What they get", detail: "plus 3.0 points a week in their lineup", tone: "neutral" },
  ],
  caveats: ["This league has no remaining games, so the odds figures are unavailable."],
  grade: null,
  gaps: { lineup: false, simulation: false, picks: false },
  weeksConsidered: 3,
  isDynasty: true,
  formatDisplay: "Dynasty PPR",
  sourceDisplay: "FF Beacon",
  pickSourceDisplay: null,
  leagueKind: "dynasty",
  strategy: "value",
  strategyReason: "Compete, because Power Pulse has your team contending.",
};


const render = (gaps: TradeImpact["gaps"]) =>
  renderToStaticMarkup(
    <TradeVerdict
      impact={{ ...impact, gaps, caveats: [] }}
      myTeamLabel="Team A"
      theirTeamLabel="Team B"
      sleeperLeagueId="1"
      seasonOver={false}
    />,
  );

describe("missing season odds", () => {
  it("shows the other team no playoff odds tile in a chopped league", () => {
    const html = render({ lineup: false, simulation: true, picks: false, simulationCause: "chopped" });
    expect(html).toContain("Their value");
    expect(html).not.toContain("Their playoff odds");
  });

  it("does not claim the season is out of games when the odds are not built", () => {
    const html = render({ lineup: false, simulation: true, picks: false, simulationCause: "not-built" });
    expect(html).toContain("Their playoff odds");
    expect(html).toContain("Projections for every team in this league are not built yet");
    expect(html).not.toContain("no remaining games");
  });

  it.each([
    ["out-of-date", "are out of date"],
    ["engine-switch", "rebuilt on a new projection source"],
    ["season-over", "no remaining games"],
  ] as const)("gives the %s reason on the odds tiles", (simulationCause, words) => {
    const html = render({ lineup: false, simulation: true, picks: false, simulationCause });
    expect(html).toContain(words);
  });

  it("never tells a chopped league that its games ran out", () => {
    const html = render({ lineup: false, simulation: true, picks: false, simulationCause: "chopped" });
    expect(html).toContain("We could not work out survival odds for this week.");
    expect(html).not.toContain("no remaining games");
    expect(simulationGapSentence("chopped")).toContain("A chopped league is played for survival");
  });
});

describe("the value gap", () => {
  const sides = (value?: TradeImpact["value"]) =>
    renderToStaticMarkup(
      <TradeVerdict
        impact={{
          ...impact,
          value,
          mine: {
            ...team,
            incoming: [{ ...player("p1", "Alpha One", 6000), isInactive: false }],
            outgoing: [{ ...player("p2", "Bravo Two", 4000), isInactive: false }],
          },
        }}
        myTeamLabel="Team A"
        theirTeamLabel="Team B"
        sleeperLeagueId="1"
        seasonOver
      />,
    );
  const gapTile = (html: string) => /Gap<\/dt>.*?<\/dd>/.exec(html)![0];

  it("is the same share of both sides the call uses", () => {
    const html = sides();
    expect(gapTile(html)).toContain("20%");
    expect(gapTile(html)).toContain("Your way");
    expect(html).not.toContain("33%");
    expect(html).not.toContain("adjustment for package size");
  });

  it("follows the adjusted totals, and says they are adjusted", () => {
    const html = sides({ valueIn: 4500, valueOut: 5500, adjustment: 1500 } as never);
    expect(gapTile(html)).toContain("10%");
    expect(gapTile(html)).toContain("Their way");
    expect(html).toContain("The gap includes an adjustment for package size");
    expect(html).toContain("The value totals at the top of the page include the same");
  });
});

describe("the Signal Check opinion", () => {
  it("says what the reader sends and receives, and says the verdict once", () => {
    const html = renderToStaticMarkup(
      <TradeVerdict
        impact={{
          ...impact,
          grade: {
            verdictLabel: "Side B wins by 12% of total trade value.",
            favours: "them",
            confidenceLabel: null,
            tradeShapeLabel: null,
            explanation:
              "Side B wins by 12% of total trade value. Side B receives the strongest individual asset in the deal.",
            formatDisplay: "Dynasty PPR",
          },
        }}
        myTeamLabel="Team A"
        theirTeamLabel="Team B"
        sleeperLeagueId="1"
        seasonOver={false}
      />,
    );
    expect(html).not.toMatch(/Side [AB]/);
    expect(html.match(/What you send is worth more by 12% of total trade value\./g)).toHaveLength(1);
    expect(html).toContain(">What you send includes the strongest individual asset in the deal.<");
  });
});

describe("the note under the verdict with no weeks to price", () => {
  const note = (simulationCause: TradeImpact["gaps"]["simulationCause"]) =>
    renderToStaticMarkup(
      <TradeVerdict
        impact={{
          ...impact,
          weeksConsidered: 0,
          gaps: { lineup: true, simulation: true, picks: false, simulationCause },
          caveats: [],
        }}
        myTeamLabel="Team A"
        theirTeamLabel="Team B"
        sleeperLeagueId="1"
        seasonOver={false}
      />,
    );
  const last = (html: string) => /<p class="text-xs leading-relaxed text-ink-subtle">(.*?)<\/p>/.exec(html)?.[1];

  it.each([
    ["season-over", "No games are left in this league"],
    ["playoffs", "the playoffs are under way"],
    ["playoffs-out", "no title left to play for"],
    ["not-started", "no schedule yet"],
    ["no-projections", "No projections are loaded"],
  ] as const)("gives the %s reason", (cause, words) => {
    expect(last(note(cause))).toContain(words);
  });

  it("draws no empty paragraph for a chopped league", () => {
    expect(note("chopped")).not.toContain('<p class="text-xs leading-relaxed text-ink-subtle"></p>');
  });
});

describe("lineup and odds wording", () => {
  const out = (gaps: TradeImpact["gaps"]) =>
    renderToStaticMarkup(
      <TradeVerdict
        impact={{
          ...impact,
          mine: { ...team, lineupDelta: null, weeks: [] },
          theirs: { ...team, teamName: "Team B", lineupDelta: null },
          gaps,
          caveats: [],
        }}
        myTeamLabel="Team A"
        theirTeamLabel="Team B"
        sleeperLeagueId="1"
        seasonOver={false}
      />,
    );

  it("never blames projections once no games are left", () => {
    const html = out({ lineup: true, simulation: true, picks: false, simulationCause: "season-over" });
    expect(html).toContain("No games are left in this league, so lineup impact is unavailable.");
    expect(html).not.toContain("No weekly projections");
  });

  it("shows no playoff or title figure in a league with no playoffs", () => {
    const html = out({ lineup: false, simulation: false, picks: false, noPlayoffs: true });
    expect(html).not.toMatch(/[Pp]layoff|[Tt]itle odds/);
  });
});

describe("the other team's missing lineup", () => {
  const theirs = (gaps: TradeImpact["gaps"]) =>
    renderToStaticMarkup(
      <TradeVerdict
        impact={{ ...impact, theirs: { ...team, teamName: "Team B", lineupDelta: null }, gaps, caveats: [] }}
        myTeamLabel="Team A"
        theirTeamLabel="Team B"
        sleeperLeagueId="1"
        seasonOver={false}
      />,
    );

  it("says they are out only when they are", () => {
    const base = { lineup: true, simulation: true, picks: false, readerOut: true } as const;
    expect(theirs(base)).not.toContain("They have no title left");
    expect(theirs({ ...base, theirOut: true })).toContain("They have no title left");
  });

  it("names the last week the projected wins count in a league with no playoffs", () => {
    const html = theirs({
      lineup: false,
      simulation: false,
      picks: false,
      noPlayoffs: true,
      oddsThroughWeek: 14,
    });
    expect(html).toContain("The projected wins count games through week 14.");
  });
});

describe("the order of the two sides", () => {
  const html = renderToStaticMarkup(
    <TradeVerdict
      impact={impact}
      myTeamLabel="Team A"
      theirTeamLabel="Team B"
      sleeperLeagueId="1"
      seasonOver
    />,
  ).replaceAll("<!-- -->", "");
  const inOrder = (first: string, second: string, from = 0) => {
    const at = html.indexOf(first, from);
    expect(at).toBeGreaterThan(-1);
    expect(html.indexOf(second, from)).toBeGreaterThan(at);
  };

  it("shows what you send before what you receive under the call", () => {
    inOrder('aria-label="You send, from Team A"', 'aria-label="You receive, from Team B"');
  });

  it("puts the other team's share and the value out first on the balance bar", () => {
    inOrder("Team B gets ", "You get ", html.indexOf("Value balance"));
    inOrder("value out", "value in");
  });

  it("shows what you send before what you receive on the value panel", () => {
    inOrder('aria-label="You send, 1 asset', 'aria-label="You receive, 2 assets');
    inOrder(">Value out</dt>", ">Value in</dt>");
  });
});
