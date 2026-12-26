/** A row of the every-league list shows no bid under an unaffordable league minimum. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MultiLeagueRow } from "@/lib/faab/types";

vi.mock("./actions", () => ({}));
vi.mock("@/app/actions/current-league", () => ({ rememberCurrentLeague: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: () => {}, currentSection: () => "faab" }));

const { MultiLeagueList } = await import("./league-panel");

const SENTENCE = "This league's minimum bid is 5 FAAB and you have 2 left, so you cannot claim him.";
const rung = { dollars: 2, pct: 2, winChance: 0.4 };

function list(cannotBidNote: string | null): string {
  const row = {
    sleeperLeagueId: "1",
    leagueName: "Home",
    status: "ok",
    message: null,
    rosteredBy: null,
    report: {
      ladder: { bid: rung, walkAway: rung },
      market: { yourBudget: 2 },
      marginal: null,
      playoffNote: null,
      cannotBidNote,
    },
  } as unknown as MultiLeagueRow;
  return renderToStaticMarkup(
    createElement(MultiLeagueList, {
      rows: [row],
      notChecked: 0,
      staleNotice: null,
      playerName: "Test Back",
      username: null,
    }),
  );
}

describe("the every-league row", () => {
  it("says why in place of a bid", () => {
    const html = list(SENTENCE);
    expect(html).toContain("you have 2 left, so you cannot claim him.");
    expect(html).not.toMatch(/Bid 2|walk away|to win/);
  });

  it("shows the bid when one is possible", () => {
    expect(list(null)).toContain("Bid 2 FAAB");
  });
});
