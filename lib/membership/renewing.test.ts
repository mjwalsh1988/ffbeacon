import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS as settings } from "./default-settings";
import { renewalUnderway } from "./renewing";
import type { MembershipPeriod } from "./types";

const period = (patch: Partial<MembershipPeriod>): MembershipPeriod => ({
  id: "p",
  userId: "u",
  plan: "season",
  startsAt: "2027-08-01T04:00:00Z",
  endsAt: "2028-02-01T05:00:00Z",
  seasonYear: 2027,
  source: "order",
  orderId: "o",
  subscriptionId: "s",
  revokedAt: null,
  revokedReason: null,
  ...patch,
});
const sub = (plan: string) => ({
  id: "s",
  plan,
  status: "active",
  cancelAtPeriodEnd: false,
  originOrderId: "o",
});
const at = (plan: string, periods: MembershipPeriod[], now: string) =>
  renewalUnderway(sub(plan), periods, settings, new Date(now));

describe("renewalUnderway", () => {
  it("covers a season pass on the first day of the next season only", () => {
    const pass = [period({})];
    expect(at("season", pass, "2028-02-01T06:00:00Z")).toBe(false);
    expect(at("season", pass, "2028-08-01T03:59:00Z")).toBe(false);
    expect(at("season", pass, "2028-08-01T04:30:00Z")).toBe(true);
    expect(at("season", pass, "2028-08-02T04:30:00Z")).toBe(false);
  });

  it("keeps the season date when the renewal has moved from the pass to monthly", () => {
    const pass = [period({})];
    expect(at("monthly", pass, "2028-02-01T06:00:00Z")).toBe(false);
    expect(at("monthly", pass, "2028-08-01T04:30:00Z")).toBe(true);
  });

  it("waits for the season when a year has moved to the pass", () => {
    const year = (endsAt: string) => [period({ plan: "yearly", seasonYear: null, endsAt })];
    expect(at("season", year("2028-03-10T12:00:00Z"), "2028-03-10T13:00:00Z")).toBe(false);
    expect(at("season", year("2028-03-10T12:00:00Z"), "2028-08-01T04:30:00Z")).toBe(true);
    // Paid into the season, so the charge is the next August.
    expect(at("season", year("2028-09-05T12:00:00Z"), "2028-09-05T13:00:00Z")).toBe(false);
  });

  it("covers the last part month of monthly kept until a season", () => {
    const month = [
      period({ plan: "monthly", seasonYear: null, startsAt: "2027-06-15T12:00:00Z", endsAt: "2027-07-15T12:00:00Z" }),
    ];
    // Stripe has already marked the period that began on July 15 as the last one.
    const last = (stopsAt: string | null) =>
      renewalUnderway(
        { ...sub("monthly"), cancelAtPeriodEnd: true, stopsAt },
        month,
        settings,
        new Date("2027-07-15T12:30:00Z"),
      );
    expect(last("2027-08-01T04:00:00Z")).toBe(true);
    expect(last("2027-07-15T12:00:00Z")).toBe(false);
    expect(last(null)).toBe(false);
  });

  it("asks only the newest period of this subscription", () => {
    const month = (id: string, endsAt: string, patch: Partial<MembershipPeriod> = {}) =>
      period({ id, plan: "monthly", seasonYear: null, endsAt, ...patch });
    const now = "2028-04-10T13:00:00Z";
    const ended = month("a", "2028-04-10T12:00:00Z");
    expect(at("monthly", [ended], now)).toBe(true);
    expect(at("monthly", [ended, month("b", "2028-05-10T12:00:00Z")], now)).toBe(false);
    const other = month("c", "2028-05-10T12:00:00Z", { orderId: null, subscriptionId: null });
    expect(at("monthly", [ended, other], now)).toBe(true);
    expect(at("monthly", [], now)).toBe(false);
  });
});
