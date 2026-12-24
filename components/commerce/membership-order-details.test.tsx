import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { renewalSentence } from "@/lib/commerce/describe";
import type { MembershipContext } from "@/lib/membership/types";
import { IncludedReviewState } from "./included-review-state";
import {
  membershipAccessRow,
  membershipRenewalWords,
  membershipStatusSentence,
} from "./membership-order-details";

const context = {
  autoRenew: false,
  windowStartsAt: "2027-08-01T04:00:00Z",
  windowEndsAt: "2028-02-01T05:00:00Z",
  renewsAt: null,
  renewalCents: null,
} as MembershipContext;

describe("membership order words", () => {
  it("holds back dates until a PayPal or Venmo payment is confirmed", () => {
    for (const payment_status of ["unpaid", "awaiting_confirmation", "expired"] as const) {
      const order = { payment_status, payment_method: "venmo" } as const;
      expect(membershipAccessRow(order, context)?.value).toBe("Set when the payment is confirmed");
      expect(membershipRenewalWords(context, order)).toBe("It does not renew.");
    }
  });

  it("prints the same last day in the access row and the end sentence", () => {
    const order = { payment_status: "paid", payment_method: "paypal" } as const;
    expect(membershipAccessRow(order, context)?.value).toContain("through Jan 31, 2028");
    expect(renewalSentence(context)).toContain("ends on Jan 31, 2028");
  });

  it("names no dates while a paid order's access is waiting", () => {
    const waiting = { ...context, autoRenew: true, renewsAt: "2028-08-01T04:00:00Z", accessWaiting: true };
    const at = (payment_status: "paid" | "refunded", payment_method: "stripe" | "paypal" = "stripe") => {
      const order = { payment_status, payment_method, customer_reported_paid_at: null };
      return [
        membershipAccessRow(order, waiting)?.value ?? null,
        membershipRenewalWords(waiting, order),
        membershipStatusSentence(order, "Aug 9, 2027", 24, true),
      ];
    };
    expect(at("paid")).toEqual([
      "Not started yet",
      "Its renewal date is set when your access starts.",
      "This order is paid. Your access has not started yet. We are checking this order and will be in touch.",
    ]);
    expect(at("paid", "paypal")[1]).toBe("It does not renew.");
    expect(at("refunded")).toEqual([
      null,
      "It does not renew.",
      "This order was refunded on Aug 9, 2027. It had not given any access.",
    ]);
  });

  it("does not present a refunded or canceled window as access", () => {
    expect(membershipAccessRow({ payment_status: "refunded", payment_method: "stripe" }, context)?.label).toBe(
      "Access before the refund",
    );
    expect(membershipAccessRow({ payment_status: "cancelled", payment_method: "stripe" }, context)).toBeNull();
  });
});

describe("an inactive review code", () => {
  const perk = {
    code: "ABC",
    productName: "Basic Review",
    expiresAt: null,
    state: "replaced" as const,
    usedOnOrderNumber: null,
  };
  const render = (replacedByNewer?: boolean) =>
    renderToStaticMarkup(
      <IncludedReviewState included="basic" paymentStatus="paid" perk={{ ...perk, replacedByNewer }} />,
    );

  it("says it was replaced only when a newer code took its place", () => {
    expect(render()).toContain("This code no longer works.");
    expect(render()).not.toContain("replaced");
    expect(render(true)).toContain("replaced by a newer one");
  });
});
