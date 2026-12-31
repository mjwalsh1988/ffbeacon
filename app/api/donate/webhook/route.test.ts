import { beforeEach, describe, expect, it, vi } from "vitest";
import { signPayloadForTest } from "@/lib/donate/webhook-signature";

const SECRET = "whsec_test_donations";

const upsert = vi.fn(async () => ({ error: null }));
const rpc = vi.fn(async () => ({ data: true, error: null }));
const update = vi.fn(() => ({ eq: async () => ({ error: null }) }));
const send = vi.hoisted(() => vi.fn(async () => ({ ok: true, id: "re_1" })));
const failedNotice = vi.hoisted(() => vi.fn(async () => ({ status: 200, reason: "failure-notice-sent" })));
vi.mock("@/lib/donate/failed-payment", () => ({ notifyFailedDonation: failedNotice }));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({ from: () => ({ upsert, update }), rpc }),
}));
vi.mock("@/lib/email/donation-emails", () => ({ sendDonationReceipt: send }));

import { POST } from "./route";

function deliver(
  metadata: Record<string, string> | null,
  type = "checkout.session.completed",
  paymentStatus = "paid",
) {
  const payload = JSON.stringify({
    id: "evt_1",
    type,
    created: 1_800_000_000,
    livemode: false,
    data: {
      object: {
        id: "cs_test_1",
        payment_status: paymentStatus,
        amount_total: 1995,
        currency: "usd",
        customer_details: { email: "reader@example.com" },
        metadata,
      },
    },
  });
  const header = signPayloadForTest(payload, SECRET, Math.floor(Date.now() / 1000));
  return POST(
    new Request("http://localhost/api/donate/webhook", {
      method: "POST",
      body: payload,
      headers: { "stripe-signature": header },
    }),
  );
}

beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
  upsert.mockClear();
  send.mockClear();
  failedNotice.mockClear();
  update.mockClear();
});

describe("the donation webhook's product guard", () => {
  it("ignores an order's session: no row, nothing sent", async () => {
    const res = await deliver({ product: "ffbeacon_order", order_id: "x" });
    expect(await res.json()).toEqual({
      received: true,
      handled: false,
      reason: "not-a-donation",
    });
    expect(upsert).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("still handles a donation", async () => {
    const res = await deliver({ product: "ffbeacon_donation", origin: "donate_page" });
    expect(await res.json()).toEqual({ received: true, handled: true });
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not treat a session with no tag as a donation, and logs it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await deliver(null);
    expect(await res.json()).toMatchObject({ reason: "not-a-donation" });
    expect(upsert).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("a delayed payment that fails", () => {
  const failed = "checkout.session.async_payment_failed";

  it("tells the donor and sends no receipt", async () => {
    const res = await deliver({ product: "ffbeacon_donation" }, failed, "unpaid");
    expect(res.status).toBe(200);
    expect(failedNotice).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ sessionId: "cs_test_1", email: "reader@example.com", amountCents: 1995 }),
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("is ignored for an order's session", async () => {
    await deliver({ product: "ffbeacon_order" }, failed, "unpaid");
    expect(failedNotice).not.toHaveBeenCalled();
  });
});

describe("marking the receipt sent", () => {
  it("tries the write a second time when the first fails", async () => {
    update.mockImplementationOnce(() => ({ eq: async () => ({ error: { message: "down" } }) }) as never);
    await deliver({ product: "ffbeacon_donation" });
    expect(update).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
