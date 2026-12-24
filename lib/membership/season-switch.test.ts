import { describe, expect, it } from "vitest";
import { monthlyChargesBefore } from "./monthly-charges";
import { monthlyChoiceText, scheduledEnd, type MonthlySwitch } from "./season-switch";

const SEASON = "2027-08-01T04:00:00.000Z";

const charges = (next: string, over: { anchor?: string; season?: string; cents?: number } = {}) => {
  const result = monthlyChargesBefore({
    nextChargeAt: new Date(next),
    anchor: over.anchor ? new Date(over.anchor) : null,
    seasonStartsAt: new Date(over.season ?? SEASON),
    amountCents: over.cents ?? 799,
  });
  return { ...result, stopsAt: result.stopsAt.toISOString() };
};

const choice = (next: string, over: Parameters<typeof charges>[1] = {}): MonthlySwitch => ({
  subscriptionId: "s",
  accessEndsAt: next,
  seasonStartsAt: over.season ?? SEASON,
  ...charges(next, over),
});

describe("monthlyChargesBefore", () => {
  it("charges full months, then only the days up to the season", () => {
    const { charges: list, stopsAt } = charges("2027-05-10T16:00:00.000Z");
    expect(list.map((c) => [c.at, c.partial])).toEqual([
      ["2027-05-10T16:00:00.000Z", false],
      ["2027-06-10T16:00:00.000Z", false],
      ["2027-07-10T16:00:00.000Z", true],
    ]);
    // 21.5 of 31 days.
    expect(list.map((c) => c.amountCents)).toEqual([799, 799, 554]);
    expect(stopsAt).toBe(SEASON);
  });

  it("goes back to the 31st after a short month", () => {
    const next = "2027-02-28T17:00:00.000Z";
    const at = (anchor?: string) => charges(next, { anchor }).charges.map((c) => c.at.slice(5, 10));
    // July 31 is left out: the hours up to August 1 are too few to charge for.
    expect(at("2027-01-31T17:00:00.000Z")).toEqual(["02-28", "03-31", "04-30", "05-31", "06-30"]);
    // An anchor that does not lead to the next charge is not used.
    expect(at("2027-01-15T17:00:00.000Z").slice(0, 2)).toEqual(["02-28", "03-28"]);
  });

  it("clamps to February 29 in a leap year", () => {
    const anchor = "2028-01-31T17:00:00.000Z";
    const { charges: list } = charges(anchor, { anchor, season: "2028-08-01T04:00:00.000Z" });
    expect(list[1].at).toBe("2028-02-29T17:00:00.000Z");
  });

  it("makes no charge on the season's first instant", () => {
    expect(charges(SEASON)).toEqual({ charges: [], stopsAt: SEASON });
    const month = charges("2027-07-01T04:00:00.000Z");
    expect(month).toEqual({
      charges: [{ at: "2027-07-01T04:00:00.000Z", amountCents: 799, partial: false }],
      stopsAt: SEASON,
    });
  });

  it("stops on the renewal date when the days left cost less than a card can be charged", () => {
    const { charges: list, stopsAt } = charges("2027-06-30T16:00:00.000Z", {
      anchor: "2027-05-31T16:00:00.000Z",
    });
    expect(list).toHaveLength(1);
    expect(stopsAt).toBe("2027-07-31T16:00:00.000Z");
  });
});

describe("the words of each choice", () => {
  it("ends at the current month, with the gap", () => {
    expect(monthlyChoiceText("month-end", choice("2027-05-10T16:00:00.000Z"))).toBe(
      "Monthly is not charged again. You have access through May 10, 2027, then no access from May 11, 2027 through July 31, 2027. Your season pass starts August 1, 2027.",
    );
  });

  it("says a payment confirmed by hand stops monthly only then", () => {
    const text = monthlyChoiceText("month-end", choice("2027-05-10T16:00:00.000Z"), true);
    expect(text).toContain("Monthly stops when we confirm your payment.");
    expect(text).toContain("May 10, 2027");
    expect(text).not.toContain("Monthly is not charged again");
  });

  it("keeps monthly, with every charge and the last smaller one", () => {
    expect(monthlyChoiceText("until-season", choice("2027-05-10T16:00:00.000Z"))).toBe(
      "Your card has 3 more monthly charges: $7.99 each on May 10, 2027 and June 10, 2027, then about $5.54 on July 10, 2027. The last one covers only the days before the season, so it is less than a full month. Monthly stops August 1, 2027, the day your season pass starts, with no days without access.",
    );
  });

  it("states the short gap when the last days are not charged", () => {
    const text = monthlyChoiceText(
      "until-season",
      choice("2027-06-30T16:00:00.000Z", { anchor: "2027-05-31T16:00:00.000Z" }),
    );
    expect(text).toContain("1 more monthly charge: $7.99 on June 30, 2027.");
    expect(text).toContain("Monthly stops July 31, 2027. You have no access for the rest of July 31, 2027");
  });

  it("names a single day, and starts at midnight when access does", () => {
    const text = (accessEndsAt: string) =>
      monthlyChoiceText("month-end", { ...choice("2027-07-10T16:00:00.000Z"), accessEndsAt });
    expect(text("2027-07-30T16:00:00.000Z")).toContain("then no access on July 31, 2027.");
    expect(text("2027-07-30T04:00:00.000Z")).toContain(
      "access through July 29, 2027, then no access from July 30, 2027 through July 31, 2027.",
    );
  });

  it("prints Eastern dates for a charge late in the UTC day before", () => {
    // 1:00 am UTC on July 1 is June 30 in New York.
    const text = monthlyChoiceText("until-season", choice("2027-07-01T01:00:00.000Z"));
    expect(text).toContain("June 30, 2027");
  });
});

it("reads a scheduled end only from a number", () => {
  expect(scheduledEnd({ metadata: { cancel_at: Date.parse(SEASON) / 1000 } })).toBe(SEASON);
  expect(scheduledEnd({ metadata: { cancel_at: null } })).toBeNull();
  expect(scheduledEnd({ metadata: null })).toBeNull();
});
