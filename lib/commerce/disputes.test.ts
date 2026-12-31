import { describe, expect, it, vi } from "vitest";
import { applyDisputeEvent, closedStatus, disputeOutcome } from "./disputes";
import { DEFAULT_COMMERCE_SETTINGS } from "./default-settings";
import type { Order } from "./types";

vi.mock("./notify", () => ({
  notifyDisputeOpened: vi.fn(async () => {}),
  notifyDisputeClosed: vi.fn(async () => {}),
  notifyOrderPaid: vi.fn(async () => {}),
}));

const NOW = "2026-11-01T12:00:00.000Z";
const DISPUTE = {
  id: "dp_1",
  amount: 1995,
  payment_intent: "pi_1",
  reason: "fraudulent",
  evidence_details: { due_by: 1_800_000_000 },
};

const ORDER = {
  id: "o1",
  amount_cents: 1995,
  refunded_cents: 0,
  payment_status: "paid",
  fulfillment_status: "queued",
  refund_note: null,
  stripe_payment_intent_id: "pi_1",
  livemode: true,
} as unknown as Order;

const OPENABLE = { dispute_id: null, dispute_status: null };

function fakeAdmin({ statusMoved = false } = {}) {
  const updates: Array<Record<string, unknown>> = [];
  const events: Array<Record<string, unknown>> = [];
  const admin = {
    from: (table: string) =>
      table === "order_events"
        ? {
            select: () => {
              const read = {
                eq: () => read,
                in: () => read,
                order: () => read,
                limit: async () => ({ data: [], error: null }),
              };
              return read;
            },
            insert: async (row: Record<string, unknown>) => {
              events.push(row);
              return { error: null };
            },
          }
        : {
            update: (row: Record<string, unknown>) => {
              updates.push(row);
              const chain = {
                eq: () => chain,
                is: () => chain,
                select: () => ({
                  maybeSingle: async () => ({ data: statusMoved ? null : { id: "o1" }, error: null }),
                }),
              };
              return chain;
            },
          },
  };
  return { admin: admin as never, updates, events };
}

describe("disputeOutcome", () => {
  it("opens with the columns, an event and a notice", () => {
    const outcome = disputeOutcome("charge.dispute.created", DISPUTE, "primary", NOW, OPENABLE);
    expect(outcome.columns).toEqual({
      dispute_id: "dp_1",
      dispute_status: "open",
      disputed_at: NOW,
    });
    expect(outcome.event.kind).toBe("dispute_opened");
    expect(outcome.notify).toBe("opened");
    expect(outcome.refundCents).toBe(0);
  });

  it("writes only an event for funds moving", () => {
    for (const type of [
      "charge.dispute.funds_withdrawn",
      "charge.dispute.funds_reinstated",
    ] as const) {
      const outcome = disputeOutcome(type, DISPUTE, "primary", NOW, OPENABLE);
      expect(outcome.columns).toEqual({});
      expect(outcome.notify).toBeNull();
      expect(outcome.event.kind).toBe("dispute_updated");
    }
  });

  it("leaves money alone when won or closed as a warning", () => {
    for (const status of ["won", "warning_closed"]) {
      const outcome = disputeOutcome(
        "charge.dispute.closed",
        { ...DISPUTE, status },
        "primary",
        NOW,
        OPENABLE,
      );
      expect(outcome.refundCents).toBe(0);
      expect(outcome.columns).toEqual({ dispute_id: "dp_1", dispute_status: status });
      expect(outcome.notify).toBe("closed");
    }
  });

  it("records a lost one as money gone", () => {
    const outcome = disputeOutcome(
      "charge.dispute.closed",
      { ...DISPUTE, status: "lost" },
      "primary",
      NOW,
      OPENABLE,
    );
    expect(outcome.refundCents).toBe(1995);
    expect(outcome.event.title).toBe("Chargeback closed: lost");
  });

  it("never reopens a closed one when the created event comes late", () => {
    for (const dispute_id of ["dp_1", null]) {
      const outcome = disputeOutcome("charge.dispute.created", DISPUTE, "primary", NOW, {
        dispute_id,
        dispute_status: "lost",
      });
      expect(outcome.columns).toEqual({ disputed_at: NOW });
      expect(outcome.notify).toBeNull();
    }
  });

  it("opens a second, different dispute after the first closed", () => {
    const outcome = disputeOutcome("charge.dispute.created", DISPUTE, "primary", NOW, {
      dispute_id: "dp_0",
      dispute_status: "won",
    });
    expect(outcome.columns).toMatchObject({ dispute_id: "dp_1", dispute_status: "open" });
    expect(outcome.notify).toBe("opened");
  });

  it("a late notice of an earlier one that has closed only adds its row", () => {
    const order = { dispute_id: "dp_2", dispute_status: "won" as const, disputed_at: NOW };
    const created = (closed: string[]) =>
      disputeOutcome("charge.dispute.created", DISPUTE, "primary", "2026-10-20T12:00:00.000Z", order, {
        opened: [{ id: "dp_2", at: NOW }],
        closed: new Set(closed),
        lost: new Set(),
      });
    expect(created(["dp_1", "dp_2"])).toMatchObject({ columns: {}, notify: null });
    // Still open at the bank, however old, so it is opened here as well.
    expect(created(["dp_2"]).columns).toMatchObject({ dispute_id: "dp_1", dispute_status: "open" });
  });

  it("goes back to an earlier one still open when the newer closes without a loss", () => {
    const at = "2026-10-20T12:00:00.000Z";
    const order = { dispute_id: "dp_1", dispute_status: "open" as const, disputed_at: NOW };
    const closed = (status: string) =>
      disputeOutcome("charge.dispute.closed", { ...DISPUTE, status }, "primary", NOW, order, {
        opened: [{ id: "dp_0", at }, { id: "dp_1", at: NOW }],
        closed: new Set(),
        lost: new Set(),
      }).columns;
    expect(closed("won")).toEqual({ dispute_id: "dp_0", dispute_status: "open", disputed_at: at });
    expect(closed("lost")).toEqual({ dispute_id: "dp_1", dispute_status: "lost" });
  });

  it("tells the admin of one on the duplicate payment and settles nothing", () => {
    const on = (type: Parameters<typeof disputeOutcome>[0], status?: string) =>
      disputeOutcome(type, { ...DISPUTE, status }, "duplicate", NOW, OPENABLE);
    expect(on("charge.dispute.created").notify).toBe("opened");
    expect(on("charge.dispute.closed", "lost").notify).toBe("closed");
    expect(on("charge.dispute.funds_withdrawn").notify).toBeNull();
    for (const outcome of [on("charge.dispute.created"), on("charge.dispute.closed", "lost")]) {
      expect(outcome).toMatchObject({ columns: {}, refundCents: 0, event: { kind: "note" } });
    }
  });
});

describe("closedStatus", () => {
  it("defaults an unknown word to the quiet one", () => {
    expect(closedStatus("needs_response")).toBe("warning_closed");
    expect(closedStatus(null)).toBe("warning_closed");
  });
});

describe("applyDisputeEvent", () => {
  it("writes the event internal and never visible", async () => {
    const fake = fakeAdmin();
    await applyDisputeEvent(
      fake.admin,
      ORDER,
      "charge.dispute.created",
      DISPUTE,
      "primary",
      NOW,
      DEFAULT_COMMERCE_SETTINGS,
    );
    expect(fake.updates[0]).toMatchObject({ dispute_status: "open" });
    expect(fake.events[0]).toMatchObject({ visible_to_customer: false, kind: "dispute_opened" });
  });

  it("throws when the status moved since the order was read, so Stripe retries", async () => {
    const fake = fakeAdmin({ statusMoved: true });
    await expect(
      applyDisputeEvent(
        fake.admin,
        ORDER,
        "charge.dispute.created",
        DISPUTE,
        "primary",
        NOW,
        DEFAULT_COMMERCE_SETTINGS,
      ),
    ).rejects.toThrow("status changed");
    expect(fake.events).toHaveLength(0);
  });

  it("records a lost chargeback through recordRefund, keeping it internal", async () => {
    const fake = fakeAdmin();
    await applyDisputeEvent(
      fake.admin,
      ORDER,
      "charge.dispute.closed",
      { ...DISPUTE, status: "lost" },
      "primary",
      NOW,
      DEFAULT_COMMERCE_SETTINGS,
    );
    const refund = fake.updates.find((u) => "refunded_cents" in u);
    expect(refund).toMatchObject({
      refunded_cents: 1995,
      refund_note: "Chargeback lost",
      payment_status: "refunded",
      fulfillment_status: "cancelled",
    });
    const refundEvent = fake.events.find((e) => e.kind === "refunded");
    expect(refundEvent).toMatchObject({ visible_to_customer: false });
  });

  it("does not touch money on a win", async () => {
    const fake = fakeAdmin();
    await applyDisputeEvent(
      fake.admin,
      ORDER,
      "charge.dispute.closed",
      { ...DISPUTE, status: "won" },
      "primary",
      NOW,
      DEFAULT_COMMERCE_SETTINGS,
    );
    expect(fake.updates.some((u) => "refunded_cents" in u)).toBe(false);
  });
});
