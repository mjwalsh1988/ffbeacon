/** The rival words when knocked-out teams are left out, and today's words when none are. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_FAAB_SETTINGS } from "@/lib/faab/default-settings";
import { buildMarket } from "@/lib/faab/market";
import type { MarginalValue, RivalRow } from "@/lib/faab/types";
import { copyText, liveMessage, type BidView } from "./bid-view";
import { BidHero } from "./bid-hero";
import { ImpactGrid } from "./impact-grid";
import { MarketCard } from "./market-card";
import { RivalTable } from "./rival-table";
import { WinChanceChart } from "./win-chance-chart";

vi.mock("@/lib/analytics", () => ({ trackEvent: () => {}, currentSection: () => "faab" }));

const row = (rosterId: number): RivalRow => ({
  rosterId,
  teamName: `Team ${rosterId}`,
  budget: 50,
  wouldStart: true,
  style: "Typical",
  likelyBid: null,
});
const text = (html: string) => html.replace(/<[^>]+>/g, "|");

function table(listed: number, notInterested: number, rivalsOut: number, unsure = false): string {
  return text(
    renderToStaticMarkup(
      <RivalTable
        rivals={Array.from({ length: listed }, (_, i) => row(i + 1))}
        notInterested={notInterested}
        rivalsOut={rivalsOut}
        rivalsUnsure={unsure}
        playerName="Test Back"
      />,
    ),
  );
}

function card(interestedRivals: number, rivalsChecked: number, rivalsOut: number, rivalsUnsure = false): string {
  const { read } = buildMarket({
    yourBudget: 50,
    rivalBudgets: [40, 90],
    interestedRivals,
    rivalsChecked,
    rivalsOut,
    rivalsUnsure,
    comparable: null,
    currentWeek: 16,
    lastRegularWeek: 14,
    leagueTotalBudget: 100,
    settings: DEFAULT_FAAB_SETTINGS.market,
  });
  const view = { mode: "league", ownTeam: true, heat: null, priorsFallback: null } as unknown as BidView;
  return text(renderToStaticMarkup(<MarketCard view={view} market={read} />));
}

describe("the rival table", () => {
  it.each([
    [0, 3, "Nobody else still in the playoffs would start him."],
    [0, 1, "Nobody else still in the playoffs would start him."],
    [2, 3, "3 other teams still in the playoffs would not start him."],
    [2, 1, "1 other team still in the playoffs would not start him."],
  ])("with teams out, %i listed and %i not: %s", (listed, notInterested, sentence) => {
    expect(table(listed, notInterested, 5)).toContain(`|${sentence}|`);
  });

  it.each([
    [0, 3, "Nobody else would start him. All 3 of the other teams already have someone better in that slot."],
    [2, 3, "3 other teams would not start him."],
    [2, 1, "1 other team would not start him."],
  ])("with none out, %i listed and %i not, keeps today's words", (listed, notInterested, sentence) => {
    const html = table(listed, notInterested, 0);
    expect(html).toContain(`|${sentence}|`);
    expect(html).not.toContain("playoffs");
  });
});

describe("the market card", () => {
  it.each([
    [2, 5, "2 of the 5 other teams still in the playoffs would start him."],
    [0, 5, "None of the 5 other teams still in the playoffs would start him."],
    [1, 1, "The one other team still in the playoffs would start him."],
    [0, 1, "The one other team still in the playoffs would not start him."],
  ])("with teams out, %i of %i: %s", (interested, checked, sentence) => {
    expect(card(interested, checked, 6)).toContain(`|${sentence}|`);
  });

  it.each([
    [2, 11, "2 of 11 rosters would start him."],
    [0, 11, "None of the other 11 rosters would start him."],
  ])("with none out, %i of %i, keeps today's words", (interested, checked, sentence) => {
    const html = card(interested, checked, 0);
    expect(html).toContain(`|${sentence}|`);
    expect(html).not.toContain("still in the playoffs");
  });
});

describe("a team we cannot place", () => {
  it("is never called still in the playoffs", () => {
    const all = [table(0, 3, 5, true), table(2, 1, 5, true), card(2, 5, 6, true), card(0, 1, 6, true)];
    expect(all[0]).toContain("|Nobody else who may still be in the playoffs would start him.|");
    expect(all[1]).toContain("|1 other team that may still be in the playoffs would not start him.|");
    expect(all[2]).toContain("|2 of the 5 other teams that may still be in the playoffs would start him.|");
    expect(all[3]).toContain("|The one other team that may still be in the playoffs would not start him.|");
    expect(all.join()).not.toContain("still in the playoffs");
  });
});

describe("a chance to win that leaves teams out", () => {
  const rung = { dollars: 0, pct: 0, winChance: 0.65 };
  const view = (rivalsOut: number) =>
    ({
      title: "Test Back",
      headline: "Cheap upgrade",
      cannotBid: null,
      remainingBudget: 81,
      market: { rivalsOut },
      ladder: {
        goal: "value",
        bid: rung,
        stretch: rung,
        walkAway: rung,
        bidsByGoal: { value: rung, sure: rung },
        rivalTop: { p50: 0, p75: 4, p90: 9 },
        winCurve: [
          { dollars: 0, winChance: 0.65 },
          { dollars: 81, winChance: 1 },
        ],
      },
    }) as unknown as BidView;

  it("says whose top bid it is, in the hero and the chart", () => {
    const drawn = (out: number) =>
      [BidHero, WinChanceChart].map((Part) =>
        renderToStaticMarkup(<Part view={view(out)} goal="value" />).replace(/<[^>]+>/g, "|"),
      );
    for (const html of drawn(10)) {
      expect(html).toContain("The top bid from the teams we count is most likely between 0 and 4 FAAB.");
      expect(html).not.toContain("top rival bid");
    }
    const [hero, chart] = drawn(0);
    expect(hero).toContain("The top rival bid is most likely between 0 and 4 FAAB.");
    expect(chart).toContain("The most likely top rival bid is 0 to 4.");
  });

  it.each([
    [10, ", not counting 10 teams out of the playoffs"],
    [1, ", not counting 1 team out of the playoffs"],
    [0, ""],
  ])("with %i out, is spoken and copied as: %s", (out, clause) => {
    expect(liveMessage(view(out), "value")).toContain(
      `Bid 0 FAAB, 65 percent chance to win${clause}, walk away above 0`,
    );
    expect(copyText(view(out), "value")).toBe(
      `FAAB: bid 0 of 81 on Test Back (65% to win${clause}). Walk away above 0. ffbeacon.com/tools/faab`,
    );
  });
});

describe("the impact grid without a league", () => {
  it("calls its weeks the weeks counted, which is true in the playoffs too", () => {
    const view = {
      mode: "manual",
      replacement: null,
      positionalWar: null,
      marginal: { netPointsPerWeek: 3, weeksConsidered: 1 } as MarginalValue,
    } as unknown as BidView;
    const html = text(renderToStaticMarkup(<ImpactGrid view={view} />));
    expect(html).toContain("|Weeks counted|");
    expect(html).toContain("|1| in this bid|");
    expect(html).not.toContain("regular season");
  });
});
