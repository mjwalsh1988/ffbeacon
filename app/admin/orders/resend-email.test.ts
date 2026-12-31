/** A failed email is resent only while it is still true, and only once. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const emailCustomer = vi.hoisted(() => vi.fn());
const readOrder = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => ({
  event: null as unknown,
  events: [] as Array<{ id: string; data: Record<string, unknown> }>,
  writes: [] as Array<{ table: string; row: Record<string, unknown>; id: unknown }>,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/commerce/orders", () => ({ emailCustomer, readOrder, sendReceipt: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let written: Record<string, unknown> | null = null;
      const chain: Record<string, unknown> = {};
      for (const name of ["select", "neq", "order", "limit"]) chain[name] = () => chain;
      chain.eq = (column: string, value: unknown) => {
        if (written && column === "id") db.writes.push({ table, row: written, id: value });
        return chain;
      };
      chain.update = (row: Record<string, unknown>) => {
        written = row;
        return chain;
      };
      chain.maybeSingle = async () => ({
        data: table === "order_messages" ? { id: "m1" } : db.event,
        error: null,
      });
      chain.then = (done: (value: unknown) => unknown) =>
        done({ data: written ? null : db.events, error: null });
      return chain;
    },
  }),
}));

const { resendEventEmailAction } = await import("./actions");
const { sendReceipt } = await import("@/lib/commerce/orders");

const ID = "11111111-1111-1111-1111-111111111111";
function stored(template: string, extra: Record<string, string> = {}, more = {}) {
  const data = { template, extra, status: "failed", ...more };
  db.event = { order_id: "o1", kind: "email_sent", data };
  db.events = [{ id: "e1", data }];
}

beforeEach(() => {
  db.writes = [];
  emailCustomer.mockReset().mockResolvedValue({ status: "sent" });
  readOrder.mockReset();
});

describe("resending a failed email", () => {
  it.each([
    ["E2", {}, { payment_status: "paid" }],
    ["E6", {}, { payment_status: "paid" }],
    ["E6", {}, { payment_status: "awaiting_confirmation", customer_reported_paid_at: "t" }],
    ["E7", { failure: "not-found" }, { payment_status: "paid" }],
    ["E7", { failure: "card" }, { payment_status: "paid" }],
    ["E9", {}, { payment_status: "paid" }],
    ["E10", {}, { payment_status: "paid" }],
    ["E5", {}, { fulfillment_status: "in_progress" }],
  ])("refuses %s %o once it is no longer true", async (template, extra, order) => {
    stored(template, extra as Record<string, string>);
    readOrder.mockResolvedValue({ id: "o1", ...order });
    expect(await resendEventEmailAction(ID)).toMatchObject({ ok: false });
    expect(emailCustomer).not.toHaveBeenCalled();
  });

  it.each([
    ["E2", {}, { payment_status: "awaiting_confirmation" }],
    ["E5", {}, { fulfillment_status: "delivered" }],
    ["E6", {}, { payment_status: "awaiting_confirmation" }],
    ["E7", { failure: "not-found" }, { payment_status: "awaiting_confirmation" }],
    ["E9", {}, { payment_status: "cancelled" }],
    ["E10", {}, { payment_status: "expired" }],
  ])("sends %s %o while it is still true", async (template, extra, order) => {
    stored(template, extra as Record<string, string>);
    readOrder.mockResolvedValue({ id: "o1", ...order });
    expect(await resendEventEmailAction(ID)).toMatchObject({ ok: true });
    expect(emailCustomer).toHaveBeenCalledTimes(1);
  });

  const marked = () => db.writes.filter((w) => w.table === "order_events").map((w) => w.id);
  const failedEvent = (id: string, template: string, extra: Record<string, string>) => ({
    id,
    data: { template, extra, status: "failed" },
  });

  it("leaves a failed email with a different extra unmarked", async () => {
    stored("E7", { failure: "card" });
    db.events.push(failedEvent("e2", "E7", { failure: "not-found" }));
    readOrder.mockResolvedValue({ id: "o1", payment_status: "unpaid" });
    await resendEventEmailAction(ID);
    expect(marked()).toEqual(["e1"]);
  });

  it("marks every failed receipt once one is sent again", async () => {
    stored("E1", { note: "a" });
    db.events.push(failedEvent("e2", "E1", { note: "b" }));
    readOrder.mockResolvedValue({ id: "o1", payment_status: "paid" });
    vi.mocked(sendReceipt).mockResolvedValue("sent");
    expect(await resendEventEmailAction(ID)).toMatchObject({ ok: true });
    expect(marked()).toEqual(["e1", "e2"]);
  });

  it("sends a card failure notice while the order is unpaid", async () => {
    stored("E7", { failure: "card" });
    readOrder.mockResolvedValue({ id: "o1", payment_status: "unpaid" });
    expect(await resendEventEmailAction(ID)).toMatchObject({ ok: true });
    expect(db.writes).toEqual([
      { table: "order_events", id: "e1", row: { data: expect.objectContaining({ status: "failed", resentAt: expect.any(String) }) } },
    ]);
  });

  it("marks a typed message sent once its resend works", async () => {
    stored("E11", { subject: "Hello", body: "There" });
    readOrder.mockResolvedValue({ id: "o1", payment_status: "paid" });
    await resendEventEmailAction(ID);
    expect(db.writes).toContainEqual({ table: "order_messages", id: "m1", row: { status: "sent", error: null } });
  });

  it("marks nothing when the resend fails, and refuses one already resent", async () => {
    stored("E11", { subject: "Hello", body: "There" });
    readOrder.mockResolvedValue({ id: "o1", payment_status: "paid" });
    emailCustomer.mockResolvedValue({ status: "failed" });
    expect(await resendEventEmailAction(ID)).toMatchObject({ ok: false });
    expect(db.writes).toEqual([]);

    emailCustomer.mockClear();
    stored("E11", { subject: "Hello", body: "There" }, { resentAt: "t" });
    expect(await resendEventEmailAction(ID)).toMatchObject({ ok: false });
    expect(emailCustomer).not.toHaveBeenCalled();
  });
});
