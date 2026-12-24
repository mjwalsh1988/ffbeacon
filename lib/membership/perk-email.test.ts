import { beforeEach, describe, expect, it, vi } from "vitest";
import { resendMissedPerkCodeEmails } from "./perk-email";
import { fakeDb } from "./test-db";

const send = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => {}));
vi.mock("@/lib/commerce/orders", () => ({ sendPerkCodeEmail: send }));

const now = new Date("2027-08-02T12:00:00.000Z");
const code = (n: number, patch: Record<string, unknown> = {}) => ({
  id: `c${n}`,
  code: `CODE${n}`,
  product_id: "review",
  expires_at: "2028-08-01T00:00:00.000Z",
  source_order_id: `o${n}`,
  is_active: true,
  created_at: "2027-08-01T12:00:00.000Z",
  ...patch,
});
const attempt = (order: string, status: string, id: string) => ({
  id,
  order_id: order,
  kind: "email_sent",
  data: { template: "E14", status },
});
const db = (coupons: object[], events: object[] = [], orders: object[] = []) =>
  fakeDb({
    coupons: coupons as Record<string, unknown>[],
    order_events: events as Record<string, unknown>[],
    orders: orders as Record<string, unknown>[],
    products: [{ id: "review", name: "Premium Review" }],
  });

beforeEach(() => send.mockClear());

describe("resendMissedPerkCodeEmails", () => {
  it("emails a code that has no email on record, and one whose send failed", async () => {
    const d = db([code(1), code(2)], [attempt("o2", "failed", "e1")]);
    expect(await resendMissedPerkCodeEmails(d.client, { now })).toBe(2);
    expect(send).toHaveBeenCalledWith(d.client, "o1", {
      code: "CODE1",
      expiresAt: "2028-08-01T00:00:00.000Z",
      reviewName: "Premium Review",
    });
  });

  it("leaves every other code alone", async () => {
    const d = db(
      [
        code(1),
        code(2, { is_active: false }),
        code(3, { created_at: now.toISOString() }),
        code(4, { created_at: "2027-05-01T12:00:00.000Z" }),
        code(5, { source_order_id: null }),
        code(6),
        code(7),
      ],
      [
        attempt("o1", "sent", "e0"),
        ...[1, 2, 3, 4, 5].map((n) => attempt("o6", "failed", `e${n}`)),
      ],
      [{ id: "used", coupon_id: "c7", payment_status: "paid" }],
    );
    expect(await resendMissedPerkCodeEmails(d.client, { now })).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("reads past one page and stops at the cap", async () => {
    const many = Array.from({ length: 130 }, (_, i) => code(1000 + i));
    const sent = many.slice(0, 110).map((c, i) => attempt(c.source_order_id, "sent", `e${1000 + i}`));
    expect(await resendMissedPerkCodeEmails(db(many, sent).client, { now, cap: 50 })).toBe(20);
    expect(await resendMissedPerkCodeEmails(db(many).client, { now, cap: 5 })).toBe(5);
  });
});
