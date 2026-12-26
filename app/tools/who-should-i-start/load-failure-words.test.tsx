/** A failed read is never worded as a lack of data on the cards or the Market tab. */
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { BreakdownPlayer } from "@/lib/beacon-breakdown";
import type { BreakdownRead } from "@/lib/breakdown/types";
import { MarketTab } from "./market-tab";
import { RecentFormChart } from "./recent-form-chart";

vi.mock("@/components/league-open-link", () => ({ LeagueOpenLink: () => null }));

const player = {
  slug: "a",
  name: "Alpha",
  overallRank: null,
  rankChange30d: null,
} as BreakdownPlayer;

const market = (failedReads?: BreakdownRead[]) =>
  renderToStaticMarkup(
    <MarketTab
      sides={[{ player, market: null, trades: [] }]}
      sourceDisplay="FF Beacon"
      formatDisplay="PPR"
      failedReads={failedReads}
    />,
  );

describe("recent form on a card", () => {
  it("says the weeks could not be loaded", () => {
    const html = renderToStaticMarkup(<RecentFormChart form={{ season: null, weeks: [], failed: true }} />);
    expect(html).toContain("Recent form could not be loaded.");
    expect(html).not.toContain("Not enough graded weeks");
  });

  it("keeps the thin-data sentence for a player with no weeks", () => {
    const html = renderToStaticMarkup(<RecentFormChart form={{ season: 2026, weeks: [] }} />);
    expect(html).toContain("Not enough graded weeks to chart yet.");
  });
});

describe("the Market tab", () => {
  it("says a failed history and failed figures could not be loaded", () => {
    const html = market(["adp", "ranks", "trends", "value-history"]);
    expect(html).toContain("Value history could not be loaded. Reload the page to try again.");
    expect(html).not.toContain("Not enough value history");
    expect(html.match(/Could not be loaded/g)).toHaveLength(4);
  });

  it("says trades could not be read, never that there are none", () => {
    const html = renderToStaticMarkup(
      <MarketTab
        sides={[{ player, market: null, trades: [], tradesFailed: true }]}
        sourceDisplay="FF Beacon"
        formatDisplay="PPR"
      />,
    );
    expect(html).toContain("Real trades could not be loaded for Alpha. Reload the page to try again.");
    expect(html).not.toContain("None of these players");
  });

  it("keeps the thin-data wording when everything answered", () => {
    const html = market();
    expect(html).toContain("Not enough value history yet to chart for PPR");
    expect(html).not.toContain("ould not be loaded");
  });
});
