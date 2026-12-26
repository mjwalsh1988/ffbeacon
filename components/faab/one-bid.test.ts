import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BidActions } from "./bid-actions";
import { BidHero } from "./bid-hero";
import { liveMessage, shareImageHref, type BidView } from "./bid-view";

vi.mock("@/lib/analytics", () => ({ trackEvent: () => {}, currentSection: () => "faab" }));
const { BidResult } = await import("./bid-result");

const rung = { dollars: 0, pct: 0, winChance: 0.12 };
const view = (oneBid: boolean) =>
  ({
    oneBid,
    ownTeam: true,
    remainingBudget: 100,
    ladder: {
      goal: "value",
      bid: rung,
      stretch: rung,
      walkAway: rung,
      priceAboveWorth: false,
      rivalTop: null,
      budgetAfterBid: 100,
      bidsByGoal: { value: rung, sure: rung },
      winCurve: [],
    },
  }) as unknown as BidView;
const html = (oneBid: boolean) =>
  renderToStaticMarkup(createElement(BidHero, { view: view(oneBid), goal: "value" }));

/** A whole card with a rival table, a priced curve and a lineup gain to draw. */
function card(oneBid: boolean): string {
  const priced = { dollars: 10, pct: 10, winChance: 0.5 };
  const full = {
    ...view(oneBid),
    mode: "league",
    leagueKind: "standard",
    title: "Test Back",
    subtitle: "Home, week 16",
    headline: "A player to keep",
    explanation: "",
    confidence: "high",
    isDumpCandidate: false,
    ladder: {
      ...view(oneBid).ladder,
      bid: priced,
      bidsByGoal: { value: priced, sure: priced },
      winCurve: [
        { dollars: 0, winChance: 0.1 },
        { dollars: 100, winChance: 1 },
      ],
    },
    marginal: {
      weeksConsidered: 1,
      weeksStarting: 1,
      pointsPerWeek: 3,
      pointsPerStartedWeek: 4,
      netPointsPerWeek: 3,
      expectedWinsAdded: null,
      playoffOddsBefore: null,
      playoffOddsAfter: null,
      titleOddsBefore: null,
      titleOddsAfter: null,
      weeks: [],
      dropCost: null,
      dropOptions: [],
      dropNote: null,
      isBenchOnly: false,
    },
    signals: [
      { id: "urgency", label: "Misses time", detail: "Out.", tone: "bad", multiplier: 0.9, spread: 0 },
    ],
    market: null,
    notices: [],
    reasons: [],
    rivals: [],
    rivalsNotInterested: 3,
    chopped: null,
    remainingBudget: 100,
    totalBudget: 100,
    sleeperId: null,
  } as unknown as BidView;
  return renderToStaticMarkup(
    createElement(BidResult, {
      view: full,
      goal: "value",
      onGoalChange: () => {},
      onAnnounce: () => {},
    }),
  );
}

describe("a card with one figure for both goals", () => {
  it("does not offer the other goal's figure", () => {
    expect(html(true)).not.toContain("To make sure of him");
    expect(html(false)).toContain("To make sure of him");
  });

  it("leaves the worth line to the explanation", () => {
    expect(html(true)).not.toContain("Worth up to");
    expect(html(false)).toContain("Worth up to");
  });

  it.each([
    ["a goal choice", "Make sure I win"],
    ["the rival table", "Who else wants him"],
    ["the win chance chart", "chance to win at each bid"],
    ["the lineup gain", "What he adds to your team"],
    ["the signal list", "What moved it"],
  ])("does not draw %s", (_name, text) => {
    expect(card(false)).toContain(text);
    expect(card(true)).not.toContain(text);
  });

  it("shows, speaks and offers no bid when the minimum cannot be met", () => {
    const sentence = "This league's minimum bid is 5 FAAB and you have 2 left, so you cannot claim him.";
    const broke = { ...view(true), headline: "Not enough FAAB left", cannotBid: sentence, sleeperId: "1" };
    expect(renderToStaticMarkup(createElement(BidHero, { view: broke, goal: "value" }))).toBe("");
    expect(liveMessage(broke, "value")).toBe(`Not enough FAAB left. ${sentence}`);
    expect(shareImageHref(broke, "value")).toBeNull();
    const actions = (cannotBid: string | null) =>
      renderToStaticMarkup(
        createElement(BidActions, { view: { ...broke, cannotBid }, goal: "value", onAnnounce: () => {} }),
      );
    expect(actions(null)).toContain("Copy bid");
    expect(actions(sentence)).not.toContain("Copy bid");
  });

  it("keeps the playoff sentence on every row of the every-league list", () => {
    const source = readFileSync("app/tools/faab/league-panel.tsx", "utf8");
    expect(source).toMatch(/FAAB left\.`\) \+\s*\(row\.report\.playoffNote \?/);
  });
});
