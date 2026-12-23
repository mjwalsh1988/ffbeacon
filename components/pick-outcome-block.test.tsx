import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PickOutcomeBlock } from "./pick-outcome-block";
import { TransactionRow, type TransactionRowData } from "./transaction-row";
import { pickOutcomeKey, type PickOutcome } from "@/lib/pick-outcomes";
import type { TradeAnalysis, TradePick } from "@/lib/trade-analyzer";

const drafted: PickOutcome = {
  kind: "drafted",
  player: { name: "Rookie One", position: "WR", team: null, slug: "rookie-one-11", sleeperId: "11" },
};

const pick = (round: number): TradePick => ({
  season: 2026,
  round,
  pickPosition: "mid",
  originalRosterId: 7,
  slot: null,
  pickLabel: null,
  value: 100,
  noValue: false,
});

const analysis: TradeAnalysis = {
  sides: [
    {
      rosterId: 1,
      teamName: "Team One",
      ownerHandle: null,
      players: [],
      picks: [pick(1), pick(2)],
      totalValue: 200,
    },
  ],
  combinedValue: 200,
  noPricedSide: false,
  hasMissingValues: false,
  partial: false,
  unpricedCount: 0,
  unresolvedCount: 0,
  context: {
    formatSlug: "f",
    formatDisplay: "F",
    sourceSlug: "ktc",
    sourceDisplay: "KTC",
    pickSourceSlug: null,
    pickSourceDisplay: null,
  },
};

const data: TransactionRowData = {
  sleeperTransactionId: "t1",
  type: "trade",
  status: "complete",
  week: 1,
  season: 2026,
  createdAtSleeper: null,
  adds: null,
  drops: null,
  draftPicks: [],
  waiverBudget: [],
  playerLookup: {},
  rosterIdentities: {},
  analysis,
};

describe("PickOutcomeBlock", () => {
  it("links the drafted player and puts a missing team in words", () => {
    const html = renderToStaticMarkup(<PickOutcomeBlock outcome={drafted} />);
    expect(html).toContain("Drafted with this pick");
    expect(html).toContain('href="/players/rookie-one-11"');
    expect(html).toContain("WR, No NFL team");
  });

  it("shows plain text with no link when asked", () => {
    const html = renderToStaticMarkup(
      <>
        <PickOutcomeBlock outcome={drafted} noLinks />
        <PickOutcomeBlock
          outcome={{
            kind: "traded",
            tradedAt: null,
            href: "/leagues/1/transactions#tx-t2",
            players: [],
            picks: ["2027 2nd round pick"],
            faab: 0,
          }}
          noLinks
        />
      </>,
    );
    expect(html).toContain("Rookie One");
    expect(html).toContain("2027 2nd round pick");
    expect(html).not.toContain("href=");
  });

  it("lists what came back and names the later trade by date", () => {
    const html = renderToStaticMarkup(
      <PickOutcomeBlock
        outcome={{
          kind: "traded",
          tradedAt: "2027-03-03T17:00:00Z",
          href: "#tx-t2",
          players: [],
          picks: ["2027 2nd round pick"],
          faab: 12,
        }}
      />,
    );
    expect(html).toContain("Traded again for");
    expect(html).toContain("2027 2nd round pick");
    expect(html).toContain("$12 FAAB");
    expect(html).toContain('href="#tx-t2"');
    expect(html).toContain("See the trade from Mar 3, 2027");
  });
});

describe("used picks on a trade", () => {
  const outcomes = new Map<string, PickOutcome>([
    [pickOutcomeKey(2026, 1, 7, 1), drafted],
    [pickOutcomeKey(2026, 2, 7, 1), { kind: "unknown", reason: "no-result" }],
  ]);

  it("shows outcomes on an ungraded row, which claims no grade", () => {
    const html = renderToStaticMarkup(
      <TransactionRow data={data} sleeperLeagueId="1" pickOutcomes={outcomes} />,
    );
    expect(html).not.toContain("The grade uses");
    expect(html).toContain("We do not have this draft&#x27;s result.");
  });

  it("shows nothing extra for unused picks", () => {
    const html = renderToStaticMarkup(<TransactionRow data={data} sleeperLeagueId="1" />);
    expect(html).not.toContain("been used");
    expect(html).not.toContain("with this pick");
  });
});
