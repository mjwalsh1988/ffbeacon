import { beforeEach, describe, expect, it, vi } from "vitest";

const sendEmail = vi.fn();
const markPaidIfWon = vi.fn();
const recordRefund = vi.fn();
const readOrder = vi.fn();
const saveCoupon = vi.fn();
let tables: Record<string, { data?: unknown; error?: { message: string } | null }> = {};
let rpcResult: { data: unknown; error: { message: string } | null } = { data: [], error: null };
let writes: Array<{ table: string; op: string; value: unknown }> = [];

function query(table: string) {
  const result = () => ({ data: null, error: null, ...tables[table] });
  const builder: Record<string, unknown> = {
    then: (resolve: (v: unknown) => unknown) => resolve(result()),
    maybeSingle: async () => result(),
  };
  for (const name of ["select", "eq", "in", "limit", "order"]) builder[name] = () => builder;
  for (const op of ["insert", "update"]) {
    builder[op] = (value: unknown) => {
      writes.push({ table, op, value });
      return builder;
    };
  }
  return builder;
}

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({ from: query, rpc: async () => rpcResult }),
}));
vi.mock("@/lib/email/send", () => ({ sendEmail }));
vi.mock("@/lib/commerce/orders", () => ({
  readOrder,
  markPaidIfWon,
  recordRefund,
  customerEmailFor: async () => "buyer@example.com",
  createOrder: vi.fn(),
  emailCustomer: vi.fn(),
  insertEvent: vi.fn(),
  sendReceipt: vi.fn(),
}));
vi.mock("@/lib/commerce/settings", () => ({
  loadCommerceSettings: async () => ({ payments: { manualExpiryDays: 7 } }),
}));
vi.mock("@/lib/commerce/stripe", () => ({ closeOpenSession: async () => "closed" }));
vi.mock("@/lib/commerce/reconcile", () => ({ reconcileStripeOrder: vi.fn() }));
vi.mock("@/lib/commerce/coupons", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/coupons")>()),
  saveCoupon,
}));

const actions = await import("./actions");

const ID = "11111111-1111-1111-1111-111111111111";

function order(over: Record<string, unknown> = {}, context: Record<string, unknown> = {}) {
  return {
    id: ID,
    order_number: "FFB-100001",
    user_id: "u1",
    payment_status: "paid",
    payment_method: "stripe",
    amount_cents: 4499,
    refunded_cents: 0,
    mismatch_amount_cents: null,
    ...over,
    context: {
      kind: "membership",
      plan: "season",
      renewal: false,
      autoRenew: true,
      seasonYear: 2028,
      movedFromSeasonYear: 2027,
      windowStartsAt: "2028-08-01T04:00:00Z",
      windowEndsAt: "2029-02-01T05:00:00Z",
      renewsAt: "2029-08-01T04:00:00Z",
      renewalCents: 4499,
      ...context,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  tables = {};
  writes = [];
  rpcResult = { data: [], error: null };
  sendEmail.mockResolvedValue({ ok: true, id: "e1" });
  markPaidIfWon.mockResolvedValue({ won: true, followUp: async () => {} });
  recordRefund.mockResolvedValue({ applied: true, deltaCents: 1, totalCents: 1, full: true });
  saveCoupon.mockResolvedValue({ ok: true });
});

describe("sendLatePaymentEmailAction", () => {
  it("sends the next season's dates once and records it", async () => {
    readOrder.mockResolvedValue(order());
    tables.membership_events = { data: [] };
    const result = await actions.sendLatePaymentEmailAction(ID);
    expect(result).toEqual({ ok: true, message: "Email sent." });
    const email = sendEmail.mock.calls[0][0];
    expect(email.to).toBe("buyer@example.com");
    expect(email.text).toContain("2027 season had ended");
    expect(email.text).toContain("August 1, 2028 through January 31, 2029");
    expect(writes[0]).toMatchObject({
      table: "membership_events",
      value: { kind: "late_payment_email", actor: "admin", order_id: ID },
    });
  });

  it("has its own words for a season the account already had", async () => {
    readOrder.mockResolvedValue(order({}, { movedReason: "held" }));
    tables.membership_events = { data: [] };
    await actions.sendLatePaymentEmailAction(ID);
    const { text } = sendEmail.mock.calls[0][0];
    expect(text).toContain("You already had a season pass for the 2027 season.");
    expect(text).toContain("August 1, 2028 through January 31, 2029");
    expect(text).not.toContain("had ended");
  });

  it("does not send a second time, or when the check fails", async () => {
    readOrder.mockResolvedValue(order());
    tables.membership_events = { data: [{ id: "x" }] };
    expect((await actions.sendLatePaymentEmailAction(ID)).ok).toBe(false);
    tables.membership_events = { data: null, error: { message: "down" } };
    expect((await actions.sendLatePaymentEmailAction(ID)).ok).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("records nothing when the send fails", async () => {
    readOrder.mockResolvedValue(order());
    tables.membership_events = { data: [] };
    sendEmail.mockResolvedValue({ ok: false, skipped: false, error: "bounced" });
    expect((await actions.sendLatePaymentEmailAction(ID)).ok).toBe(false);
    expect(writes).toEqual([]);
  });

  it("refuses an order that was not moved to a later season", async () => {
    readOrder.mockResolvedValue(order({}, { movedFromSeasonYear: null }));
    expect((await actions.sendLatePaymentEmailAction(ID)).ok).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe("confirming a card membership by hand", () => {
  it("turns renewal off before marking it paid", async () => {
    readOrder.mockResolvedValue(order({ payment_status: "unpaid" }));
    const result = await actions.confirmManualPaymentAction(ID, "seen it");
    expect(result.ok).toBe(true);
    expect(writes[0]).toMatchObject({
      table: "orders",
      value: { context: { autoRenew: false, renewsAt: null, renewalCents: null } },
    });
    expect(markPaidIfWon).toHaveBeenCalled();
  });

  it("puts renewal back when the payment was not recorded", async () => {
    readOrder.mockResolvedValue(order({ payment_status: "unpaid" }));
    markPaidIfWon.mockResolvedValue({ won: false, error: "nope" });
    expect((await actions.confirmManualPaymentAction(ID, "")).ok).toBe(false);
    expect(writes.at(-1)).toMatchObject({ value: { context: { autoRenew: true } } });
  });

  it("starts access at the confirmation and keeps the typed date for the books", async () => {
    readOrder.mockResolvedValue(order({ payment_status: "awaiting_confirmation", payment_method: "paypal" }));
    const typed = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const before = Date.now();
    expect((await actions.confirmManualPaymentAction(ID, "", typed)).ok).toBe(true);
    const { context } = writes[0].value as { context: { accessFrom: string; autoRenew: boolean } };
    expect(Date.parse(context.accessFrom)).toBeGreaterThanOrEqual(before);
    expect(context.autoRenew).toBe(true);
    expect(markPaidIfWon.mock.calls[0][3]).toMatchObject({ paidAtIso: typed });
  });

  it("refuses a payment date in the future", async () => {
    readOrder.mockResolvedValue(order({ payment_status: "awaiting_confirmation", payment_method: "paypal" }));
    const typed = new Date(Date.now() + 86_400_000).toISOString();
    expect((await actions.confirmManualPaymentAction(ID, "", typed)).ok).toBe(false);
    expect(writes).toEqual([]);
    expect(markPaidIfWon).not.toHaveBeenCalled();
  });

  it("does not write to a review order", async () => {
    readOrder.mockResolvedValue(order({ payment_status: "unpaid", payment_method: "paypal" }, { kind: "team-review" }));
    await actions.confirmManualPaymentAction(ID, "");
    expect(writes).toEqual([]);
  });
});

describe("marking a payment not found", () => {
  it("gives a day to answer, and no fresh week past the order's own window", async () => {
    const created_at = new Date(Date.now() - 6.5 * 86_400_000).toISOString();
    readOrder.mockResolvedValue(order({ payment_status: "awaiting_confirmation", created_at }));
    tables.orders = { data: { id: ID } };
    expect((await actions.markPaymentNotFoundAction(ID, "", false)).ok).toBe(true);
    const { expires_at } = writes[0].value as { expires_at: string };
    const days = (Date.parse(expires_at) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(0.99);
    expect(days).toBeLessThanOrEqual(1);
  });
});

describe("refunding time an upgrade credited", () => {
  beforeEach(() => {
    readOrder.mockResolvedValue(order());
    tables.membership_periods = {
      data: { revoked_reason: "upgrade", replaced_by_order_id: "up" },
    };
    tables.orders = { data: { order_number: "FFB-100002", context: { creditCents: 4300 } } };
  });

  it("needs the confirmation for a full refund", async () => {
    expect((await actions.recordRefundAction(ID, 4499, "", false)).ok).toBe(false);
    expect(recordRefund).not.toHaveBeenCalled();
    expect((await actions.recordRefundAction(ID, 4499, "", false, true)).ok).toBe(true);
  });

  it("lets a partial refund through", async () => {
    expect((await actions.recordRefundAction(ID, 100, "", false)).ok).toBe(true);
  });

  it("does not refund when the check fails", async () => {
    tables.membership_periods = { error: { message: "down" } };
    expect((await actions.recordRefundAction(ID, 4499, "", false)).ok).toBe(false);
    expect(recordRefund).not.toHaveBeenCalled();
  });
});

describe("saving a coupon", () => {
  const coupon = {
    id: null,
    code: "SAVE10",
    kind: "percent",
    percentOff: 10,
    amountOffCents: null,
    productFamily: null,
    productId: null,
    maxRedemptions: null,
    maxRedemptionsPerUser: 1,
    startsAt: null,
    expiresAt: null,
    isActive: true,
    note: null,
  };

  it("finds an account by its exact address, ignoring case", async () => {
    rpcResult = {
      data: [
        { user_id: "other", email: "aa@x.com" },
        { user_id: "u2", email: "A@X.com" },
      ],
      error: null,
    };
    await actions.createCouponAction({ ...coupon, lockedEmail: "a@x.com" });
    expect(saveCoupon.mock.calls[0][3]).toBe("u2");
  });

  it("keeps a failed search apart from no match", async () => {
    rpcResult = { data: null, error: { message: "down" } };
    expect(await actions.createCouponAction({ ...coupon, lockedEmail: "a@x.com" })).toEqual({
      ok: false,
      error: "The account lookup failed. Try again.",
    });
    rpcResult = { data: [], error: null };
    expect(await actions.createCouponAction({ ...coupon, lockedEmail: "a@x.com" })).toEqual({
      ok: false,
      error: "No account has that email address.",
    });
  });

  it("refuses every renewal on a review coupon", async () => {
    tables.products = { data: { family: "team-review" } };
    const scoped = { ...coupon, productId: "22222222-2222-4222-8222-222222222222", appliesTo: "recurring" };
    expect(await actions.createCouponAction(scoped)).toMatchObject({ error: expect.stringContaining("Every renewal too") });
    expect(
      (await actions.createCouponAction({ ...coupon, productFamily: "team-review", appliesTo: "recurring" })).ok,
    ).toBe(false);
    expect(saveCoupon).not.toHaveBeenCalled();
    tables.products = { data: { family: "beacon-plus" } };
    expect((await actions.createCouponAction(scoped)).ok).toBe(true);
  });
});
