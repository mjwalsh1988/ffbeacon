import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TransactionRow, type TransactionRowData } from "./transaction-row";
import type { TradeAnalysis } from "@/lib/trade-analyzer";

const analysis: TradeAnalysis = {
  sides: [
    {
      rosterId: 1,
      teamName: "Team One",
      ownerHandle: null,
      players: [
        {
          sleeperId: "1",
          playerId: "p",
          name: "Unpriced Player",
          position: "WR",
          team: "DET",
          value: 0,
          noValue: true,
          unpriced: false,
          unresolved: false,
        },
      ],
      picks: [
        {
          season: 2029,
          round: 4,
          pickPosition: "early",
          positionEstimated: true,
          originalRosterId: 2,
          slot: null,
          pickLabel: null,
          value: 0,
          noValue: true,
        },
      ],
      totalValue: 0,
    },
  ],
  combinedValue: 0,
  noPricedSide: false,
  hasMissingValues: true,
  partial: false,
  unpricedCount: 0,
  unresolvedCount: 0,
  context: {
    formatSlug: "dynasty-ppr-sflex",
    formatDisplay: "Dynasty PPR Superflex",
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

describe("TransactionRow, a trade Signal Check did not grade", () => {
  const render = (sides: number) =>
    renderToStaticMarkup(
      <TransactionRow
        data={{
          ...data,
          analysis: {
            ...analysis,
            sides: Array.from({ length: sides }, (_, i) => ({
              ...analysis.sides[0],
              rosterId: i + 1,
              teamName: `Team ${i + 1}`,
              totalValue: 1000 * (i + 1),
            })),
          },
        }}
        sleeperLeagueId="123"
      />,
    );

  it("shows totals and No verdict, never a winner or an even trade", () => {
    const two = render(2);
    expect(two).toContain("No verdict");
    expect(two).toContain("Signal Check could not grade this trade");
    expect(two).toContain("2,000");
    expect(two).not.toMatch(/won the trade|edge to|Even trade/);
  });

  it("says why for a one-sided and a three-team trade", () => {
    expect(render(1)).toContain("Only one team received players or picks");
    expect(render(1)).not.toContain("Even trade");
    expect(render(3)).toContain("three or more teams are not graded");
  });

  it("says in words when the values could not be loaded", () => {
    const html = renderToStaticMarkup(
      <TransactionRow data={{ ...data, analysis: null, valuesFailed: true }} sleeperLeagueId="123" />,
    );
    expect(html).toContain("We could not load the grade for this trade.");
  });
});

describe("TransactionRow, unpriced assets", () => {
  const html = renderToStaticMarkup(<TransactionRow data={data} sleeperLeagueId="123" />);

  it("says No market value once per asset, with no dash or hidden copy", () => {
    expect(html.match(/>No market value</g)).toHaveLength(2);
    expect(html).not.toContain("value not available");
    expect(html).not.toContain(">-<");
  });

  it("words an estimated slot as a projection", () => {
    expect(html).toContain(">projected early<");
    expect(html).toContain("round pick (projected early)");
  });
});

describe("TransactionRow, a pick traded outside dynasty", () => {
  const html = renderToStaticMarkup(
    <TransactionRow
      data={{
        ...data,
        analysis: {
          ...analysis,
          unvaluedPicks: true,
          sides: [analysis.sides[0], { ...analysis.sides[0], rosterId: 2, teamName: "Team Two" }],
        },
      }}
      sleeperLeagueId="123"
    />,
  );

  it("says why there is no winner and never totals nothing as 0", () => {
    expect(html).toContain(
      "Draft picks have no market value outside dynasty leagues, so no winner is named.",
    );
    expect(html).toContain("Total: no market value");
    expect(html).not.toContain(">0<");
  });
});

describe("TransactionRow, a trade with FAAB in it", () => {
  const html = (id: string) =>
    renderToStaticMarkup(
      <TransactionRow
        data={{ ...data, sleeperTransactionId: id, waiverBudget: [{ sender: 1, receiver: 2, amount: 25 }] }}
        sleeperLeagueId="123"
      />,
    );

  it("shows the money and says the totals leave it out", () => {
    const out = html("t1");
    expect(out).toContain("FAAB transfer");
    expect(out).toContain("$25");
    expect(out).toContain("The totals above do not count FAAB.");
  });

  it("gives each transaction its own heading id", () => {
    expect(html("t1")).toContain('id="faab-heading-t1"');
    expect(html("t2")).toContain('id="faab-heading-t2"');
  });
});

describe("TransactionRow, spacing above FAAB", () => {
  it("is carried by the block, so it is the same under either trade card", () => {
    const out = renderToStaticMarkup(
      <TransactionRow
        data={{ ...data, waiverBudget: [{ sender: 1, receiver: 2, amount: 5 }] }}
        sleeperLeagueId="123"
      />,
    );
    expect(out).toContain('aria-labelledby="faab-heading-t1" class="mt-4 ');
  });
});
