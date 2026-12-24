/**
 * A purchase whose first renewal would be further ahead than Stripe accepts is
 * sold as one payment (first-charge.ts). Found in the Stripe test mode run of
 * 2026-12-24: the subscription was refused, and the hourly run asked again for
 * ever while checkout had promised a renewal.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renewalSentence } from "@/components/membership/checkout-copy";
import { bustMemo } from "@/lib/memo-ttl";
import { draftMembership, membershipContext, membershipPreview } from "./checkout";
import { consentSentence } from "./consent";
import { DEFAULT_MEMBERSHIP_SETTINGS as settings } from "./default-settings";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import { fakeDb } from "./test-db";
import type { MembershipPlan } from "./types";

vi.mock("server-only", () => ({}));

const NOW = new Date("2027-04-11T16:00:00.000Z");
const consent = { at: NOW.toISOString(), sentence: "I agree." };

type Row = Record<string, unknown>;

const product = (id: string, cents: number) => ({
  id,
  slug: `beacon-plus-${id}`,
  family: "beacon-plus",
  membership_plan: id,
  price_cents: cents,
  is_active: true,
});

/** An account whose access so far was paid by hand, so nothing of it renews. */
function seed(periods: Row[]) {
  return fakeDb({
    products: [product("monthly", 799), product("season", 4499), product("yearly", 8999)],
    orders: periods.map((p) => ({
      id: `${p.id}-order`,
      user_id: "u",
      amount_cents: 4499,
      refunded_cents: 0,
      paid_at: "2027-04-10T16:00:00.000Z",
      payment_status: "paid",
      payment_method: "paypal",
      context: { kind: "membership", plan: p.plan, includedReview: null, autoRenew: false },
    })),
    coupons: [],
    membership_periods: periods.map((p) => ({
      user_id: "u",
      order_id: `${p.id}-order`,
      source: "order",
      revoked_at: null,
      ...p,
    })),
    membership_subscriptions: [],
    membership_events: [],
  });
}

async function draft(db: ReturnType<typeof fakeDb>, plan: MembershipPlan) {
  const drafted = await draftMembership(db.client, {
    userId: "u",
    plan,
    reviewAddOn: null,
    coupon: null,
    settings,
    now: NOW,
  });
  if (!drafted.ok) throw new Error(drafted.message);
  return drafted.draft;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
});

describe("a card purchase whose first renewal is too far ahead for Stripe", () => {
  // A year paid by hand runs to April 2028. A second year bought now by card
  // starts there and ends in April 2029, 731 days from the purchase.
  const held = {
    id: "year",
    plan: "yearly",
    season_year: null,
    starts_at: "2027-04-11T16:00:00.000Z",
    ends_at: "2028-04-11T16:00:00.000Z",
  };

  it("is one payment: no renewal date, no amount and no consent kept", async () => {
    const d = await draft(seed([held]), "yearly");
    expect(d.purchase.window.endsAt.toISOString()).toBe("2029-04-11T16:00:00.000Z");
    const context = membershipContext(d, {
      plan: "yearly",
      coupon: null,
      settings,
      autoRenew: true,
      renewalConsent: consent,
    });
    expect(context).toMatchObject({
      autoRenew: false,
      renewsAt: null,
      renewalCents: null,
      renewalConsent: null,
      windowEndsAt: "2029-04-11T16:00:00.000Z",
    });
  });

  it("says so at checkout, and asks for no agreement to a renewal", async () => {
    const d = await draft(seed([held]), "yearly");
    const preview = membershipPreview(d, { plan: "yearly", coupon: null, settings });
    expect(preview.renewsAt).toBeNull();
    expect(consentSentence("yearly", preview)).toBeNull();
    expect(renewalSentence("yearly", preview, "stripe")).toBe(
      "This is one payment. It does not renew.",
    );
  });

  it("still renews a first year, whose renewal is a year away", async () => {
    const d = await draft(seed([]), "yearly");
    const context = membershipContext(d, {
      plan: "yearly",
      coupon: null,
      settings,
      autoRenew: true,
      renewalConsent: consent,
    });
    expect(context).toMatchObject({
      autoRenew: true,
      renewsAt: "2028-04-11T16:00:00.000Z",
      renewalCents: 8999,
      renewalConsent: consent,
    });
  });
});
