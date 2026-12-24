import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS as settings } from "./default-settings";
import { planPurchase, type PurchaseInput } from "./eligibility";
import type { LiveSubscription } from "./store";
import type { MembershipPeriod, MembershipPlan, PeriodPlan } from "./types";

const PLANS: MembershipPlan[] = ["monthly", "season", "yearly"];
const RANK = { monthly: 1, season: 2, yearly: 3 };
const IN_SEASON = new Date("2027-10-10T16:00:00Z");
const OFF_SEASON = new Date("2027-04-10T16:00:00Z");
const BEFORE_PAYWALL = new Date("2027-01-10T16:00:00Z");

function held(plan: PeriodPlan, now: Date, over: Partial<MembershipPeriod> = {}): MembershipPeriod {
  return {
    id: `held-${plan}`,
    userId: "u",
    plan,
    startsAt: new Date(now.getTime() - 5 * 86_400_000).toISOString(),
    endsAt: new Date(now.getTime() + 25 * 86_400_000).toISOString(),
    seasonYear: plan === "season" ? 2027 : null,
    source: plan === "comp" ? "admin" : "order",
    orderId: "o",
    subscriptionId: null,
    revokedAt: null,
    revokedReason: null,
    ...over,
  };
}

const renewing = (plan: MembershipPlan, ending = false): LiveSubscription => ({
  id: "s",
  plan,
  status: "active",
  cancelAtPeriodEnd: ending,
  currentPeriodEnd: null,
});

const buy = (plan: MembershipPlan, over: Partial<PurchaseInput> = {}) =>
  planPurchase({
    plan,
    periods: [],
    periodPayments: {},
    liveSubscription: null,
    now: OFF_SEASON,
    settings,
    ...over,
  });

describe("planPurchase with a renewal running", () => {
  for (const have of PLANS) {
    for (const want of PLANS) {
      const allowed = RANK[want] > RANK[have];
      it(`${have} renewing, buying ${want}: ${allowed ? "allowed" : "refused"}`, () => {
        const result = buy(want, {
          periods: [held(have, OFF_SEASON)],
          liveSubscription: renewing(have),
        });
        // A season pass in April does not overlap a smaller plan, so it is a purchase.
        expect(result.ok).toBe(allowed);
      });
    }
  }

  it("points a canceling subscriber at the membership page", () => {
    const result = buy("monthly", { liveSubscription: renewing("monthly", true) });
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.message).toContain("membership page");
  });
});

describe("planPurchase without a renewal", () => {
  for (const now of [OFF_SEASON, IN_SEASON]) {
    for (const have of PLANS) {
      for (const want of PLANS) {
        const season = now === IN_SEASON ? "in season" : "out of season";
        it(`holding ${have}, buying ${want}, ${season}`, () => {
          const result = buy(want, {
            now,
            periods: [held(have, now)],
            periodPayments: { [`held-${have}`]: { netPaidCents: 1000, paidAt: null } },
          });
          if (!result.ok) throw new Error(result.message);
          // The future season pass held out of season is still a held period.
          if (RANK[want] > RANK[have] && !(want === "season" && now === OFF_SEASON)) {
            expect(result.kind).toBe("upgrade");
            expect(result.replacesPeriodIds).toEqual([`held-${have}`]);
            expect(result.upgradeFromPlan).toBe(have);
            expect(result.creditCents).toBeGreaterThan(0);
          } else {
            expect(result.kind).toBe(want === have ? "extend" : "purchase");
            expect(result.creditCents).toBe(0);
          }
        });
      }
    }
  }

  it("starts a yearly upgrade now, not after the replaced month", () => {
    const result = buy("yearly", { periods: [held("monthly", OFF_SEASON)] });
    expect(result.ok && result.window.startsAt).toEqual(OFF_SEASON);
  });

  it("never credits or replaces comp access", () => {
    const result = buy("yearly", { periods: [held("comp", OFF_SEASON)] });
    expect(result).toMatchObject({ ok: true, kind: "purchase", replacesPeriodIds: [] });
  });

  it("ignores revoked periods", () => {
    const revoked = held("monthly", OFF_SEASON, {
      revokedAt: OFF_SEASON.toISOString(),
      revokedReason: "refund",
    });
    expect(buy("yearly", { periods: [revoked] })).toMatchObject({ kind: "purchase" });
  });

  it("starts on the paywall date when bought before it", () => {
    const result = buy("monthly", { now: BEFORE_PAYWALL });
    expect(result.ok && result.window.startsAt.toISOString()).toBe("2027-02-01T05:00:00.000Z");
  });

  it("credits and replaces a held future season pass when buying yearly", () => {
    const pass = held("season", OFF_SEASON, {
      startsAt: "2027-08-01T04:00:00Z",
      endsAt: "2028-02-01T05:00:00Z",
    });
    const paid = { netPaidCents: 4499, paidAt: OFF_SEASON.toISOString() };
    const result = buy("yearly", { periods: [pass], periodPayments: { [pass.id]: paid } });
    expect(result).toMatchObject({ kind: "upgrade", creditCents: 4499 });
  });

  it("credits a pass bought mid-season from the day it was paid", () => {
    const pass = held("season", IN_SEASON, {
      startsAt: "2027-08-01T04:00:00Z",
      endsAt: "2028-02-01T05:00:00Z",
    });
    const paid = { netPaidCents: 6200, paidAt: "2027-12-01T05:00:00Z" };
    const result = buy("yearly", {
      now: new Date("2027-12-02T05:00:00Z"),
      periods: [pass],
      periodPayments: { [pass.id]: paid },
    });
    // One day of the 62 bought is used.
    expect(result).toMatchObject({ kind: "upgrade", creditCents: 6100 });
  });

  it("credits nothing for a month that is kept until a season starts", () => {
    const july = new Date("2027-07-20T16:00:00Z");
    const month = held("monthly", july, {
      startsAt: "2027-07-15T16:00:00Z",
      endsAt: "2027-08-15T16:00:00Z",
    });
    const periodPayments = { [month.id]: { netPaidCents: 799, paidAt: month.startsAt } };
    const result = buy("season", { now: july, periods: [month], periodPayments });
    expect(result).toMatchObject({
      ok: true,
      kind: "purchase",
      creditCents: 0,
      replacesPeriodIds: [],
      // Its renewal still has to stop.
      upgradeFromPlan: "monthly",
    });
    // The kept month is still worth its own unused time to a later upgrade.
    const yearly = buy("yearly", { now: july, periods: [month], periodPayments });
    expect(yearly.ok && yearly.creditCents).toBeGreaterThan(600);
  });

  it("before the paywall date, replaces a period that has not started", () => {
    const month = held("monthly", BEFORE_PAYWALL, {
      startsAt: "2027-02-01T05:00:00Z",
      endsAt: "2027-03-01T05:00:00Z",
    });
    const result = buy("yearly", {
      now: BEFORE_PAYWALL,
      periods: [month],
      periodPayments: { [month.id]: { netPaidCents: 799, paidAt: BEFORE_PAYWALL.toISOString() } },
    });
    expect(result).toMatchObject({
      kind: "upgrade",
      creditCents: 799,
      replacesPeriodIds: [month.id],
      window: { startsAt: new Date("2027-02-01T05:00:00Z") },
    });
  });

  it("keeps a month that runs out behind other access, and starts after both", () => {
    const comp = held("comp", OFF_SEASON, { endsAt: "2027-04-20T16:00:00.000Z" });
    const month = held("monthly", OFF_SEASON);
    const result = buy("yearly", { periods: [comp, month] });
    expect(result).toMatchObject({ kind: "purchase", creditCents: 0, replacesPeriodIds: [] });
    expect(result.ok && result.window.startsAt.toISOString()).toBe(month.endsAt);
  });

  it("sells the next season when this one is held", () => {
    const pass = held("season", OFF_SEASON, {
      startsAt: "2027-08-01T04:00:00Z",
      endsAt: "2028-02-01T05:00:00Z",
    });
    expect(buy("season", { periods: [pass] })).toMatchObject({ kind: "extend", seasonYear: 2028 });
  });

  it("refuses a season that other access already covers", () => {
    const comp = held("comp", OFF_SEASON, { endsAt: "2028-03-01T05:00:00Z" });
    expect(buy("season", { periods: [comp] })).toMatchObject({ ok: false });
  });
});
