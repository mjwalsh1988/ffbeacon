import { describe, expect, it } from "vitest";
import { FIRST_CHARGE_MAX_DAYS, firstChargeTooFar } from "./first-charge";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

describe("firstChargeTooFar", () => {
  it("stays one day under the 730 days Stripe accepts", () => {
    expect(FIRST_CHARGE_MAX_DAYS).toBe(729);
  });

  it.each([
    ["tomorrow", NOW + DAY, false],
    ["a year ahead", NOW + 365 * DAY, false],
    ["729 days ahead to the second", NOW + 729 * DAY, false],
    ["one second past 729 days", NOW + 729 * DAY + 1000, true],
    ["731 days ahead", NOW + 731 * DAY, true],
    ["a date already past", NOW - DAY, false],
  ])("%s", (_name, at, expected) => {
    expect(firstChargeTooFar(at, NOW)).toBe(expected);
    expect(firstChargeTooFar(new Date(at), NOW)).toBe(expected);
    expect(firstChargeTooFar(new Date(at).toISOString(), NOW)).toBe(expected);
  });

  it("does not call a date it cannot read too far", () => {
    expect(firstChargeTooFar("not a date", NOW)).toBe(false);
    expect(firstChargeTooFar(Number.NaN, NOW)).toBe(false);
  });
});
