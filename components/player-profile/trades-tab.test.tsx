import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const LEAGUE_ID = "987654321000000001";
const LATER_TX = "333333333000000003";
const GRADED_TX = "111111111000000001";
const UNGRADED_TX = "222222222000000002";

/** A used pick that moved again: its outcome holds a league and transaction id. */
const tradedAgain = vi.hoisted(() => () => ({
  kind: "traded" as const,
  tradedAt: "2026-09-25T12:00:00Z",
  href: "/leagues/987654321000000001/transactions#tx-333333333000000003",
  players: [],
  picks: ["2027 1st round pick"],
  faab: 0,
}));

const trade = (transactionId: string) => ({
  transactionId,
  leagueRowId: "row-uuid-1",
  sleeperLeagueId: LEAGUE_ID,
  leagueName: "Secret League",
  formatDisplay: "Dynasty PPR",
  season: 2026,
  week: 3,
  createdAtSleeper: "2026-09-20T12:00:00Z",
  sides: [
    { rosterId: 1, sideLabel: "Team 1", players: [], picks: [] },
    {
      rosterId: 2,
      sideLabel: "Team 2",
      players: [],
      picks: [{ season: 2026, round: 1, pickPosition: null, label: "2026 1st", originalRosterId: 1 }],
    },
  ],
  isTwoTeam: true,
});

vi.mock("@/lib/player-profile-cache", () => ({
  findPlayerTradesCached: async () => [trade(GRADED_TX), trade(UNGRADED_TX)],
}));
vi.mock("@/lib/decision-values-names", () => ({
  loadDecisionValuesNames: async () => ({ decisionSourceName: "FF Beacon", readerSourceName: null }),
}));
vi.mock("@/lib/player-trade-grades", () => ({
  loadPlayerTradeGradesCached: async () => ({
    graded: new Map([
      [
        GRADED_TX,
        {
          view: {
            resultLabel: "Beacon Verdict",
            verdictLabel: "Near even",
            winnerSide: null,
            marginPct: 1,
            isNeutral: true,
            isBlowout: false,
            formatDisplay: "Dynasty PPR",
            explanation: "Close.",
            graded: true,
            sides: [
              {
                side: "a",
                teamLabel: "Team 1",
                assets: [{ name: "2026 1st", detail: null, value: null, noValue: false }],
                total: null,
              },
              { side: "b", teamLabel: "Team 2", assets: [], total: null },
            ],
          },
          assetMeta: {
            a: [{ kind: "pick", sleeperId: null, round: 1, season: 2026, originalRosterId: 1, ownerRosterId: 2 }],
            b: [],
          },
          startup: null,
        },
      ],
    ]),
    pickOutcomes: new Map([
      // The fallback card shows used picks too.
      [UNGRADED_TX, new Map([["2026:1:1:2", tradedAgain()]])],
      [GRADED_TX, new Map([["2026:1:1:2", tradedAgain()]])],
    ]),
    failedLeagues: new Set(),
  }),
}));

import { TradesTab } from "./trades-tab";
import { OverviewSidebar } from "./overview-sidebar";

/** Every key in the returned tree. Keys reach the page data though not the HTML. */
function keysOf(node: ReactNode, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const child of node) keysOf(child, out);
  } else if (isValidElement<{ children?: ReactNode }>(node)) {
    if (node.key !== null) out.push(node.key);
    keysOf(node.props.children, out);
  }
  return out;
}

const SECRETS = [LEAGUE_ID, GRADED_TX, UNGRADED_TX, LATER_TX, "row-uuid-1", "Secret League"];

describe("player page trade anonymity", () => {
  it("puts no league id, transaction id or share button on the page", async () => {
    const tree = await TradesTab({
      player: {} as never,
      context: {} as never,
      sleeperId: "99",
    });
    const html = renderToStaticMarkup(tree);

    expect(html).toContain("Near even");
    expect(html).toContain('id="tx-player-trade-1-card-heading"');
    expect(html.match(/Traded again for/g)).toHaveLength(2);
    expect(html).not.toContain("href=");
    const everything = `${html} ${keysOf(tree).join(" ")}`;
    for (const secret of SECRETS) expect(everything).not.toContain(secret);
    expect(html).not.toContain("Copy");
    expect(html).not.toContain("/api/og/trade/");
  });

  it("says recent trades could not be loaded, never that there are none", () => {
    const html = renderToStaticMarkup(
      OverviewSidebar({
        valuePoints: [],
        windowed: false,
        latestValue: null,
        trends: null,
        sourceDisplay: null,
        formatDisplay: "Dynasty PPR",
        position: "WR",
        scoringLabel: "PPR",
        finishes: [],
        projectionSummary: { season: null } as never,
        trades: null,
        focusSleeperId: "99",
        nowMs: 0,
      }),
    );
    expect(html).toContain("Recent trades could not be loaded. Reload the page to try again.");
    expect(html).not.toContain("No trades in our system");
  });

  it("puts none of them on the Overview tab's recent trades", () => {
    const tree = OverviewSidebar({
      valuePoints: [],
      windowed: false,
      latestValue: null,
      trends: null,
      sourceDisplay: null,
      formatDisplay: "Dynasty PPR",
      position: "WR",
      scoringLabel: "PPR",
      finishes: [],
      projectionSummary: { season: null } as never,
      trades: [trade(GRADED_TX), trade(UNGRADED_TX)] as never,
      pickOutcomes: new Map([[GRADED_TX, new Map([["2026:1:1:2", tradedAgain()]])]]),
      focusSleeperId: "99",
      nowMs: Date.parse("2026-10-01T00:00:00Z"),
    });
    const html = renderToStaticMarkup(tree);

    expect(html).toContain("Traded again for");
    const everything = `${html} ${keysOf(tree).join(" ")}`;
    for (const secret of SECRETS) expect(everything).not.toContain(secret);
  });
});
