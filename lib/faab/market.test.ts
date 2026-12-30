import { describe, it, expect } from "vitest";
import {
  buildMarket,
  calendarMultiplier,
  summarizeComparableBids,
  urgencyMultiplier,
  type MarketInput,
} from "./market";
import { DEFAULT_FAAB_SETTINGS } from "./default-settings";
import { playoffWords } from "./team-words";

function baseInput(overrides: Partial<MarketInput> = {}): MarketInput {
  return {
    yourBudget: 50,
    rivalBudgets: [50, 50, 50, 50, 50],
    interestedRivals: 1,
    rivalsChecked: 5,
    rivalsOut: 0,
    rivalsUnsure: false,
    comparable: null,
    currentWeek: 7,
    lastRegularWeek: 14,
    leagueTotalBudget: 100,
    settings: DEFAULT_FAAB_SETTINGS.market,
    ...overrides,
  };
}

describe("summarizeComparableBids", () => {
  it("drops zero-dollar claims, which are pickups rather than prices", () => {
    const bids = [
      ...Array.from({ length: 10 }, () => ({ amount: 0, season: 2026 })),
      ...[5, 8, 12, 15, 20, 25, 30].map((amount) => ({ amount, season: 2026 })),
    ];
    const summary = summarizeComparableBids(bids, 6);
    expect(summary?.sampleSize).toBe(7);
    expect(summary?.median).toBe(15);
  });

  it("returns null rather than a number built on three data points", () => {
    const bids = [{ amount: 10, season: 2026 }, { amount: 20, season: 2026 }];
    expect(summarizeComparableBids(bids, 6)).toBeNull();
  });
});

describe("rival budget", () => {
  it("discounts when every rival is broke", () => {
    const { read, signals } = buildMarket(
      baseInput({ yourBudget: 60, rivalBudgets: [2, 0, 5, 1, 3] }),
    );
    expect(read.rivalsRicher).toBe(0);
    const signal = signals.find((s) => s.id === "rival-budget");
    expect(signal?.tone).toBe("good");
    expect(signal?.multiplier).toBeLessThan(1);
  });

  it("raises the price when rivals are loaded and you are not", () => {
    const { read, signals } = buildMarket(
      baseInput({ yourBudget: 10, rivalBudgets: [80, 75, 60, 90, 55] }),
    );
    expect(read.rivalsRicher).toBe(5);
    const signal = signals.find((s) => s.id === "rival-budget");
    expect(signal?.tone).toBe("bad");
    expect(signal?.multiplier).toBeGreaterThan(1);
  });

  /**
   * The reported bug. A league where nobody has spent a dollar used to read as
   * a league full of broke rivals, because only the STRICTLY richer ones were
   * counted, and it told a reader holding the league maximum that the richest
   * rival had "only" that same maximum and could not compete.
   */
  it("calls a league where nobody has spent anything level, not broke", () => {
    const { read, signals } = buildMarket(
      baseInput({
        yourBudget: 100,
        rivalBudgets: [100, 100, 100, 100, 100],
        leagueTotalBudget: 100,
      }),
    );
    expect(read.rivalsRicher).toBe(0);
    expect(read.rivalsAtLeastAsRich).toBe(5);
    expect(read.everyoneAtFullBudget).toBe(true);

    const signal = signals.find((s) => s.id === "rival-budget");
    expect(signal?.tone).toBe("neutral");
    expect(signal?.multiplier).toBe(1);
    expect(signal?.detail).not.toMatch(/only/i);
    expect(signal?.label).not.toMatch(/broke/i);
  });

  it("does not discount when rivals merely tie you below full budget", () => {
    const { read, signals } = buildMarket(
      baseInput({ yourBudget: 40, rivalBudgets: [40, 40, 40], leagueTotalBudget: 100 }),
    );
    expect(read.everyoneAtFullBudget).toBe(false);
    const signal = signals.find((s) => s.id === "rival-budget");
    expect(signal?.tone).toBe("neutral");
    expect(signal?.multiplier).toBe(1);
  });

  it("never claims rivals are short when one of them can outbid you", () => {
    const { signals } = buildMarket(
      baseInput({ yourBudget: 50, rivalBudgets: [50, 50, 90, 10, 10] }),
    );
    const signal = signals.find((s) => s.id === "rival-budget");
    expect(signal?.label).not.toMatch(/short of money/i);
  });
});

describe("rival need", () => {
  it("treats an uncontested add as a bargain", () => {
    const { signals } = buildMarket(baseInput({ interestedRivals: 0, rivalsChecked: 11 }));
    const signal = signals.find((s) => s.id === "rival-need");
    expect(signal?.tone).toBe("good");
    expect(signal?.multiplier).toBeLessThan(1);
  });

  it("raises the price when several rivals would start him", () => {
    const { signals } = buildMarket(baseInput({ interestedRivals: 5, rivalsChecked: 11 }));
    const signal = signals.find((s) => s.id === "rival-need");
    expect(signal?.tone).toBe("bad");
    expect(signal?.multiplier).toBeGreaterThan(1);
  });

  const detail = (interestedRivals: number, rivalsChecked: number, rivalsOut: number) =>
    buildMarket(baseInput({ interestedRivals, rivalsChecked, rivalsOut })).signals.find(
      (s) => s.id === "rival-need",
    )?.detail;

  it.each([
    [2, 5, "2 of the 5 other teams still in the playoffs would start him. Expect company."],
    [1, 5, "1 of the 5 other teams still in the playoffs would start him. Light competition."],
    [0, 5, "None of the 5 other teams still in the playoffs would start him."],
    [1, 1, "The one other team still in the playoffs would start him."],
    [0, 1, "The one other team still in the playoffs would not start him."],
  ])("counts only the teams still in the playoffs, %i of %i", (interested, checked, sentence) => {
    expect(detail(interested, checked, 6)).toBe(sentence);
  });

  it.each([
    [0, 5, false, "No playoff team needs him"],
    [1, 5, false, "One playoff team might want him"],
    [2, 5, false, "Other teams want him too"],
    [0, 5, true, "No possible playoff team needs him"],
    [1, 5, true, "One possible playoff team might want him"],
  ])("with teams out, %i of %i, unsure %s: labeled %s", (interestedRivals, rivalsChecked, rivalsUnsure, label) => {
    const signal = buildMarket(
      baseInput({ interestedRivals, rivalsChecked, rivalsOut: 6, rivalsUnsure }),
    ).signals.find((s) => s.id === "rival-need");
    expect(signal?.label).toBe(label);
    const { that } = playoffWords(rivalsUnsure);
    expect(signal?.detail).toContain(`of the 5 other teams ${that} would start him.`);
  });

  it("keeps today's words when no team is left out", () => {
    expect(detail(2, 11, 0)).toBe("2 of 11 rosters would start him. Expect company.");
    expect(detail(1, 11, 0)).toBe("1 of 11 rosters would start him. Light competition.");
    expect(detail(0, 11, 0)).toBe(
      "He would not start on any of the other 11 rosters. You are probably bidding against nobody.",
    );
  });

  it("stays silent when we could not check", () => {
    const { signals } = buildMarket(
      baseInput({ interestedRivals: null, rivalsChecked: null }),
    );
    expect(signals.find((s) => s.id === "rival-need")).toBeUndefined();
  });
});

describe("urgency", () => {
  it("discounts early and boosts late", () => {
    const early = urgencyMultiplier(baseInput({ currentWeek: 2 }));
    const late = urgencyMultiplier(baseInput({ currentWeek: 13 }));
    expect(early).toBeLessThan(1);
    expect(late).toBeGreaterThan(1);
  });

  it("ramps monotonically between the two anchors", () => {
    const values = [4, 6, 8, 10, 11].map((week) =>
      urgencyMultiplier(baseInput({ currentWeek: week })),
    );
    for (let i = 1; i < values.length; i += 1) {
      expect(values[i]).toBeGreaterThan(values[i - 1]);
    }
  });

  it("can be switched off entirely", () => {
    const settings = structuredClone(DEFAULT_FAAB_SETTINGS.market);
    settings.urgency.enabled = false;
    expect(urgencyMultiplier(baseInput({ currentWeek: 14, settings }))).toBe(1);
  });
});

describe("urgency signal (time of season, said out loud)", () => {
  const signalAt = (overrides: Partial<MarketInput>) =>
    buildMarket(baseInput(overrides)).signals.find((s) => s.id === "urgency");

  it("reaches the reader through buildMarket, so it is actually wired", () => {
    expect(signalAt({ currentWeek: 3 })).toBeDefined();
  });

  it("calls early season hot, with the measured size", () => {
    const s = signalAt({ currentWeek: 3, lastRegularWeek: 14 });
    expect(s?.label).toMatch(/early-season/i);
    expect(s?.detail).toContain("1.3 times");
  });

  it("calls the run-in the time leftover money is wasted, and counts the weeks", () => {
    const s = signalAt({ currentWeek: 14, lastRegularWeek: 14 });
    expect(s?.label).toMatch(/wasted/i);
    expect(s?.detail).toContain("1 regular season week left");
    expect(s?.detail).toContain("1.7 times");
  });

  it("calls weeks 7 to 10 the cheapest stretch", () => {
    expect(signalAt({ currentWeek: 8 })?.label).toMatch(/cheapest/i);
  });

  it("says nothing in week 1, which is not a measured in-season market, whatever its band says", () => {
    expect(signalAt({ currentWeek: 1 })).toBeUndefined();
    const settings = structuredClone(DEFAULT_FAAB_SETTINGS.market);
    settings.calendar.bands[0].multiplier = 2;
    expect(signalAt({ currentWeek: 1, settings })).toBeUndefined();
  });

  it("calls neither hot nor wasted in weeks 11 to 13, which sit between the cheap stretch and the run-in", () => {
    expect(signalAt({ currentWeek: 12, lastRegularWeek: 14 })).toBeUndefined();
  });

  it("names the comparison weeks rather than calling them mid-season", () => {
    expect(signalAt({ currentWeek: 3 })?.detail).toContain("times the weeks 7 to 10 level");
  });

  it("says nothing past the regular season", () => {
    expect(signalAt({ currentWeek: 15, lastRegularWeek: 14 })).toBeUndefined();
  });

  it("does not call week 6 the run-in in a short season", () => {
    expect(signalAt({ currentWeek: 6, lastRegularWeek: 11 })?.label).toMatch(/early-season/i);
  });

  it("never moves the reader's number, so the season is not counted twice", () => {
    for (const week of [3, 8, 12, 15]) {
      const s = signalAt({ currentWeek: week, lastRegularWeek: 17 });
      if (s) {
        expect(s.multiplier).toBe(1);
        expect(s.spread).toBe(0);
      }
    }
  });

  it("stays silent in a chopped league and when the calendar is off", () => {
    expect(signalAt({ currentWeek: 3, aliveCount: 10 })).toBeUndefined();
    const settings = structuredClone(DEFAULT_FAAB_SETTINGS.market);
    settings.calendar.enabled = false;
    expect(signalAt({ currentWeek: 3, settings })).toBeUndefined();
  });
});

describe("market read", () => {
  it("reports weeks left and the richest rival", () => {
    const { read } = buildMarket(
      baseInput({ currentWeek: 10, lastRegularWeek: 14, rivalBudgets: [12, 40, 7] }),
    );
    expect(read.weeksLeft).toBe(5);
    expect(read.richestRivalBudget).toBe(40);
    expect(read.medianRivalBudget).toBe(12);
  });

  it("reports no rival budgets when the league publishes none", () => {
    const { read, signals } = buildMarket(baseInput({ rivalBudgets: [] }));
    expect(read.richestRivalBudget).toBeNull();
    expect(signals.find((s) => s.id === "rival-budget")).toBeUndefined();
  });
});

/**
 * The calendar bands, pinned to the market they were measured from.
 *
 * Re-measured 2026-09-22 over 3,578 priced winning bids in our own leagues,
 * weeks 2 to 17, chopped excluded, as a share of each league's full budget.
 * Against the weeks 7 to 10 baseline the p75 ratios are 1.33 (weeks 2 to 6),
 * 1.00, 1.10 (weeks 11 to 13) and 1.64 (week 14 on). Managers spend harder in
 * September and again when leftover budget is about to be worth nothing, and
 * the previous bands flattened both by about half.
 *
 * This asserts the SHAPE rather than the absolute values, so an admin who
 * scales the whole curve does not fail the suite, but one who flattens the
 * season back out does.
 */
describe("the calendar bands against the market they came from", () => {
  const cal = DEFAULT_FAAB_SETTINGS.market.calendar;
  const at = (week: number) => calendarMultiplier(week, cal);
  const baseline = at(8);

  it("prices early season above mid season, by about a third", () => {
    expect(at(3) / baseline).toBeGreaterThan(1.25);
    expect(at(3) / baseline).toBeLessThan(1.45);
  });

  it("prices the run-in highest of all", () => {
    expect(at(15) / baseline).toBeGreaterThan(1.5);
    expect(at(15)).toBeGreaterThan(at(3));
  });

  it("puts weeks 7 to 10 at the bottom of the season", () => {
    for (const week of [1, 3, 12, 15]) {
      expect(at(week)).toBeGreaterThanOrEqual(baseline);
    }
  });

  it("keeps week 1 off the early-season peak", () => {
    // Our week 1 bucket is 5,526 claims and most of them are offseason and
    // preseason dynasty rookie claims rather than an in-season market, so its
    // level says nothing about the Tuesday after the opener.
    expect(at(1)).toBeLessThan(at(3));
  });
});
