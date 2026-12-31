import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
const stripe = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email/send", () => ({ sendEmail: send }));
vi.mock("@/lib/stripe/client", () => ({ stripeRequest: stripe }));

import { alertStuckReceipts, loadDonationHealth } from "./receipt-alerts";
import { findDonationsWithoutRow } from "./missing-receipts";

type Result = { data?: unknown; error?: { message: string } | null; count?: number | null };

/** A query that records each call and answers with the queued result. */
function fake(results: Result[]) {
  const calls: Array<[string, unknown[]]> = [];
  const from = () => {
    const result = results.shift() ?? { data: [], error: null };
    const builder: Record<string, unknown> = {
      then: (resolve: (v: Result) => void) => resolve({ error: null, ...result }),
    };
    for (const name of ["select", "is", "in", "not", "lt", "order", "limit", "update"]) {
      builder[name] = (...args: unknown[]) => {
        calls.push([name, args]);
        return builder;
      };
    }
    return builder;
  };
  return { admin: { from }, calls };
}

const stuck = {
  id: "don_1",
  stripe_session_id: "cs_test_stuck",
  amount_total_cents: 1000,
  status: "failed",
};

beforeEach(() => {
  send.mockReset().mockResolvedValue({ ok: true, id: "re_1" });
  stripe.mockReset();
});

describe("alertStuckReceipts", () => {
  it("emails once and stamps the rows it listed", async () => {
    const { admin, calls } = fake([{ data: [stuck] }]);
    expect(await alertStuckReceipts(admin, "owner@example.com")).toEqual({ alerted: 1 });
    expect(send.mock.calls[0][0].text).toContain("cs_test_stuck: $10");
    expect(calls).toContainEqual(["is", ["owner_alerted_at", null]]);
    expect(calls).toContainEqual(["in", ["id", ["don_1"]]]);
  });

  it("leaves out test-mode rows and anything under an hour old", async () => {
    const now = new Date("2026-12-25T12:00:00.000Z");
    const { admin, calls } = fake([{ data: [] }]);
    await alertStuckReceipts(admin, "o@example.com", now);
    expect(calls).toContainEqual(["not", ["livemode", "is", false]]);
    expect(calls).toContainEqual(["lt", ["created_at", "2026-12-25T11:00:00.000Z"]]);
  });

  it("sends nothing when no receipt is stuck", async () => {
    expect(await alertStuckReceipts(fake([{ data: [] }]).admin, "o@example.com")).toEqual({
      alerted: 0,
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("stamps nothing when the alert cannot be sent", async () => {
    send.mockResolvedValue({ ok: false, skipped: true });
    const { admin, calls } = fake([{ data: [stuck] }]);
    await expect(alertStuckReceipts(admin, "o@example.com")).rejects.toThrow("was not sent");
    expect(calls.some(([name]) => name === "update")).toBe(false);
  });

  it("throws on a failed read rather than reporting none", async () => {
    const { admin } = fake([{ error: { message: "timeout" } }]);
    await expect(alertStuckReceipts(admin, "o@example.com")).rejects.toThrow("timeout");
  });
});

describe("loadDonationHealth", () => {
  it("gives null for a count that could not be read", async () => {
    const { admin } = fake([{ count: 2 }, { error: { message: "no column" }, count: null }]);
    expect(await loadDonationHealth(admin)).toEqual({ unsentReceipts: 2, openDisputes: null });
  });

  it("leaves test-mode rows out of both counts", async () => {
    const { admin, calls } = fake([{ count: 0 }, { count: 0 }]);
    await loadDonationHealth(admin);
    const excluded = calls.filter(([name, args]) => name === "not" && args[0] === "livemode");
    expect(excluded).toHaveLength(2);
  });
});

describe("findDonationsWithoutRow", () => {
  const session = (id: string, product: string, paid = "paid") => ({
    id,
    created: 1_800_000_000,
    amount_total: 500,
    payment_status: paid,
    metadata: { product },
  });

  it("reports only paid donations with no row, across pages", async () => {
    stripe
      .mockResolvedValueOnce({
        ok: true,
        data: {
          has_more: true,
          data: [
            session("cs_known", "ffbeacon_donation"),
            session("cs_order", "ffbeacon_order"),
            session("cs_unpaid", "ffbeacon_donation", "unpaid"),
          ],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: { has_more: false, data: [session("cs_lost", "ffbeacon_donation")] },
      });
    const { admin } = fake([{ data: [{ stripe_session_id: "cs_known" }] }, { data: [] }]);
    expect(await findDonationsWithoutRow(admin, 0)).toEqual([
      { id: "cs_lost", created: 1_800_000_000, amountCents: 500, currency: "usd" },
    ]);
    expect(stripe.mock.calls[1][0]).toContain("starting_after=cs_unpaid");
  });

  it("throws when Stripe cannot be read", async () => {
    stripe.mockResolvedValue({ ok: false, reason: "error", detail: "stripe 500" });
    await expect(findDonationsWithoutRow(fake([]).admin, 0)).rejects.toThrow("could not be read");
  });
});
