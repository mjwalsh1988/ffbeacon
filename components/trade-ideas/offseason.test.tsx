import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TradeFinder } from "@/components/trade-finder";
import { TradeFinderCard } from "@/components/trade-finder-card";
import type { TradeSuggestion } from "@/lib/trade-finder/types";
import type { TradeImpact, TeamImpact } from "@/lib/trade-impact/types";
import { dropPitchSeasonSentences, dropSeasonSentences } from "./season-text";
import { TradeVerdict } from "./trade-verdict";
import { YourTeamPanel } from "./your-team-panel";

vi.mock("@/app/actions/trade-finder", () => ({}));
vi.mock("@/app/actions/trade-impact", () => ({}));

/** Every label that only means something while there are weeks left. */
const HIDDEN = [
  "projected",
  "projection",
  "playoff",
  "title odds",
  "pts/wk",
  "points a week",
  "lineup",
  "weakest",
  "schedule",
  "power pulse",
  "your season",
  "them: ",
  "positional war",
  "weeks left",
];

/** The words a reader meets: tags go, accessible names stay. */
function words(html: string): string {
  const names = [...html.matchAll(/(?:aria-label|title)="([^"]*)"/g)].map((m) => m[1]);
  return (
    [html.replace(/<[^>]+>/g, " "), ...names]
      .join(" ")
      .toLowerCase()
      // Where a future pick is expected to land stays: it is what prices it.
      .replaceAll("projected mid in the round", "")
  );
}

function expectNoSeasonWords(html: string) {
  const text = words(html);
  for (const label of HIDDEN) expect(text).not.toContain(label);
}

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

const side = {
  valueDelta: 500,
  lineupDelta: 3.1,
  winsDelta: 0.8,
  ageDelta: -1,
  pickCountDelta: 0,
};

const suggestion = {
  key: "k1",
  headline: "Alpha for Bravo",
  counterparty: { rosterId: 2, teamName: "Team B", ownerHandle: null, statusLabel: "Contender" },
  incoming: [player("p1", "Alpha One", 3000)],
  outgoing: [player("p2", "Bravo Two", 2500)],
  valueTotals: { valueIn: 3000, valueOut: 2500 },
  mine: side,
  theirs: side,
  myBefore: null,
  acceptance: "likely",
  tendencyNotes: [],
  rationale: "Ranked on value. Your lineup is short at RB, about 2.0 points a week behind.",
  whyYou: "Your starting lineup gains 3.1 points a week. You come out 500 points of trade value ahead.",
  whyThem: "Team B in the middle of the pack, with no strong pull either way. They finish 500 points of value ahead.",
  pitch: "What do you think of this?\n\nIt adds 2.0 points a week to your starting lineup. On value it is close to even both ways.",
  caveats: ["No weekly projections are loaded for this league yet, so this deal is measured on trade value alone."],
} as unknown as TradeSuggestion;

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

const verdict = (seasonOver: boolean) =>
  renderToStaticMarkup(
    <TradeVerdict
      impact={impact}
      myTeamLabel="Team A"
      theirTeamLabel="Team B"
      sleeperLeagueId="1"
      seasonOver={seasonOver}
    />,
  );

const finder = (seasonComplete: boolean, isDynasty: boolean) =>
  renderToStaticMarkup(
    <TradeFinder
      mode="league"
      isSignedIn={false}
      sleeperLeagueId="1"
      myRosterId={1}
      isDynasty={isDynasty}
      seasonComplete={seasonComplete}
      defaultStrategy="contender"
      initial={{
        suggestions: [suggestion],
        grades: [null],
        savedKeys: [],
        meta: {
          leagueName: "L",
          formatDisplay: "Dynasty PPR",
          sourceDisplay: "FF Beacon",
          pickSourceDisplay: null,
          consideredTeams: 11,
          lineupUnavailable: seasonComplete,
          beyondWindow: 0,
          notice: null,
        },
      }}
    />,
  );

describe("a league that carries over, after its season", () => {
  it.each([true, false])("renders the finder with no season figure (dynasty %s)", (isDynasty) => {
    const html = finder(true, isDynasty);
    expect(html).toContain("Alpha for Bravo");
    expect(html).toContain("trade value you gain");
    expect(html).toContain(">Search<");
    expect(html).not.toContain("What the ranking");
    expectNoSeasonWords(html);
  });

  it("judges a trade on value alone, with no season figure", () => {
    const html = verdict(true);
    expect(html).toContain("You gain trade value");
    expect(html).toContain("What the assets are worth");
    expect(html).toContain("2027");
    expect(html).not.toContain('role="tab"');
    expect(html).not.toContain("Rest of season");
    expectNoSeasonWords(html);
  });

  it("keeps only value rank in the team panel", () => {
    const base = {
      teamName: "Team A",
      pulseRank: 1,
      pulseScore: 80,
      teamCount: 12,
      statusLabel: "Contender",
      projectedWins: 9,
      projectedLosses: 5,
      playoffOdds: 1,
      weakestSlot: { label: "RB, X", points: 1 },
      seasonComplete: true,
    };
    const html = renderToStaticMarkup(<YourTeamPanel {...base} valueRank={2} />);
    expect(html).toContain("Value rank");
    expectNoSeasonWords(html);
    expect(renderToStaticMarkup(<YourTeamPanel {...base} valueRank={null} />)).toBe("");
  });
});

describe("in season", () => {
  it("shows the season figures on the finder, card and verdict", () => {
    expect(words(finder(false, true))).toContain("what the ranking should chase");
    expect(words(finder(false, false))).toContain("what the ranking chases");
    const card = words(
      renderToStaticMarkup(
        <TradeFinderCard
          suggestion={suggestion}
          grade={null}
          sleeperLeagueId="1"
          linkUsername={null}
          headingId="h"
        />,
      ),
    );
    for (const label of ["projected wins added", "pts/wk", "points a week", "them: "]) {
      expect(card).toContain(label);
    }
    const text = words(verdict(false));
    for (const label of ["projected", "playoff", "title odds", "your season", "power pulse"]) {
      expect(text).toContain(label);
    }
  });
});

describe("dropSeasonSentences", () => {
  it("keeps names with initials and the sentences about value", () => {
    expect(
      dropSeasonSentences("You send A.J. Brown. Your lineup gains points. It is even."),
    ).toBe("You send A.J. Brown. It is even.");
  });

  it.each([
    "In Rebuild mode this ranking leads on value, youth and picks.",
    "In Compete mode this ranking leads on projected wins and lineup points.",
  ])("drops the mode opener: %s", (opener) => {
    expect(dropSeasonSentences(`${opener} It is even.`)).toBe("It is even.");
  });

  it("leaves the mode opener off a finished season's card only", () => {
    const rationale = "In Rebuild mode this ranking leads on value, youth and picks. It is even.";
    const card = (seasonOver: boolean) =>
      renderToStaticMarkup(
        <TradeFinderCard
          suggestion={{ ...suggestion, rationale }}
          grade={null}
          sleeperLeagueId="1"
          linkUsername={null}
          headingId="h"
          seasonOver={seasonOver}
        />,
      );
    expect(card(true)).not.toContain("this ranking leads on");
    expect(card(true)).toContain("It is even.");
    expect(card(false)).toContain("this ranking leads on");
  });
});

describe("the all-leagues finder, a finished league's deal", () => {
  const html = (league: object) =>
    renderToStaticMarkup(
      <TradeFinder
        mode="portfolio"
        isSignedIn={false}
        initial={{
          suggestions: [{ ...suggestion, league } as TradeSuggestion],
          grades: [null],
          savedKeys: [],
          meta: undefined as never,
        }}
      />,
    );
  const league = {
    sleeperLeagueId: "1",
    name: "L",
    formatDisplay: "Dynasty PPR",
    sourceDisplay: "KTC",
    pickSourceDisplay: null,
  };

  it("takes the season from the deal's own league", () => {
    // The deal only: the mode toggle above it belongs to the whole walk.
    const deal = (page: string) => page.slice(page.indexOf("Previous trade"));
    expectNoSeasonWords(deal(html({ ...league, seasonComplete: true })));
    expect(words(deal(html(league)))).toContain("points a week");
  });

  it("says which picks were borrowed, once", () => {
    const text = html({ ...league, pickSourceDisplay: "FF Beacon", pickSourcePartial: true });
    expect(
      text.split("Some draft pick values are from FF Beacon. KTC does not price every pick."),
    ).toHaveLength(2);
  });
});

describe("dropPitchSeasonSentences", () => {
  it("keeps the opening that names the trade, whatever a pick label says", () => {
    const opening = "Would you take my 2027 R1 (via @lineupking) for Alpha One?";
    expect(
      dropPitchSeasonSentences(`${opening}\n\nIt adds 2.0 points a week to your lineup. It is even.`),
    ).toBe(`${opening}\n\nIt is even.`);
  });
});

describe("the order of the two sides on a suggestion", () => {
  it("lists what you send before what you receive", () => {
    const html = renderToStaticMarkup(
      <TradeFinderCard
        suggestion={suggestion}
        grade={null}
        sleeperLeagueId="1"
        linkUsername={null}
        headingId="h"
      />,
    );
    const send = html.indexOf('aria-label="You send, ');
    expect(send).toBeGreaterThan(-1);
    expect(html.indexOf('aria-label="You receive, ')).toBeGreaterThan(send);
  });

  it("asks for what you send before what you receive in the finder", () => {
    const html = renderToStaticMarkup(
      <TradeFinder
        mode="league"
        isSignedIn={false}
        sleeperLeagueId="1"
        myRosterId={1}
        availablePositions={["QB", "RB"]}
        myPlayers={[{ playerId: "p2", label: "Bravo Two", group: "Team A" }]}
        theirPlayers={[{ playerId: "p1", label: "Alpha One", group: "Team B" }]}
      />,
    );
    const before = (first: string, second: string) => {
      const at = html.indexOf(first);
      expect(at).toBeGreaterThan(-1);
      expect(html.indexOf(second)).toBeGreaterThan(at);
    };
    before("Positions you are willing to send", "Positions you want to receive");
    before("Players you would move", "Players you want");
  });
});
