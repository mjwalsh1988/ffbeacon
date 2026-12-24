/**
 * The membership page's reads with the signed-in client. A signed-in account may
 * select only some columns of orders, and naming any other one makes Postgres
 * refuse the whole read, so every orders column these reads name is checked here.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OWNER_ORDER_COLUMNS } from "@/lib/commerce/orders";
import type { Database } from "@/lib/database.types";
import { fakeDb } from "@/lib/membership/test-db";
import { loadWaitingRenewal } from "@/lib/membership/waiting-renewal";

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/stripe/client", async (original) => ({
  ...(await original<object>()),
  stripeMode: () => "current",
}));

const { memberOrdersSummary } = await import("./member-orders-summary");
const { readMembershipPayments, readPeriodOrders, readUsedOrders, readWaitingOrder } =
  await import("./member-data");

/** What the live database grants a signed-in account on orders. */
const GRANTED = new Set(OWNER_ORDER_COLUMNS.split(", "));

type Chain = Record<string, (...args: unknown[]) => unknown>;
const FILTERS = ["eq", "neq", "is", "in", "not", "gt", "gte", "lte", "order"];

/** The client a signed-in reader has: an orders column without a grant is refused. */
function session(client: SupabaseClient<Database>): SupabaseClient<Database> {
  const check = (column: string) => {
    const name = column.trim().replace(/^\w+:(?!:)/, "").split("->")[0];
    if (!GRANTED.has(name)) throw new Error(`permission denied for table orders: ${name}`);
  };
  return {
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: (table: string) => {
      const builder = client.from(table as "orders") as unknown as Chain;
      if (table !== "orders") return builder;
      const select = builder.select;
      builder.select = (columns, options) => {
        (columns as string).split(",").forEach(check);
        return select(columns, options);
      };
      for (const name of FILTERS) {
        const filter = builder[name];
        builder[name] = (column, ...rest) => {
          check(column as string);
          return filter(column, ...rest);
        };
      }
      return builder;
    },
  } as unknown as SupabaseClient<Database>;
}

const NOW = new Date("2027-05-20T16:00:00.000Z");

const passOrder = {
  id: "o2",
  user_id: "u1",
  payment_status: "paid",
  payment_method: "stripe",
  paid_at: "2027-04-20T16:00:00.000Z",
  livemode: true,
  context: {
    kind: "membership",
    plan: "season",
    autoRenew: true,
    monthlyEnding: { choice: "until-season" },
    renewsAt: "2028-08-01T04:00:00.000Z",
    renewalCents: 4499,
  },
};
const periodRow = (over: Record<string, unknown>) => ({
  user_id: "u1",
  season_year: null,
  source: "order",
  subscription_id: null,
  revoked_at: null,
  revoked_reason: null,
  ...over,
});
const passPeriod = periodRow({
  id: "p2",
  plan: "season",
  order_id: "o2",
  starts_at: "2027-08-01T04:00:00.000Z",
  ends_at: "2028-02-01T05:00:00.000Z",
});

describe("orders read as the signed-in member", () => {
  it("names only columns the member may select", async () => {
    const reader = session(fakeDb({ orders: [passOrder], membership_periods: [passPeriod] }).client);
    expect(await loadWaitingRenewal(reader, "u1", NOW)).toEqual({
      orderId: "o2",
      renewsAt: "2028-08-01T04:00:00.000Z",
      amountCents: 4499,
    });
    await readWaitingOrder(reader, "u1");
    await readPeriodOrders(reader, "u1", ["o2"]);
    await readMembershipPayments(reader, "u1", 2);
    await readUsedOrders(reader, "u1", ["FFB-1"]);
  });

  it("carries the later start of a payment that waits", async () => {
    const waiting = {
      id: "o3",
      user_id: "u1",
      order_number: "FFB-3",
      payment_method: "paypal",
      payment_status: "awaiting_confirmation",
      customer_reported_paid_at: "2026-12-24T18:00:00.000Z",
      created_at: "2026-12-24T17:00:00.000Z",
      product_snapshot: { intake_form: "membership" },
      context: { kind: "membership", windowStartsAt: "2027-02-01T05:00:00.000Z" },
    };
    const read = (over = {}) =>
      readWaitingOrder(session(fakeDb({ orders: [{ ...waiting, ...over }] }).client), "u1");
    expect(await read()).toMatchObject({
      number: "FFB-3",
      laterStart:
        "This access starts Feb 1, 2027, or when we confirm your payment if that is later.",
    });
    expect(await read({ created_at: "2027-02-01T05:00:01.000Z" })).toMatchObject({ laterStart: null });
  });

  it("finds no waiting renewal once one was made from the order, even an ended one", async () => {
    const { client } = fakeDb({
      orders: [passOrder],
      membership_periods: [passPeriod],
      membership_subscriptions: [
        { id: "s2", user_id: "u1", plan: "season", status: "canceled", origin_order_id: "o2" },
      ],
    });
    expect(await loadWaitingRenewal(session(client), "u1", NOW)).toBeNull();
  });
});

describe("the payments list", () => {
  const orders = [1, 2, 3].map((n) => ({
    id: `o${n}`,
    user_id: "u1",
    created_at: `2027-0${n}-01T00:00:00.000Z`,
    product_snapshot: { intake_form: "membership" },
  }));
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("says that a read failed", async () => {
    const db = fakeDb({ orders });
    db.failNext("orders", "select");
    expect(await readMembershipPayments(db.client, "u1", 1)).toEqual({
      rows: [],
      total: 0,
      page: 1,
      failed: true,
    });
  });

  it.each(["an empty answer", "a refused range"])("reads the last page past the end, after %s", async (how) => {
    const db = fakeDb({ orders });
    if (how === "a refused range") {
      db.failNext("orders", "select", { code: "PGRST103", message: "out of range" });
    }
    const read = await readMembershipPayments(db.client, "u1", 9);
    expect(read).toMatchObject({ total: 3, page: 1, failed: false });
    expect(read.rows.map((r) => r.id)).toEqual(["o3", "o2", "o1"]);
  });
});

describe("the Orders page block", () => {
  it("says which of two renewals a payment dispute has stopped", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      const monthly = periodRow({
        id: "p1",
        plan: "monthly",
        order_id: "o1",
        starts_at: "2027-05-11T04:00:00.000Z",
        ends_at: "2027-06-11T04:00:00.000Z",
      });
      const heldMonthly = {
        id: "s1",
        user_id: "u1",
        plan: "monthly",
        status: "active",
        cancel_at_period_end: true,
        current_period_end: "2027-06-11T04:00:00.000Z",
        renewal_amount_cents: 799,
        renewal_held_at: "2027-05-19T04:00:00.000Z",
        origin_order_id: "o1",
        metadata: {},
      };
      const line = async (orders: Record<string, unknown>[]) => {
        const { client } = fakeDb({
          orders,
          membership_periods: [monthly, passPeriod],
          membership_subscriptions: [heldMonthly],
        });
        return renderToStaticMarkup(await memberOrdersSummary(session(client)));
      };
      expect(await line([passOrder])).toContain(
        "Your access runs through June 10, 2027. Your monthly renewal is stopped while a payment dispute with your bank is open. Your season pass renews August 1, 2028 for $44.99.",
      );
      expect(await line([])).toContain("2027. Renewal is stopped while a payment dispute");
    } finally {
      vi.useRealTimers();
    }
  });

  it("names a season pass that starts after days without access", async () => {
    vi.useFakeTimers({ now: new Date("2027-04-20T16:00:00.000Z"), toFake: ["Date"] });
    try {
      const monthly = periodRow({
        id: "p1",
        plan: "monthly",
        order_id: "o1",
        starts_at: "2027-04-10T04:00:00.000Z",
        ends_at: "2027-05-11T04:00:00.000Z",
      });
      const { client } = fakeDb({ membership_periods: [monthly, passPeriod] });
      expect(renderToStaticMarkup(await memberOrdersSummary(session(client)))).toContain(
        "Your access runs through May 10, 2027. It does not renew. You will not have access from May 11, 2027 through July 31, 2027. Your season pass starts August 1, 2027.",
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
