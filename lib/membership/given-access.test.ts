/** What an order page says once access was given to an order that is marked waiting. */

import { describe, expect, it, vi } from "vitest";
import {
  membershipAccessRow,
  membershipRenewalWords,
} from "@/components/commerce/membership-order-details";
import type { Order } from "@/lib/commerce/types";
import { withGivenAccess } from "./given-access";
import { fakeDb } from "./test-db";
import type { MembershipContext } from "./types";

const order = {
  id: "o",
  user_id: "u",
  payment_status: "paid",
  payment_method: "stripe",
  paid_at: "2027-04-10T16:00:00Z",
  context: {
    kind: "membership",
    plan: "yearly",
    autoRenew: true,
    renewsAt: "2028-04-10T16:00:00Z",
    renewalCents: 8999,
    windowStartsAt: "2027-04-10T16:00:00Z",
    windowEndsAt: "2028-04-10T16:00:00Z",
    accessWaiting: true,
  },
} as unknown as Order;

const period = (over: Record<string, unknown> = {}) => ({
  id: "p",
  user_id: "u",
  order_id: null,
  plan: "comp",
  starts_at: "2027-04-12T04:00:00Z",
  ends_at: "2027-05-12T04:00:00Z",
  created_at: "2027-04-12T04:00:00Z",
  revoked_at: null,
  ...over,
});

async function page(periods: object[], over: Partial<Order> = {}) {
  const db = fakeDb({ membership_periods: periods as Record<string, unknown>[] });
  const shown = await withGivenAccess(db.client, { ...order, ...over });
  const context = shown.context as MembershipContext;
  return {
    waiting: context.accessWaiting,
    access: membershipAccessRow(shown, context)?.value,
    renewal: membershipRenewalWords(context, shown),
  };
}

const WAITING = {
  waiting: true,
  access: "Not started yet",
  renewal: "Its renewal date is set when your access starts.",
};

describe("a paid order marked as waiting for its access", () => {
  it("names the dates given by hand, and no renewal", async () => {
    const shown = await page([period()]);
    expect(shown.waiting).toBe(false);
    expect(shown.access).toContain("through May 11, 2027");
    expect(shown.renewal).toBe("It does not renew, and ends on May 11, 2027.");
  });

  it("joins time added after it", async () => {
    const more = period({ id: "p2", starts_at: "2027-05-12T04:00:00Z", ends_at: "2027-06-12T04:00:00Z" });
    const { access } = await page([period(), more]);
    expect(access).toContain("Apr 12, 2027");
    expect(access).toContain("through Jun 11, 2027");
  });

  it("names the order's own period when it has one", async () => {
    const own = period({ order_id: "o", plan: "yearly", ends_at: "2028-04-12T04:00:00Z" });
    const shown = await page([own, period({ id: "p2" })]);
    expect(shown.access).toContain("through Apr 11, 2028");
    expect(shown.renewal).toContain("It renews automatically");
  });

  it.each([
    ["nothing was given", []],
    ["the free access was removed", [period({ revoked_at: "2027-04-13T04:00:00Z" })]],
    ["it was given before the payment", [period({ created_at: "2027-03-01T04:00:00Z" })]],
    ["it is another account's", [period({ user_id: "other" })]],
    ["it is another order's", [period({ order_id: "other", plan: "monthly" })]],
  ])("still says it is waiting when %s", async (_name, periods) => {
    expect(await page(periods)).toEqual(WAITING);
  });

  it("does not claim access for a refunded order", async () => {
    expect((await page([period()], { payment_status: "refunded" })).waiting).toBe(true);
  });

  it("is left as it was when the periods cannot be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fakeDb({ membership_periods: [period()] });
    db.failNext("membership_periods", "select");
    expect(await withGivenAccess(db.client, order)).toBe(order);
    log.mockRestore();
  });
});
