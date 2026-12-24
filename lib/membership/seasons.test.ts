import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS, mergeMembershipSettings } from "./default-settings";
import {
  seasonAt,
  seasonForPayment,
  seasonPassPrice,
  seasonWindow,
  targetSeasonYear,
} from "./seasons";

const settings = DEFAULT_MEMBERSHIP_SETTINGS;
const at = (iso: string) => new Date(iso);

describe("seasonWindow", () => {
  it("runs from August 1 EDT up to February 1 EST", () => {
    const window = seasonWindow(2027, settings);
    expect(window.startsAt.toISOString()).toBe("2027-08-01T04:00:00.000Z");
    expect(window.endsAt.toISOString()).toBe("2028-02-01T05:00:00.000Z");
  });

  it("rolls an end of February into March, leap year or not", () => {
    const short = mergeMembershipSettings({ season: { endMonth: 2, endDay: 28 } });
    // 2028 is a leap year: the day after February 28 is February 29.
    expect(seasonWindow(2027, short).endsAt.toISOString()).toBe("2028-02-29T05:00:00.000Z");
    expect(seasonWindow(2028, short).endsAt.toISOString()).toBe("2029-03-01T05:00:00.000Z");
  });
});

describe("seasonAt", () => {
  it.each([
    ["2027-01-15T12:00:00Z", 2026, true],
    ["2027-02-01T04:59:59Z", 2026, true],
    ["2027-02-01T05:00:00Z", 2027, false],
    ["2027-08-01T03:59:59Z", 2027, false],
    ["2027-08-01T04:00:00Z", 2027, true],
    ["2027-12-31T23:00:00Z", 2027, true],
    ["2028-01-31T12:00:00Z", 2027, true],
    ["2028-02-01T05:00:00Z", 2028, false],
  ])("at %s is season %i, in season %s", (iso, year, inSeason) => {
    expect(seasonAt(at(iso), settings)).toEqual({ year, inSeason });
  });
});

describe("targetSeasonYear", () => {
  const now = at("2027-09-15T12:00:00Z");

  it("is the current season when not held", () => {
    expect(targetSeasonYear(now, [], settings)).toBe(2027);
    expect(targetSeasonYear(now, [2026, 2028], settings)).toBe(2027);
  });

  it("stacks a second and a third pass", () => {
    expect(targetSeasonYear(now, [2027], settings)).toBe(2028);
    expect(targetSeasonYear(now, [2027, 2028], settings)).toBe(2029);
  });

  it("is null when three are held", () => {
    expect(targetSeasonYear(now, [2027, 2028, 2029], settings)).toBeNull();
  });
});

describe("seasonForPayment", () => {
  it.each([
    ["the last second of the season", "2028-02-01T04:59:59Z", [], 2027],
    ["the moment it ends", "2028-02-01T05:00:00Z", [], 2028],
    ["days after it ends", "2028-02-03T12:00:00Z", [], 2028],
    ["with the next season held", "2028-02-03T12:00:00Z", [2028], 2029],
    ["in season, with that season held", "2027-10-01T12:00:00Z", [2027], 2028],
    ["in season, with that and the next held", "2027-10-01T12:00:00Z", [2027, 2028], 2029],
    ["years later", "2030-03-01T12:00:00Z", [], 2030],
    ["with four seasons held", "2028-02-03T12:00:00Z", [2028, 2029, 2030, 2031], 2032],
  ])("%s", (_label, paidAt, held, year) => {
    expect(seasonForPayment(2027, at(paidAt), held, settings)).toBe(year);
  });

  it("skips a season that is over before the program opens", () => {
    const late = mergeMembershipSettings({ programStartsOn: "2029-03-01" });
    expect(seasonForPayment(2027, at("2028-02-03T12:00:00Z"), [], late)).toBe(2029);
  });
});

describe("seasonPassPrice", () => {
  const price = (iso: string, year = 2027) => seasonPassPrice(4499, at(iso), year, settings);

  it.each([
    ["before the program", "2027-02-10T12:00:00Z", 4499],
    ["before the season", "2027-07-31T12:00:00Z", 4499],
    ["in August", "2027-08-15T12:00:00Z", 4499],
    ["in September", "2027-09-15T12:00:00Z", 4499],
    ["a second before October", "2027-10-01T03:59:59Z", 4499],
    ["at October", "2027-10-01T04:00:00Z", 2999],
    ["a second after October", "2027-10-01T04:00:01Z", 2999],
    ["a second before November", "2027-11-01T03:59:59Z", 2999],
    ["at November", "2027-11-01T04:00:00Z", 2249],
    ["a second after November", "2027-11-01T04:00:01Z", 2249],
    ["a second before December (EST)", "2027-12-01T04:59:59Z", 2249],
    ["at December", "2027-12-01T05:00:00Z", 1499],
    ["a second after December", "2027-12-01T05:00:01Z", 1499],
    ["a second before January", "2028-01-01T04:59:59Z", 1499],
    ["at January", "2028-01-01T05:00:00Z", 749],
    ["a second after January", "2028-01-01T05:00:01Z", 749],
    ["at the last second", "2028-02-01T04:59:59Z", 749],
  ])("%s", (_label, iso, cents) => {
    expect(price(iso)).toEqual({
      priceCents: cents,
      reductionCents: 4499 - cents,
      reduced: cents < 4499,
    });
  });

  it("is not sold once the season ends", () => {
    expect(price("2028-02-01T05:00:00Z")).toBeNull();
    expect(price("2028-03-01T12:00:00Z")).toBeNull();
  });

  it("is full price for a later season", () => {
    expect(price("2027-12-15T12:00:00Z", 2028)?.priceCents).toBe(4499);
  });

  it("never goes under the minimum", () => {
    expect(seasonPassPrice(2000, at("2028-01-15T12:00:00Z"), 2027, settings)).toEqual({
      priceCents: 100,
      reductionCents: 1900,
      reduced: true,
    });
  });

  it("never raises a list price already under the minimum", () => {
    expect(seasonPassPrice(50, at("2028-01-15T12:00:00Z"), 2027, settings)).toEqual({
      priceCents: 50,
      reductionCents: 0,
      reduced: false,
    });
  });

  it("can start stepping in January", () => {
    const late = mergeMembershipSettings({ season: { stepFromMonth: 1 } });
    expect(seasonPassPrice(4499, at("2027-12-15T12:00:00Z"), 2027, late)?.priceCents).toBe(4499);
    expect(seasonPassPrice(4499, at("2028-01-15T12:00:00Z"), 2027, late)?.priceCents).toBe(749);
  });
});

describe("targetSeasonYear and the program start", () => {
  it("skips a season that ends before the program opens", () => {
    // December 2026 is inside season 2026, which ends as the program opens.
    expect(targetSeasonYear(at("2026-12-23T17:00:00Z"), [], settings)).toBe(2027);
    expect(targetSeasonYear(at("2026-12-23T17:00:00Z"), [2027], settings)).toBe(2028);
  });

  it("sells a season the program opens inside", () => {
    const early = mergeMembershipSettings({ programStartsOn: "2026-11-01" });
    expect(targetSeasonYear(at("2026-12-23T17:00:00Z"), [], early)).toBe(2026);
  });
});
