import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COMMERCE_SETTINGS } from "./default-settings";

const emailCustomer = vi.hoisted(() => vi.fn(async () => ({ status: "sent" })));
const sendReceipt = vi.hoisted(() => vi.fn(async () => "sent"));
const insertEvent = vi.hoisted(() => vi.fn(async (_admin: unknown, _event: unknown) => true));
const notifyOrderDue = vi.hoisted(() => vi.fn(async () => {}));
const clearAbandonedUploads = vi.hoisted(() => vi.fn(async () => 0));

const paidFollowUp = vi.hoisted(() => vi.fn(async () => {}));
const markPaidIfWon = vi.hoisted(() => vi.fn());
const recordMismatch = vi.hoisted(() => vi.fn(async () => {}));
const retrieveCheckoutSession = vi.hoisted(() => vi.fn());
const stored = vi.hoisted(() => ({ orders: [] as Array<Record<string, unknown>> }));

vi.mock("./orders", () => ({
  emailCustomer,
  sendReceipt,
  insertEvent,
  markPaidIfWon,
  readOrderStrict: async (_admin: unknown, id: string) =>
    stored.orders.find((row) => row.id === id) ?? null,
}));
vi.mock("@/lib/stripe/client", () => ({ retrieveCheckoutSession }));
vi.mock("./notify", () => ({ notifyOrderDue }));
vi.mock("./deliverables", () => ({ clearAbandonedUploads }));
vi.mock("./reconcile", () => ({
  expireStripeOrder: async () => true,
  recordMismatch,
  amountMatches: (order: { amount_cents: number }, session: { amount_total: number }) =>
    order.amount_cents === session.amount_total,
  paymentIntentIdOf: (value: unknown) => value,
}));

import { runOrderMaintenance } from "./maintenance";

type Row = Record<string, unknown>;
const NOW = new Date("2026-11-10T12:00:00Z");

/** Enough of PostgREST to evaluate the filters this module uses. */
function fakeAdmin(orders: Row[], ledger: Row[] = [], events: Row[] = []) {
  const limits: number[] = [];
  const orderings: string[] = [];
  const admin = {
    from(table: string) {
      const rows = table === "orders" ? orders : table === "order_events" ? events : ledger;
      const filters: Array<(r: Row) => boolean> = [];
      let patch: Row | null = null;
      let remove = false;
      const run = () => {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (patch) hit.forEach((r) => Object.assign(r, patch));
        if (remove) hit.forEach((r) => rows.splice(rows.indexOf(r), 1));
        return hit;
      };
      const builder = {
        select: () => builder,
        update: (p: Row) => {
          patch = p;
          return builder;
        },
        delete: () => {
          remove = true;
          return builder;
        },
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), builder),
        is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), builder),
        in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), builder),
        lt: (c: string, v: string | number) =>
          (filters.push((r) => r[c] != null && (r[c] as string) < v), builder),
        order: (c: string) => (orderings.push(c), builder),
        limit: (n: number) => (limits.push(n), builder),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (v: { data: Row[]; count: number; error: null }) => void) => {
          const hit = run();
          resolve({ data: hit, count: hit.length, error: null });
        },
      };
      return builder;
    },
  };
  return { admin: admin as never, limits, orderings };
}

const manual = (patch: Row = {}): Row => ({
  id: "o1",
  payment_status: "awaiting_confirmation",
  payment_method: "venmo",
  customer_reported_paid_at: null,
  reminder_sent_at: null,
  created_at: "2026-11-05T12:00:00Z",
  expires_at: "2026-11-12T12:00:00Z",
  ...patch,
});

const run = (admin: never) => runOrderMaintenance(admin, DEFAULT_COMMERCE_SETTINGS, NOW);

beforeEach(() => {
  emailCustomer.mockClear();
  sendReceipt.mockClear();
  insertEvent.mockReset().mockResolvedValue(true);
  notifyOrderDue.mockClear();
  clearAbandonedUploads.mockClear();
  paidFollowUp.mockClear();
  recordMismatch.mockClear();
  retrieveCheckoutSession.mockReset();
  markPaidIfWon.mockReset();
  markPaidIfWon.mockImplementation(async (_admin: unknown, order: { id: string }) => {
    const row = stored.orders.find((r) => r.id === order.id);
    if (row?.payment_status !== "unpaid") return { won: false, error: null };
    row.payment_status = "paid";
    return { won: true, followUp: paidFollowUp };
  });
});

describe("runOrderMaintenance", () => {
  it("sends the reminder once", async () => {
    const orders = [manual()];
    const { admin } = fakeAdmin(orders);
    expect((await run(admin)).reminders).toBe(1);
    expect(emailCustomer).toHaveBeenCalledWith(admin, expect.anything(), "E6");
    expect((await run(admin)).reminders).toBe(0);
    expect(emailCustomer).toHaveBeenCalledTimes(1);
  });

  it("does not remind before the day", async () => {
    // Placed yesterday: the window closes in six days, the reminder is on day three.
    const { admin } = fakeAdmin([
      manual({ created_at: "2026-11-09T12:00:00Z", expires_at: "2026-11-16T12:00:00Z" }),
    ]);
    expect((await run(admin)).reminders).toBe(0);
  });

  it("keys the reminder on the payment window, not on when the order was placed", async () => {
    // Placed two weeks ago, but Not received restarted the window yesterday, so
    // the reminder waits for day three of the new window.
    const restarted = manual({ created_at: "2026-10-27T12:00:00Z", expires_at: "2026-11-16T12:00:00Z" });
    expect((await run(fakeAdmin([restarted]).admin)).reminders).toBe(0);
  });

  it("stops between rows once the deadline has passed and says so", async () => {
    const orders = [manual({ id: "o1" }), manual({ id: "o2" })];
    const { admin } = fakeAdmin(orders);
    const result = await runOrderMaintenance(admin, DEFAULT_COMMERCE_SETTINGS, NOW, Date.now() - 1);
    expect(result.reminders).toBe(0);
    expect(result.partial).toBe(true);
    expect(emailCustomer).not.toHaveBeenCalled();
  });

  it("writes the visible reminder note only when the email went out", async () => {
    emailCustomer.mockResolvedValueOnce({ status: "failed" } as never);
    const { admin } = fakeAdmin([manual()]);
    expect((await run(admin)).reminders).toBe(1);
    expect(insertEvent).not.toHaveBeenCalledWith(admin, expect.objectContaining({ title: "Reminder email sent" }));
  });

  it("expires an unreported manual order and emails E10", async () => {
    const orders = [manual({ expires_at: "2026-11-09T00:00:00Z", reminder_sent_at: "x" })];
    const { admin } = fakeAdmin(orders);
    expect((await run(admin)).expiredManual).toBe(1);
    expect(orders[0]).toMatchObject({ payment_status: "expired", fulfillment_status: "cancelled" });
    expect(emailCustomer).toHaveBeenCalledWith(admin, expect.anything(), "E10");
  });

  it("never expires a reported order", async () => {
    const orders = [
      manual({ expires_at: "2026-11-09T00:00:00Z", customer_reported_paid_at: "2026-11-06T00:00:00Z" }),
    ];
    const { admin } = fakeAdmin(orders);
    expect((await run(admin)).expiredManual).toBe(0);
    expect(orders[0].payment_status).toBe("awaiting_confirmation");
  });

  it("expires a card order past its time", async () => {
    const { admin } = fakeAdmin([
      { id: "o2", payment_method: "stripe", payment_status: "unpaid", expires_at: "2026-11-09T00:00:00Z" },
    ]);
    expect((await run(admin)).expiredStripe).toBe(1);
  });

  describe("a card order past its time whose session finished", () => {
    const cardOrder = (patch: Row = {}): Row => ({
      id: "o3",
      payment_method: "stripe",
      payment_status: "unpaid",
      amount_cents: 1995,
      mismatch_amount_cents: null,
      stripe_session_id: "cs_test_missed",
      expires_at: "2026-11-09T00:00:00Z",
      ...patch,
    });
    const answers = (patch: Row = {}) =>
      retrieveCheckoutSession.mockResolvedValue({
        ok: true,
        data: {
          id: "cs_test_missed",
          status: "complete",
          payment_status: "paid",
          amount_total: 1995,
          currency: "usd",
          payment_intent: "pi_missed",
          livemode: false,
          ...patch,
        },
      });

    it("records the payment once, with one receipt", async () => {
      stored.orders = [cardOrder()];
      answers();
      const { admin, orderings } = fakeAdmin(stored.orders);
      expect(await run(admin)).toMatchObject({ paymentsRecovered: 1, expiredStripe: 0 });
      expect(stored.orders[0].payment_status).toBe("paid");
      expect(markPaidIfWon).toHaveBeenCalledWith(
        admin,
        expect.objectContaining({ id: "o3" }),
        DEFAULT_COMMERCE_SETTINGS,
        expect.objectContaining({ paidVia: "stripe-reconcile", paymentIntentId: "pi_missed" }),
      );
      expect(orderings).toEqual(["expires_at", "id", "due_at", "id"]);
      expect(await run(admin)).toMatchObject({ paymentsRecovered: 0 });
      expect(paidFollowUp).toHaveBeenCalledTimes(1);
    });

    it("leaves a complete but unpaid one open", async () => {
      stored.orders = [cardOrder()];
      answers({ payment_status: "unpaid" });
      const result = await run(fakeAdmin(stored.orders).admin);
      expect(result).toMatchObject({ paymentsRecovered: 0, expiredStripe: 0 });
      expect(stored.orders[0].payment_status).toBe("unpaid");
      expect(markPaidIfWon).not.toHaveBeenCalled();
    });

    it("leaves the order open when Stripe cannot be read", async () => {
      stored.orders = [cardOrder()];
      retrieveCheckoutSession.mockResolvedValue({ ok: false, reason: "error" });
      const result = await run(fakeAdmin(stored.orders).admin);
      expect(result).toMatchObject({ paymentsRecovered: 0, expiredStripe: 0 });
    });

    it("reports a different amount once and never marks it paid", async () => {
      stored.orders = [cardOrder()];
      answers({ amount_total: 100 });
      const { admin } = fakeAdmin(stored.orders);
      await run(admin);
      expect(recordMismatch).toHaveBeenCalledTimes(1);
      stored.orders[0].mismatch_amount_cents = 100;
      await run(admin);
      expect(recordMismatch).toHaveBeenCalledTimes(1);
      expect(markPaidIfWon).not.toHaveBeenCalled();
    });

    it("reports a failed paid write instead of hiding it", async () => {
      stored.orders = [cardOrder()];
      answers();
      markPaidIfWon.mockResolvedValue({ won: false, error: "timeout" });
      await expect(run(fakeAdmin(stored.orders).admin)).rejects.toThrow("stripe expiry: timeout");
    });
  });

  it("retries a receipt inside the cap and after the delay, including skipped", async () => {
    const paid = (patch: Row): Row => ({
      id: "r",
      payment_status: "paid",
      receipt_email_status: "failed",
      receipt_email_attempts: 1,
      paid_at: "2026-11-10T11:00:00Z",
      ...patch,
    });
    const { admin } = fakeAdmin([
      paid({ id: "due" }),
      paid({ id: "skipped", receipt_email_status: "skipped" }),
      paid({ id: "too-soon", paid_at: "2026-11-10T11:55:00Z" }),
      paid({ id: "capped", receipt_email_attempts: 3 }),
      paid({ id: "done", receipt_email_status: "sent" }),
    ]);
    expect((await run(admin)).receiptsRetried).toBe(2);
    expect(sendReceipt.mock.calls.map((c) => (c as unknown as string[])[1])).toEqual(["due", "skipped"]);
  });

  describe("work near or past its due date", () => {
    const work = (id: string, due_at: string | null, fulfillment_status = "queued"): Row => ({
      id,
      due_at,
      fulfillment_status,
    });
    /** The real insert writes the row the next run reads. */
    const keep = (events: Row[]) =>
      insertEvent.mockImplementation(async (_admin, event) => {
        const e = event as { orderId: string; kind: string; visible: boolean; title: string };
        events.push({ order_id: e.orderId, kind: e.kind, visible_to_customer: e.visible, title: e.title });
        return true;
      });
    const told = () =>
      notifyOrderDue.mock.calls.map((call) => {
        const [, order, , late] = call as unknown as [unknown, Row, unknown, boolean];
        return [order.id, late];
      });

    it("emails the owner once a day before and once after, never on the customer's timeline", async () => {
      const events: Row[] = [];
      keep(events);
      const orders = [work("o1", "2026-11-11T11:00:00Z", "in_progress")];
      const { admin } = fakeAdmin(orders, [], events);
      const at = (iso: string) => runOrderMaintenance(admin, DEFAULT_COMMERCE_SETTINGS, new Date(iso));
      expect((await at("2026-11-10T10:00:00Z")).dueAlerts).toBe(0);
      expect((await at("2026-11-10T12:00:00Z")).dueAlerts).toBe(1);
      expect((await at("2026-11-10T13:00:00Z")).dueAlerts).toBe(0);
      expect((await at("2026-11-11T12:00:00Z")).dueAlerts).toBe(1);
      expect((await at("2026-11-11T13:00:00Z")).dueAlerts).toBe(0);
      expect(told()).toEqual([["o1", false], ["o1", true]]);
      expect(events.map((e) => e.visible_to_customer)).toEqual([false, false]);
    });

    it("waits until half the time is left on a one day order", async () => {
      const events: Row[] = [];
      keep(events);
      const order = { ...work("o1", "2026-11-11T00:00:00Z"), paid_at: "2026-11-10T00:00:00Z" };
      const { admin } = fakeAdmin([order], [], events);
      const at = (iso: string) => runOrderMaintenance(admin, DEFAULT_COMMERCE_SETTINGS, new Date(iso));
      expect((await at("2026-11-10T00:05:00Z")).dueAlerts).toBe(0);
      expect((await at("2026-11-10T11:00:00Z")).dueAlerts).toBe(0);
      expect((await at("2026-11-10T13:00:00Z")).dueAlerts).toBe(1);
      expect(told()).toEqual([["o1", false]]);
    });

    it("leaves finished work, later work and work with no due date alone", async () => {
      const { admin } = fakeAdmin([
        work("done", "2026-11-01T00:00:00Z", "delivered"),
        work("later", "2026-11-12T00:00:00Z"),
        work("none", null),
      ]);
      expect((await run(admin)).dueAlerts).toBe(0);
    });

    it("sends nothing it could not record, and the later steps still run", async () => {
      insertEvent.mockResolvedValue(false);
      const { admin } = fakeAdmin([work("o1", "2026-11-01T00:00:00Z")]);
      await expect(run(admin)).rejects.toThrow("due date alerts:");
      expect(notifyOrderDue).not.toHaveBeenCalled();
      expect(clearAbandonedUploads).toHaveBeenCalled();
    });
  });

  it("clears uploads and prunes the ledger past 90 days", async () => {
    clearAbandonedUploads.mockResolvedValueOnce(2);
    const ledger = [{ received_at: "2026-01-01T00:00:00Z" }, { received_at: "2026-11-01T00:00:00Z" }];
    const { admin } = fakeAdmin([], ledger);
    const result = await run(admin);
    expect(result.uploadsCleared).toBe(2);
    expect(result.eventsPruned).toBe(1);
    expect(ledger).toHaveLength(1);
  });

  it("holds its limits", async () => {
    const { admin, limits } = fakeAdmin([]);
    await run(admin);
    expect(limits).toEqual([50, 100, 100, 50, 100]);
  });

  it("runs every step and reports a failure at the end", async () => {
    clearAbandonedUploads.mockRejectedValueOnce(new Error("storage down"));
    const ledger = [{ received_at: "2026-01-01T00:00:00Z" }];
    const { admin } = fakeAdmin([], ledger);
    await expect(run(admin)).rejects.toThrow("uploads: storage down");
    expect(ledger).toHaveLength(0);
  });
});
