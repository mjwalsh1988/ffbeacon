/**
 * A coupon or code expires at the end of its Eastern day, never at midnight at
 * the start of it (owner decision, 2026-12-26). Checked for the admin form and
 * its server schema, and for enforcement on both sides of the moment.
 */
import { describe, expect, it } from "vitest";
import {
  couponHasExpired,
  endOfEasternDateIso,
  endOfEasternDay,
  endOfEasternDayIso,
  UNREADABLE_END,
  UNREADABLE_START,
} from "./coupon-expiry";
import { couponInputSchema, evaluateCoupon } from "./coupons";
import { isoToEasternLocal } from "./eastern-input";
import type { Coupon } from "./types";

describe("the end of an Eastern day", () => {
  it.each([
    ["2028-02-01", "2028-02-02T04:59:59.999Z"],
    ["2027-08-01", "2027-08-02T03:59:59.999Z"],
    ["2028-02-29", "2028-03-01T04:59:59.999Z"],
    // The clocks go forward on March 14, 2027 and back on November 7, 2027.
    ["2027-03-14", "2027-03-15T03:59:59.999Z"],
    ["2027-11-07", "2027-11-08T04:59:59.999Z"],
  ])("is what a date input's %s is stored as", (day, stored) => {
    expect(endOfEasternDateIso(day)).toBe(stored);
    // Saving what is stored again changes nothing.
    expect(endOfEasternDayIso(stored)).toBe(stored);
    // Nor does the form's round trip: the stored moment, the shown date, the posted value.
    const shown = isoToEasternLocal(stored).slice(0, 10);
    expect(shown).toBe(day);
    expect(endOfEasternDayIso(endOfEasternDateIso(shown)!)).toBe(stored);
  });

  it("belongs to the Eastern day, not the UTC one", () => {
    // 11:30 PM Eastern on August 1 is already August 2 in UTC.
    expect(endOfEasternDay(new Date("2027-08-02T03:30:00Z")).toISOString()).toBe("2027-08-02T03:59:59.999Z");
    // Midnight at the start of February 1 belongs to February 1.
    expect(endOfEasternDayIso("2028-02-01T05:00:00.000Z")).toBe("2028-02-02T04:59:59.999Z");
  });

  it.each(["", "20270-02-01", "0202-02-01", "9999-12-31", "soon"])("is nothing for %j", (typed) => {
    expect(endOfEasternDateIso(typed)).toBeNull();
  });
});

describe("the admin's coupon", () => {
  const input = (expiresAt: string | null) => ({
    id: null,
    code: "SAVE20",
    kind: "percent",
    percentOff: 20,
    amountOffCents: null,
    productFamily: null,
    productId: null,
    maxRedemptions: null,
    maxRedemptionsPerUser: 1,
    startsAt: "2027-03-14T05:00:00.000Z",
    expiresAt,
    isActive: true,
    note: null,
  });

  it("is rounded up to the end of its day by the server, whatever was posted", () => {
    // A start and an end on the same day is a one day code.
    expect(couponInputSchema.parse(input("2027-03-14T05:00:00.000Z")).expiresAt).toBe("2027-03-15T03:59:59.999Z");
    expect(couponInputSchema.parse(input(null)).expiresAt).toBeNull();
    expect(couponInputSchema.safeParse(input("2027-03-13T17:00:00.000Z")).success).toBe(false);
  });
});

describe("an end the server cannot store", () => {
  it.each(["", "20270-02-01", "2027-02-01", "9999-12-31T12:00:00.000Z", "0202-02-01T12:00:00.000Z"])(
    "is refused with a sentence, not saved as no end: %j",
    (expiresAt) => {
      const parsed = couponInputSchema.safeParse({
        id: null,
        code: "SAVE20",
        kind: "percent",
        percentOff: 20,
        amountOffCents: null,
        productFamily: null,
        productId: null,
        maxRedemptions: null,
        maxRedemptionsPerUser: 1,
        startsAt: null,
        expiresAt,
        isActive: true,
        note: null,
      });
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]).toMatchObject({ path: ["expiresAt"], message: UNREADABLE_END });
    },
  );
});

describe("a start the server cannot store", () => {
  const parse = (startsAt: string | null) =>
    couponInputSchema.safeParse({
      id: null,
      code: "SAVE20",
      kind: "percent",
      percentOff: 20,
      amountOffCents: null,
      productFamily: null,
      productId: null,
      maxRedemptions: null,
      maxRedemptionsPerUser: 1,
      startsAt,
      expiresAt: null,
      isActive: true,
      note: null,
    });

  it.each(["", "20270-02-01T09:00", "soon", "0202-02-01T12:00:00.000Z"])("is refused, not read as now: %j", (startsAt) => {
    expect(parse(startsAt).error?.issues[0]).toMatchObject({ path: ["startsAt"], message: UNREADABLE_START });
  });

  it("takes no start as now", () => {
    expect(parse(null).data?.startsAt).toBeNull();
  });
});

describe("enforcement", () => {
  const coupon = (expires_at: string | null) =>
    ({ id: "c", is_active: true, expires_at, max_redemptions_per_user: 1, kind: "percent", percent_off: 100 }) as Coupon;
  const product = { id: "p", family: "team-review", price_cents: 1995 };
  const accepts = (expiresAt: string, now: number) =>
    evaluateCoupon(coupon(expiresAt), product, { total: 0, byUser: 0 }, new Date(now)).ok;

  it.each(["2028-02-02T04:59:59.999Z", "2027-03-15T03:59:59.999Z", "2027-11-08T04:59:59.999Z"])(
    "accepts a code through %s and refuses it after",
    (stored) => {
      const end = Date.parse(stored);
      expect(accepts(stored, end - 1)).toBe(true);
      expect(accepts(stored, end)).toBe(true);
      expect(accepts(stored, end + 1)).toBe(false);
      expect(couponHasExpired(stored, new Date(end))).toBe(false);
      expect(couponHasExpired(stored, new Date(end + 1))).toBe(true);
    },
  );

  it("never expires a code with no end", () => {
    expect(couponHasExpired(null, new Date("2100-01-01T00:00:00Z"))).toBe(false);
  });
});
