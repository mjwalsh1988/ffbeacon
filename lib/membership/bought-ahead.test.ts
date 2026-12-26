/**
 * A membership bought before the program opens: its paid time counts from the
 * start, its first renewal comes after that time, and checkout says so. The
 * season pass keeps its own dates.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  accessSentence,
  manualNote,
  planChoice,
  renewalSentence,
  type CheckoutMethod,
} from "@/components/membership/checkout-copy";
import { cardChoiceBody } from "@/components/membership/checkout-payment-field";
import { draftFromFacts, membershipContext, membershipPreview, type MembershipFacts } from "./checkout";
import { mergeMembershipSettings } from "./default-settings";
import type { MembershipPlan } from "./types";

vi.mock("server-only", () => ({}));

const NOW = new Date("2026-12-24T17:00:00.000Z");
const settings = mergeMembershipSettings({ sales: { enabled: true }, programStartsOn: "2027-02-01" });
const reviewPrices = { basic: 495, premium: 1995 };
const product = (cents: number) => ({ price_cents: cents, name: "Plan" });
const facts = {
  products: { monthly: product(799), season: product(4499), yearly: product(8999) },
  periods: [],
  periodPayments: {},
  liveSubscription: null,
  reviewPrices,
} as unknown as MembershipFacts;

function buy(plan: MembershipPlan) {
  const drafted = draftFromFacts(facts, { plan, reviewAddOn: null, coupon: null, settings, now: NOW });
  if (!drafted.ok) throw new Error(drafted.message);
  const args = { plan, coupon: null, settings };
  return {
    context: membershipContext(drafted.draft, { ...args, autoRenew: true }),
    quote: membershipPreview(drafted.draft, args),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a membership bought on December 24, 2026", () => {
  it.each([
    ["monthly", "2027-02-01T05:00:00.000Z", "2027-03-01T05:00:00.000Z", "2027-03-01T05:00:00.000Z"],
    ["yearly", "2027-02-01T05:00:00.000Z", "2028-02-01T05:00:00.000Z", "2028-02-01T05:00:00.000Z"],
    ["season", "2027-08-01T04:00:00.000Z", "2028-02-01T05:00:00.000Z", "2028-08-01T04:00:00.000Z"],
  ] as const)("%s counts from its start and renews after the paid time", (plan, starts, ends, renews) => {
    expect(buy(plan).context).toMatchObject({
      windowStartsAt: starts,
      windowEndsAt: ends,
      renewsAt: renews,
      autoRenew: true,
    });
  });

  it.each([
    ["monthly", "February 1, 2027", "March 1, 2027"],
    ["yearly", "February 1, 2027", "February 1, 2028"],
    ["season", "August 1, 2027", "August 1, 2028"],
  ] as const)("%s is dated at checkout, and never from today", (plan, starts, renews) => {
    const { quote } = buy(plan);
    expect(quote.reviewCodeLife).toBe(
      "The review code expires 12 months after we issue it, or after Beacon Plus starts if that is later. Beacon Plus starts on February 1, 2027.",
    );
    for (const method of ["stripe", "paypal"] as CheckoutMethod[]) {
      const said = [
        planChoice(plan, quote, reviewPrices).access,
        accessSentence(plan, quote, method),
        renewalSentence(plan, quote, method),
        cardChoiceBody(true, quote.startsNow),
        method === "stripe" ? "" : manualNote(plan, quote, 24, method),
      ].join(" ");
      expect(said).toContain(`Access from ${starts}`);
      expect(said).not.toMatch(/today|as soon as|when we confirm|from the (time|moment)|hours to start/);
      if (method === "stripe") expect(said).toContain(`Renews ${renews} at`);
    }
  });
});
