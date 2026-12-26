import { beforeEach, describe, expect, it, vi } from "vitest";
import { signPayloadForTest } from "@/lib/donate/webhook-signature";

const SECRET = "whsec_test_orders";
const ORDER_ID = "11111111-1111-4111-8111-111111111111";

type Row = Record<string, unknown>;

/** A small in-memory stand-in for the three tables this route touches. */
const db = {
  orders: [] as Row[],
  order_events: [] as Row[],
  payment_webhook_events: [] as Row[],
  donation_receipts: [] as Row[],
};

let rpcResult = true;

/** The next reads of a table that fail, after `skip` that work. */
const failing = { table: null as string | null, skip: 0 };
/** The next update that is awaited on its own, with no row asked back, fails once. */
let failNextWrite = false;
const rpc = vi.fn();

function makeBuilder(table: keyof typeof db) {
  const filters: Array<[string, unknown]> = [];
  const lists: Array<[string, unknown[]]> = [];
  const below: Array<[string, number]> = [];
  let mode: "select" | "update" = "select";
  let patch: Row = {};
  const readError = () => {
    if (mode !== "select" || failing.table !== table) return null;
    if (failing.skip > 0) {
      failing.skip -= 1;
      return null;
    }
    failing.table = null;
    return { message: "timeout" };
  };
  /** A column, or a key inside a json column. */
  const read = (row: Row, col: string) => {
    const [head, key] = col.split("->>");
    return key ? (row[head] as Row | null | undefined)?.[key] : row[head];
  };
  const matches = () =>
    db[table].filter(
      (row) =>
        filters.every(([col, value]) => (read(row, col) ?? null) === value) &&
        lists.every(([col, values]) => values.includes(row[col])) &&
        below.every(([col, value]) => ((row[col] as number | undefined) ?? 0) < value),
    );

  const builder = {
    select: () => builder,
    order: () => builder,
    limit: () => builder,
    eq: (col: string, value: unknown) => {
      filters.push([col, value]);
      return builder;
    },
    in: (col: string, values: unknown[]) => {
      lists.push([col, values]);
      return builder;
    },
    lt: (col: string, value: number) => {
      below.push([col, value]);
      return builder;
    },
    is: (col: string, value: unknown) => {
      filters.push([col, value]);
      return builder;
    },
    update: (row: Row) => {
      mode = "update";
      patch = row;
      return builder;
    },
    insert: async (row: Row) => {
      if (table === "payment_webhook_events") {
        const exists = db.payment_webhook_events.some((r) => r.event_id === row.event_id);
        if (exists) return { error: { code: "23505", message: "duplicate" } };
      }
      db[table].push({ ...row });
      return { error: null };
    },
    maybeSingle: async () => {
      const error = readError();
      if (error) return { data: null, error };
      const rows = matches();
      if (mode === "update") rows.forEach((r) => Object.assign(r, patch));
      return { data: rows[rows.length - 1] ?? null, error: null };
    },
    then: (resolve: (v: { data: Row[] | null; error: { message: string } | null }) => void) => {
      if (mode === "update" && failNextWrite) {
        failNextWrite = false;
        resolve({ data: null, error: { message: "timeout" } });
        return;
      }
      const rows = matches();
      if (mode === "update") rows.forEach((r) => Object.assign(r, patch));
      resolve({ data: rows, error: null });
    },
  };
  return builder;
}

const fakeAdmin = {
  from: (table: string) => {
    if (table === "commerce_settings") {
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
      };
    }
    return makeBuilder(table as keyof typeof db);
  },
  rpc: (...args: unknown[]) => rpc(...args),
};

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => fakeAdmin }));

const afterTasks: Array<() => unknown> = [];
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (fn: () => unknown) => afterTasks.push(fn),
}));

const followUp = vi.fn(async () => {});
const notify = vi.hoisted(() => ({
  duplicate: vi.fn(async () => {}),
  mismatch: vi.fn(async () => {}),
  opened: vi.fn(async () => {}),
  closed: vi.fn(async () => {}),
}));
const emailCustomer = vi.hoisted(() => vi.fn(async () => ({ status: "sent" })));

vi.mock("@/lib/commerce/notify", () => ({
  notifyDuplicatePayment: notify.duplicate,
  notifyAmountMismatch: notify.mismatch,
  notifyDisputeOpened: notify.opened,
  notifyDisputeClosed: notify.closed,
  notifyOrderPaid: vi.fn(async () => {}),
  adminEmailFor: () => "owner@example.com",
}));

const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email/send", async (original) => ({
  ...(await original<typeof import("@/lib/email/send")>()),
  sendEmail: send,
}));

const intent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/stripe/client", async (original) => ({
  ...(await original<typeof import("@/lib/stripe/client")>()),
  retrievePaymentIntent: intent,
}));

vi.mock("@/lib/commerce/orders", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/orders")>()),
  emailCustomer,
}));

const renewal = vi.hoisted(() => ({ handle: vi.fn() }));
vi.mock("@/lib/membership/renewals", async (original) => {
  const real = await original<typeof import("@/lib/membership/renewals")>();
  renewal.handle.mockImplementation(real.handleRenewalEvent);
  return { ...real, handleRenewalEvent: renewal.handle };
});

const followCard = vi.hoisted(() => vi.fn());
vi.mock("@/lib/membership/stripe", async (original) => ({
  ...(await original<typeof import("@/lib/membership/stripe")>()),
  followCustomerDefaultCard: followCard,
}));

const revoke = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/membership/grants", async (original) => ({
  ...(await original<typeof import("@/lib/membership/grants")>()),
  revokePeriodForOrder: revoke,
}));

import { closeOpenSession } from "@/lib/commerce/stripe";
import { POST } from "./route";

function baseOrder(patch: Row = {}): Row {
  return {
    id: ORDER_ID,
    order_number: "FFB-100001",
    user_id: "u1",
    amount_cents: 1995,
    refunded_cents: 0,
    refund_note: null,
    payment_method: "stripe",
    payment_status: "unpaid",
    fulfillment_status: "pending_payment",
    stripe_session_id: "cs_test_current",
    stripe_payment_intent_id: null,
    duplicate_payment_intent_id: null,
    duplicate_resolved_at: null,
    mismatch_amount_cents: null,
    livemode: null,
    ...patch,
  };
}

function session(patch: Row = {}): Row {
  return {
    id: "cs_test_current",
    amount_total: 1995,
    currency: "usd",
    payment_status: "paid",
    payment_intent: "pi_first",
    metadata: { product: "ffbeacon_order", order_id: ORDER_ID },
    ...patch,
  };
}

let eventCounter = 0;

async function deliver(type: string, object: Row, id?: string, livemode = false) {
  const payload = JSON.stringify({
    id: id ?? `evt_${++eventCounter}`,
    type,
    created: 1_800_000_000,
    livemode,
    data: { object },
  });
  const header = signPayloadForTest(payload, SECRET, Math.floor(Date.now() / 1000));
  const res = await POST(
    new Request("http://localhost/api/orders/webhook", {
      method: "POST",
      body: payload,
      headers: { "stripe-signature": header },
    }),
  );
  return { status: res.status, body: (await res.json()) as Row };
}

const order = () => db.orders[0];

beforeEach(() => {
  process.env.STRIPE_ORDERS_WEBHOOK_SECRET = SECRET;
  db.orders.length = 0;
  db.order_events.length = 0;
  db.payment_webhook_events.length = 0;
  db.donation_receipts.length = 0;
  send.mockReset().mockResolvedValue({ ok: true, id: "re_1" });
  intent.mockReset().mockResolvedValue({ ok: true, data: { metadata: {} } });
  db.orders.push(baseOrder());
  afterTasks.length = 0;
  rpcResult = true;
  failing.table = null;
  failing.skip = 0;
  failNextWrite = false;
  followCard.mockReset();
  revoke.mockReset();
  rpc.mockReset();
  rpc.mockImplementation(async (name: string, args: Row) => {
    if (name !== "try_mark_order_paid") return { data: [], error: null };
    if (!rpcResult) return { data: false, error: null };
    Object.assign(order(), {
      payment_status: "paid",
      fulfillment_status: "queued",
      stripe_payment_intent_id: args.p_payment_intent_id ?? order().stripe_payment_intent_id,
    });
    rpcResult = false;
    return { data: true, error: null };
  });
  Object.values(notify).forEach((fn) => fn.mockClear());
  emailCustomer.mockClear();
  followUp.mockClear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("verification", () => {
  it("refuses an unverified request and touches nothing", async () => {
    const res = await POST(
      new Request("http://localhost/api/orders/webhook", {
        method: "POST",
        body: "{}",
        headers: { "stripe-signature": "t=1,v1=abc" },
      }),
    );
    expect(res.status).toBe(400);
    expect(db.payment_webhook_events).toHaveLength(0);
  });

  it("fails closed without the secret", async () => {
    delete process.env.STRIPE_ORDERS_WEBHOOK_SECRET;
    const res = await POST(
      new Request("http://localhost/api/orders/webhook", { method: "POST", body: "{}" }),
    );
    expect(res.status).toBe(400);
  });
});

describe("the event ledger", () => {
  it("answers an unknown event 200 unhandled, and records nothing", async () => {
    const { status, body } = await deliver("invoice.created", {});
    expect(status).toBe(200);
    expect(body).toEqual({ received: true, handled: false });
    expect(db.payment_webhook_events).toHaveLength(0);
  });

  it("claims a renewal event once, so its redelivery does no work", async () => {
    const first = await deliver("invoice.paid", {}, "evt_invoice");
    expect(first.body).toMatchObject({ handled: false, reason: "not-membership" });
    const again = await deliver("invoice.paid", {}, "evt_invoice");
    expect(again.body).toMatchObject({ reason: "duplicate-event" });
  });

  it("sends a renewal's emails and still asks Stripe to retry an unfinished one", async () => {
    renewal.handle.mockResolvedValueOnce({ handled: true, orderId: ORDER_ID, followUp, retry: true });
    const first = await deliver("invoice.paid", {}, "evt_half");
    expect(first.status).toBe(500);
    expect(afterTasks).toEqual([followUp]);
    expect(db.payment_webhook_events[0].completed_at).toBeUndefined();
    renewal.handle.mockResolvedValueOnce({ handled: true, orderId: ORDER_ID });
    const again = await deliver("invoice.paid", {}, "evt_half");
    expect(again).toMatchObject({ status: 200, body: { handled: true } });
    expect(afterTasks).toHaveLength(1);
  });

  it("answers a completed redelivery duplicate-event and touches nothing", async () => {
    await deliver("checkout.session.completed", session(), "evt_same");
    const eventsBefore = db.order_events.length;
    rpc.mockClear();
    const { body } = await deliver("checkout.session.completed", session(), "evt_same");
    expect(body).toMatchObject({ handled: false, reason: "duplicate-event" });
    expect(rpc).not.toHaveBeenCalled();
    expect(db.order_events).toHaveLength(eventsBefore);
  });

  it("processes a row whose earlier delivery never completed", async () => {
    db.payment_webhook_events.push({ event_id: "evt_crashed", completed_at: null });
    const { body } = await deliver("checkout.session.completed", session(), "evt_crashed");
    expect(body).toMatchObject({ handled: true });
    expect(order().payment_status).toBe("paid");
  });

  it("stamps the row last", async () => {
    await deliver("checkout.session.completed", session(), "evt_stamp");
    const row = db.payment_webhook_events.find((r) => r.event_id === "evt_stamp");
    expect(row?.completed_at).toEqual(expect.any(String));
    expect(row?.order_id).toBe(ORDER_ID);
  });
});

describe("a failed order read", () => {
  /** Answers 500, leaves the ledger row open, and the redelivery does the work. */
  async function failsThenWorks(type: string, object: Row, skip = 0) {
    Object.assign(failing, { table: "orders", skip });
    const first = await deliver(type, object, "evt_retry");
    expect(first.status).toBe(500);
    expect(db.payment_webhook_events[0].completed_at).toBeUndefined();
    const again = await deliver(type, object, "evt_retry");
    expect(again).toMatchObject({ status: 200, body: { handled: true } });
    expect(db.payment_webhook_events[0].completed_at).toEqual(expect.any(String));
  }
  const paid = () =>
    Object.assign(order(), {
      payment_status: "paid",
      fulfillment_status: "queued",
      stripe_payment_intent_id: "pi_first",
    });

  it("is retried for a completed checkout", async () => {
    await failsThenWorks("checkout.session.completed", session());
    expect(order().payment_status).toBe("paid");
  });

  it("is retried for a session found through its metadata", async () => {
    await failsThenWorks("checkout.session.completed", session({ id: "cs_test_older" }), 1);
    expect(order().payment_status).toBe("paid");
  });

  it("is retried for a refund", async () => {
    paid();
    await failsThenWorks("charge.refunded", { payment_intent: "pi_first", amount_refunded: 1995 });
    expect(order().payment_status).toBe("refunded");
  });

  it("is retried for a refund of a duplicate payment", async () => {
    paid();
    order().duplicate_payment_intent_id = "pi_second";
    const charge = { payment_intent: "pi_second", amount_refunded: 1995 };
    await failsThenWorks("charge.refunded", charge, 1);
    expect(order().duplicate_resolved_at).toEqual(expect.any(String));
  });

  it("is retried for a closed chargeback", async () => {
    paid();
    await failsThenWorks("charge.dispute.closed", {
      id: "dp_1",
      amount: 1995,
      payment_intent: "pi_first",
      status: "lost",
    });
    expect(order()).toMatchObject({ dispute_status: "lost", refunded_cents: 1995 });
  });

  it("never reports the same payment as a second one", async () => {
    await deliver("checkout.session.completed", session());
    // The lookup works and the re-read after the lost transition fails.
    Object.assign(failing, { table: "orders", skip: 1 });
    const { status } = await deliver("checkout.session.async_payment_succeeded", session());
    expect(status).toBe(500);
    expect(order().duplicate_payment_intent_id).toBeNull();
  });
});

describe("customer.updated", () => {
  it.each([
    ["updated", true],
    ["unchanged", false],
    ["unknown", false],
  ])("hands the customer to the renewal: %s", async (outcome, handled) => {
    followCard.mockResolvedValueOnce(outcome);
    const { status, body } = await deliver("customer.updated", { id: "cus_1" });
    expect(followCard).toHaveBeenCalledWith(fakeAdmin, "cus_1");
    expect(status).toBe(200);
    expect(body).toMatchObject({ handled, reason: `customer-card-${outcome}` });
  });

  it("asks Stripe to retry when it fails", async () => {
    followCard.mockRejectedValueOnce(new Error("timeout"));
    expect((await deliver("customer.updated", { id: "cus_1" })).status).toBe(500);
    expect(db.payment_webhook_events[0].completed_at).toBeUndefined();
  });

  it("ignores one with no customer id", async () => {
    const { body } = await deliver("customer.updated", {});
    expect(body).toMatchObject({ handled: false, reason: "no-customer" });
    expect(followCard).not.toHaveBeenCalled();
  });
});

describe("session events", () => {
  it("ignores a session that is not an order", async () => {
    const { body } = await deliver(
      "checkout.session.completed",
      session({ metadata: { product: "ffbeacon_donation" } }),
    );
    expect(body).toMatchObject({ handled: false, reason: "not-an-order" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("ignores a metadata order id that is not a uuid", async () => {
    const { body } = await deliver(
      "checkout.session.completed",
      session({
        id: "cs_test_other",
        metadata: { product: "ffbeacon_order", order_id: "1 or 1=1" },
      }),
    );
    expect(body).toMatchObject({ handled: false, reason: "no-order" });
  });

  it("finds a retried session through the metadata", async () => {
    const { body } = await deliver(
      "checkout.session.completed",
      session({ id: "cs_test_older" }),
    );
    expect(body).toMatchObject({ handled: true });
  });

  it("marks paid once across two deliveries and queues one receipt", async () => {
    await deliver("checkout.session.completed", session());
    const { body } = await deliver("checkout.session.async_payment_succeeded", session());
    expect(body).toMatchObject({ handled: false, reason: "already-paid" });
    expect(db.order_events.filter((e) => e.kind === "paid")).toHaveLength(1);
    expect(afterTasks).toHaveLength(1);
  });

  it("records a second payment intent and tells the admin, once", async () => {
    await deliver("checkout.session.completed", session());
    afterTasks.length = 0;
    const { body } = await deliver(
      "checkout.session.completed",
      session({ payment_intent: "pi_second" }),
    );
    expect(body).toMatchObject({ handled: true, reason: "duplicate-payment" });
    expect(order().duplicate_payment_intent_id).toBe("pi_second");
    expect(db.order_events.find((e) => e.kind === "duplicate_payment")).toMatchObject({
      visible_to_customer: false,
    });
    for (const task of afterTasks) await task();
    expect(notify.duplicate).toHaveBeenCalledTimes(1);

    const again = await deliver(
      "checkout.session.completed",
      session({ payment_intent: "pi_second" }),
    );
    expect(again.body).toMatchObject({ reason: "already-paid" });
  });

  it("adopts the intent when the admin confirmed the card order by hand first", async () => {
    Object.assign(order(), { payment_status: "paid", paid_via: "manual" });
    rpcResult = false;
    const { body } = await deliver("checkout.session.completed", session());
    expect(body).toMatchObject({ reason: "already-paid" });
    expect(order().stripe_payment_intent_id).toBe("pi_first");
    expect(order().duplicate_payment_intent_id).toBeNull();
  });

  it("reports a different amount and never calls the RPC", async () => {
    const { body } = await deliver(
      "checkout.session.completed",
      session({ amount_total: 100 }),
    );
    expect(body).toMatchObject({ reason: "amount-mismatch" });
    expect(rpc).not.toHaveBeenCalledWith("try_mark_order_paid", expect.anything());
    expect(order().mismatch_amount_cents).toBe(100);
    expect(order().payment_status).toBe("unpaid");
    expect(db.order_events.find((e) => e.kind === "payment_mismatch")).toMatchObject({
      visible_to_customer: false,
    });
    for (const task of afterTasks) await task();
    expect(notify.mismatch).toHaveBeenCalledTimes(1);
  });

  it("reports a different currency the same way", async () => {
    const { body } = await deliver("checkout.session.completed", session({ currency: "eur" }));
    expect(body).toMatchObject({ reason: "amount-mismatch" });
  });

  it("records a delayed method as pending, once", async () => {
    await deliver("checkout.session.completed", session({ payment_status: "unpaid" }));
    await deliver("checkout.session.completed", session({ payment_status: "unpaid" }));
    expect(order().payment_status).toBe("unpaid");
    expect(db.order_events.filter((e) => e.kind === "payment_pending")).toHaveLength(1);
  });

  it("emails on an async failure while unpaid", async () => {
    const { body } = await deliver("checkout.session.async_payment_failed", session());
    expect(body).toMatchObject({ reason: "async-failed" });
    for (const task of afterTasks) await task();
    expect(emailCustomer).toHaveBeenCalledTimes(1);
  });

  describe("a delayed payment that fails", () => {
    const failed = () => session({ payment_status: "unpaid" });
    const fail = (id?: string) => deliver("checkout.session.async_payment_failed", failed(), id);
    const notices = () => db.order_events.filter((e) => e.kind === "payment_not_found");

    it.each(["unpaid", "expired"])(
      "takes the dead session off an %s order, so it can be paid, switched or canceled",
      async (payment_status) => {
        Object.assign(order(), { payment_status, stripe_session_expires_at: "2027-01-01" });
        await deliver("checkout.session.completed", failed());
        await fail();
        expect(order()).toMatchObject({
          payment_status,
          stripe_session_id: null,
          stripe_session_expires_at: null,
        });
        expect(notices()).toHaveLength(1);
        expect(notices()[0].data).toEqual({ sessionId: "cs_test_current" });
        // What every pay, switch and cancel button asks first. No Stripe call is made.
        expect(await closeOpenSession(order() as Parameters<typeof closeOpenSession>[0])).toBe(
          "proceed",
        );
      },
    );

    it("changes nothing when the same event arrives again", async () => {
      await fail("evt_failed");
      // The customer has opened a new payment page since.
      order().stripe_session_id = "cs_test_next";
      const again = await fail("evt_failed");
      expect(again.body).toMatchObject({ reason: "duplicate-event" });
      expect(order().stripe_session_id).toBe("cs_test_next");
      expect(notices()).toHaveLength(1);
      expect(afterTasks).toHaveLength(1);
    });

    it("says and sends nothing for an old page, and never clears a newer one", async () => {
      order().stripe_session_id = "cs_test_next";
      const { body } = await fail();
      expect(body).toMatchObject({ handled: false, reason: "not-current" });
      expect(order().stripe_session_id).toBe("cs_test_next");
      expect(notices()).toHaveLength(0);
      expect(afterTasks).toHaveLength(0);
      expect(emailCustomer).not.toHaveBeenCalled();
    });

    it("writes one notice and sends one email for a failure reported twice", async () => {
      await fail("evt_one");
      const again = await fail("evt_two");
      expect(again.body).toMatchObject({ reason: "already-noted" });
      expect(notices()).toHaveLength(1);
      expect(afterTasks).toHaveLength(1);
    });

    const succeed = () => deliver("checkout.session.async_payment_succeeded", session());

    it("still records a success that follows, once", async () => {
      await fail();
      await succeed();
      await succeed();
      expect(order().payment_status).toBe("paid");
      expect(db.order_events.filter((e) => e.kind === "paid")).toHaveLength(1);
      expect(order().duplicate_payment_intent_id).toBeNull();
    });

    it("flags a success on a canceled order as a duplicate and tells the admin", async () => {
      await fail();
      order().payment_status = "cancelled";
      rpcResult = false;
      afterTasks.length = 0;
      const { body } = await succeed();
      expect(body).toMatchObject({ reason: "duplicate-payment" });
      expect(order().duplicate_payment_intent_id).toBe("pi_first");
      for (const task of afterTasks) await task();
      expect(notify.duplicate).toHaveBeenCalledTimes(1);
    });

    it("writes no progress on a paid order when the completed event is late", async () => {
      await succeed();
      const { body } = await deliver("checkout.session.completed", failed());
      expect(body).toMatchObject({ reason: "not-current" });
      expect(db.order_events.filter((e) => e.kind === "payment_pending")).toHaveLength(0);
    });

    it("still tells the customer when the first delivery died after clearing", async () => {
      order().stripe_session_id = null;
      const { body } = await fail();
      expect(body).toMatchObject({ reason: "async-failed" });
      expect(notices()).toHaveLength(1);
      for (const task of afterTasks) await task();
      expect(emailCustomer).toHaveBeenCalledTimes(1);
    });

    it("asks Stripe to retry when the session cannot be cleared", async () => {
      failNextWrite = true;
      expect((await fail("evt_retry")).status).toBe(500);
      expect(notices()).toHaveLength(0);
      expect(afterTasks).toHaveLength(0);
      expect((await fail("evt_retry")).status).toBe(200);
      expect(order().stripe_session_id).toBeNull();
      expect(notices()).toHaveLength(1);
    });

    it("leaves a paid order alone", async () => {
      order().payment_status = "paid";
      const { body } = await fail();
      expect(body).toMatchObject({ reason: "not-unpaid" });
      expect(order().stripe_session_id).toBe("cs_test_current");
      expect(notices()).toHaveLength(0);
    });

    it("says nothing is in progress when the completed event arrives afterwards", async () => {
      await fail();
      const { body } = await deliver("checkout.session.completed", failed());
      expect(body).toMatchObject({ reason: "not-current" });
      expect(db.order_events.filter((e) => e.kind === "payment_pending")).toHaveLength(0);
    });
  });

  it("marks the current session expired, and no email", async () => {
    const { body } = await deliver("checkout.session.expired", session());
    expect(body).toMatchObject({ reason: "expired" });
    expect(order().payment_status).toBe("expired");
    expect(emailCustomer).not.toHaveBeenCalled();
  });

  it("ignores the expiry of a session that has been replaced", async () => {
    const { body } = await deliver(
      "checkout.session.expired",
      session({ id: "cs_test_old" }),
    );
    expect(body).toMatchObject({ reason: "not-current" });
    expect(order().payment_status).toBe("unpaid");
  });
});

describe("charge.refunded", () => {
  beforeEach(() => {
    Object.assign(order(), {
      payment_status: "paid",
      fulfillment_status: "queued",
      stripe_payment_intent_id: "pi_first",
    });
  });

  const charge = (amount: number) => ({ payment_intent: "pi_first", amount_refunded: amount });

  it("records partial, then full, and a redelivered total writes nothing", async () => {
    await deliver("charge.refunded", charge(500));
    expect(order()).toMatchObject({ refunded_cents: 500, payment_status: "paid" });

    await deliver("charge.refunded", charge(1995));
    expect(order()).toMatchObject({
      refunded_cents: 1995,
      payment_status: "refunded",
      fulfillment_status: "cancelled",
    });

    const count = db.order_events.filter((e) => e.kind === "refunded").length;
    const { body } = await deliver("charge.refunded", charge(1995));
    expect(body).toMatchObject({ reason: "refund-already-recorded" });
    expect(db.order_events.filter((e) => e.kind === "refunded")).toHaveLength(count);
  });

  it("takes a membership back when the first delivery died after the refund write", async () => {
    order().context = { kind: "membership" };
    revoke.mockRejectedValueOnce(new Error("killed"));
    const first = await deliver("charge.refunded", charge(1995), "evt_died");
    expect(first.status).toBe(500);
    expect(order().payment_status).toBe("refunded");

    const again = await deliver("charge.refunded", charge(1995), "evt_died");
    expect(again.body).toMatchObject({ reason: "refund-already-recorded" });
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(revoke).toHaveBeenLastCalledWith(fakeAdmin, ORDER_ID, "refund", expect.any(String));
    expect(db.order_events.filter((e) => e.kind === "refunded")).toHaveLength(1);
  });

  it("emails the customer the delta", async () => {
    await deliver("charge.refunded", charge(500));
    for (const task of afterTasks) await task();
    expect(emailCustomer).toHaveBeenCalledWith(
      fakeAdmin,
      expect.anything(),
      "E8",
      expect.objectContaining({ refundDeltaCents: 500, refundTotalCents: 500 }),
    );
  });

  it("settles only the duplicate when that is what was refunded", async () => {
    order().duplicate_payment_intent_id = "pi_second";
    const { body } = await deliver("charge.refunded", {
      payment_intent: "pi_second",
      amount_refunded: 1995,
    });
    expect(body).toMatchObject({ reason: "duplicate-refunded" });
    expect(order().duplicate_resolved_at).toEqual(expect.any(String));
    expect(order().refunded_cents).toBe(0);
    expect(emailCustomer).not.toHaveBeenCalled();
  });

  it("leaves an unknown payment alone", async () => {
    const { body } = await deliver("charge.refunded", {
      payment_intent: "pi_other",
      amount_refunded: 100,
    });
    expect(body).toMatchObject({ handled: false, reason: "no-order" });
  });
});

describe("chargebacks", () => {
  const dispute = (patch: Row = {}) => ({
    id: "dp_1",
    amount: 1995,
    payment_intent: "pi_first",
    reason: "fraudulent",
    evidence_details: { due_by: 1_800_100_000 },
    ...patch,
  });

  beforeEach(() => {
    Object.assign(order(), {
      payment_status: "paid",
      fulfillment_status: "queued",
      stripe_payment_intent_id: "pi_first",
    });
  });

  it("opens one and tells the admin, leaving fulfillment alone", async () => {
    await deliver("charge.dispute.created", dispute());
    expect(order()).toMatchObject({
      dispute_id: "dp_1",
      dispute_status: "open",
      fulfillment_status: "queued",
    });
    for (const task of afterTasks) await task();
    expect(notify.opened).toHaveBeenCalledTimes(1);
    expect(emailCustomer).not.toHaveBeenCalled();
  });

  it("writes only an event when funds move", async () => {
    await deliver("charge.dispute.funds_withdrawn", dispute());
    await deliver("charge.dispute.funds_reinstated", dispute());
    expect(order().dispute_status).toBeUndefined();
    expect(db.order_events.filter((e) => e.kind === "dispute_updated")).toHaveLength(2);
  });

  it("records a lost one as money gone, and tells the admin", async () => {
    await deliver("charge.dispute.closed", dispute({ status: "lost" }));
    expect(order()).toMatchObject({
      dispute_status: "lost",
      refunded_cents: 1995,
      refund_note: "Chargeback lost",
      payment_status: "refunded",
    });
    for (const task of afterTasks) await task();
    expect(notify.closed).toHaveBeenCalledTimes(1);
    expect(emailCustomer).not.toHaveBeenCalled();
  });

  it("keeps a closed one closed when the created event arrives late", async () => {
    await deliver("charge.dispute.closed", dispute({ status: "lost" }));
    afterTasks.length = 0;
    await deliver("charge.dispute.created", dispute());
    expect(order()).toMatchObject({ dispute_id: "dp_1", dispute_status: "lost" });
    expect(afterTasks).toHaveLength(0);
  });

  it("leaves money alone on a win", async () => {
    await deliver("charge.dispute.closed", dispute({ status: "won" }));
    expect(order()).toMatchObject({ dispute_status: "won", refunded_cents: 0 });
  });

  it("stamps the duplicate when the dispute is on it", async () => {
    order().duplicate_payment_intent_id = "pi_second";
    await deliver("charge.dispute.created", dispute({ payment_intent: "pi_second" }));
    expect(order().duplicate_resolved_at).toEqual(expect.any(String));
    expect(order().dispute_status).toBeUndefined();
  });

  it("writes nothing for an unknown payment", async () => {
    const { body } = await deliver("charge.dispute.created", dispute({ payment_intent: "pi_x" }));
    expect(body).toMatchObject({ handled: false, reason: "no-order" });
    expect(db.order_events).toHaveLength(0);
  });
});

describe("a refund or dispute on a donation", () => {
  const donation = () => db.donation_receipts[0];
  const disputed = (patch: Row = {}) => ({
    id: "dp_2",
    amount: 500,
    payment_intent: "pi_gift",
    status: "needs_response",
    evidence_details: { due_by: 1_800_100_000 },
    ...patch,
  });
  /** A live-mode delivery: only those email the owner. */
  const live = (type: string, object: Row, id?: string) => deliver(type, object, id, true);
  const tagged = { metadata: { product: "ffbeacon_donation" } };
  const addRow = () =>
    db.donation_receipts.push({
      id: "don_1",
      stripe_session_id: "cs_test_gift",
      stripe_payment_intent_id: "pi_gift",
      refunded_cents: 0,
      dispute_id: null,
      dispute_closed_at: null,
    });

  beforeEach(() => {
    addRow();
  });

  it("stamps a refund and never lowers it for a late event", async () => {
    const { body } = await live("charge.refunded", {
      payment_intent: "pi_gift",
      amount_refunded: 500,
    });
    expect(body).toMatchObject({ handled: true, reason: "donation-refunded" });
    await live("charge.refunded", { payment_intent: "pi_gift", amount_refunded: 200 });
    expect(donation().refunded_cents).toBe(500);
    expect(donation().refunded_at).toEqual(expect.any(String));
  });

  it("retries a tagged refund with no row, and stamps it once the row exists", async () => {
    db.donation_receipts.length = 0;
    const charge = { payment_intent: "pi_gift", amount_refunded: 500, ...tagged };
    expect((await live("charge.refunded", charge, "evt_early")).status).toBe(500);
    addRow();
    expect((await live("charge.refunded", charge, "evt_early")).status).toBe(200);
    expect(donation().refunded_cents).toBe(500);
  });

  it("emails once about a tagged dispute with no row", async () => {
    db.donation_receipts.length = 0;
    intent.mockResolvedValue({ ok: true, data: tagged });
    const first = await live("charge.dispute.created", disputed(), "evt_norow");
    expect(first.body).toMatchObject({ handled: true, reason: "donation-dispute-no-row" });
    await live("charge.dispute.created", disputed(), "evt_norow");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].text).toContain("pi_gift");
  });

  it("leaves an untagged dispute alone, and retries when Stripe cannot be read", async () => {
    db.donation_receipts.length = 0;
    const { body } = await live("charge.dispute.created", disputed());
    expect(body).toMatchObject({ handled: false, reason: "no-order" });
    intent.mockResolvedValue({ ok: false, reason: "error", detail: "stripe 500" });
    expect((await live("charge.dispute.created", disputed())).status).toBe(500);
    expect(send).not.toHaveBeenCalled();
  });

  it("stamps a new dispute and emails the owner the deadline", async () => {
    const { body } = await live("charge.dispute.created", disputed(), "evt_gift");
    expect(body).toMatchObject({ handled: true, reason: "donation-dispute" });
    expect(donation()).toMatchObject({ dispute_id: "dp_2", dispute_status: "needs_response" });
    expect(donation().disputed_at).toEqual(expect.any(String));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].to).toBe("owner@example.com");
    expect(send.mock.calls[0][0].text).toContain("Answer by:");
    await live("charge.dispute.created", disputed(), "evt_gift");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("answers 500 when the alert fails, and sends it on the retry", async () => {
    send.mockResolvedValueOnce({ ok: false, skipped: false, error: "down" });
    expect((await live("charge.dispute.created", disputed(), "evt_fail")).status).toBe(500);
    expect((await live("charge.dispute.created", disputed(), "evt_fail")).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("answers 200 and says so in the log with no email key", async () => {
    send.mockResolvedValue({ ok: false, skipped: true });
    expect((await live("charge.dispute.created", disputed())).status).toBe(200);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("no alert could be sent"),
      "cs_test_gift",
    );
  });

  it("records a test-mode dispute without emailing", async () => {
    await deliver("charge.dispute.created", disputed());
    expect(donation().dispute_id).toBe("dp_2");
    expect(send).not.toHaveBeenCalled();
  });

  it("updates the status and sends nothing when funds move", async () => {
    await live("charge.dispute.funds_withdrawn", disputed({ status: "under_review" }));
    expect(donation()).toMatchObject({ dispute_id: "dp_2", dispute_status: "under_review" });
    expect(send).not.toHaveBeenCalled();
  });

  it("sends nothing for a created event that arrives after the close", async () => {
    await live("charge.dispute.closed", disputed({ status: "lost" }));
    await live("charge.dispute.created", disputed());
    expect(donation().dispute_status).toBe("lost");
    expect(donation().dispute_closed_at).toEqual(expect.any(String));
    expect(donation().disputed_at).toEqual(expect.any(String));
    expect(send).not.toHaveBeenCalled();
  });

  it("records a second dispute after the first closed", async () => {
    await live("charge.dispute.created", disputed());
    await live("charge.dispute.closed", disputed({ status: "won" }));
    await live("charge.dispute.created", disputed({ id: "dp_3" }));
    expect(donation()).toMatchObject({
      dispute_id: "dp_3",
      dispute_status: "needs_response",
      dispute_closed_at: null,
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("stays open when the first closes while the second is open", async () => {
    await live("charge.dispute.created", disputed());
    await live("charge.dispute.created", disputed({ id: "dp_3" }));
    const { body } = await live("charge.dispute.closed", disputed({ status: "lost" }));
    expect(body).toMatchObject({ reason: "donation-dispute-not-current" });
    expect(donation()).toMatchObject({ dispute_id: "dp_3", dispute_closed_at: null });
  });

  it("answers 500 when the donation lookup fails", async () => {
    failing.table = "donation_receipts";
    const { status } = await live("charge.refunded", {
      payment_intent: "pi_gift",
      amount_refunded: 500,
    });
    expect(status).toBe(500);
  });
});
