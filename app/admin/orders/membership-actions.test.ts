import { beforeEach, describe, expect, it, vi } from "vitest";

const sendEmail = vi.fn();
const markPaidIfWon = vi.fn();
const recordRefund = vi.fn();
const readOrder = vi.fn();
const saveCoupon = vi.fn();
const lookupCustomersStrict = vi.fn();
type Answer = { data?: unknown; error?: { message: string; code?: string } | null };
let tables: Record<string, Answer> = {};
/** What an insert answers, when it differs from a read of the same table. */
let inserts: Record<string, Answer> = {};
/** What a delete answers. */
let deletes: Record<string, Answer> = {};
let rpcResult: { data: unknown; error: { message: string } | null } = { data: [], error: null };
let writes: Array<{ table: string; op: string; value: unknown }> = [];
let filters: Array<[string, unknown]> = [];
const insertEvent = vi.fn();
const deleteDeliverable = vi.fn();

function query(table: string) {
  let answer = () => tables[table];
  const result = () => ({ data: null, error: null, ...answer() });
  const builder: Record<string, unknown> = {
    then: (resolve: (v: unknown) => unknown) => resolve(result()),
    maybeSingle: async () => result(),
  };
  for (const name of ["select", "in", "limit", "order"]) builder[name] = () => builder;
  builder.eq = (column: string, value: unknown) => {
    filters.push([column, value]);
    return builder;
  };
  for (const op of ["insert", "update", "delete"]) {
    builder[op] = (value: unknown) => {
      writes.push({ table, op, value });
      if (op === "insert") answer = () => inserts[table] ?? { data: { id: "new" } };
      if (op === "delete") answer = () => deletes[table];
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
vi.mock("@/lib/commerce/deliverables", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/deliverables")>()),
  deleteDeliverable,
}));
vi.mock("@/lib/commerce/orders", () => ({
  readOrder,
  markPaidIfWon,
  recordRefund,
  createOrder: vi.fn(),
  emailCustomer: vi.fn(),
  insertEvent,
  sendReceipt: vi.fn(),
}));
vi.mock("@/lib/commerce/customers", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/customers")>()),
  lookupCustomers: async () => new Map(),
  lookupCustomersStrict,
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

const checkOrderCredit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/membership/disputed-credit", () => ({ checkOrderCredit }));
const credit = (over: Record<string, unknown> = {}) => ({ open: [], lost: [], ended: false, ...over });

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
  checkOrderCredit.mockResolvedValue(credit());
  tables = {};
  inserts = {};
  deletes = {};
  writes = [];
  filters = [];
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_abc123");
  vi.spyOn(console, "error").mockImplementation(() => {});
  lookupCustomersStrict.mockResolvedValue(new Map([["u1", { email: "buyer@example.com" }]]));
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

  it("claims before it sends, so a second tab sends nothing", async () => {
    readOrder.mockResolvedValue(order());
    tables.membership_events = { data: [] };
    let before: string[] = [];
    sendEmail.mockImplementation(async () => {
      before = writes.map((w) => w.op);
      return { ok: true, id: "e1" };
    });
    expect((await actions.sendLatePaymentEmailAction(ID)).ok).toBe(true);
    expect(before).toEqual(["insert"]);
    inserts.membership_events = { data: null, error: { message: "duplicate", code: "23505" } };
    expect(await actions.sendLatePaymentEmailAction(ID)).toEqual({
      ok: false,
      error: "This email was already sent.",
    });
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the claim cannot be written, or the address cannot be read", async () => {
    readOrder.mockResolvedValue(order());
    tables.membership_events = { data: [] };
    inserts.membership_events = { data: null, error: { message: "down" } };
    expect(await actions.sendLatePaymentEmailAction(ID)).toMatchObject({
      error: expect.stringContaining("nothing was sent"),
    });
    lookupCustomersStrict.mockRejectedValue(new Error("down"));
    expect(await actions.sendLatePaymentEmailAction(ID)).toMatchObject({
      error: expect.stringContaining("could not read the account's email address"),
    });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("gives the claim back when the send fails, and says so when it cannot", async () => {
    readOrder.mockResolvedValue(order());
    tables.membership_events = { data: [] };
    sendEmail.mockResolvedValue({ ok: false, skipped: false, error: "bounced" });
    expect(await actions.sendLatePaymentEmailAction(ID)).toEqual({ ok: false, error: "bounced" });
    expect(writes.map((w) => w.op)).toEqual(["insert", "delete"]);
    deletes.membership_events = { error: { message: "down" } };
    expect(await actions.sendLatePaymentEmailAction(ID)).toMatchObject({
      error: expect.stringContaining("it was not"),
    });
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

  it.each([
    ["the key in use", "sk_test_abc123", {}, false],
    ["the key in use", "sk_live_abc123", {}, true],
    ["the session it opened", "sk_live_abc123", { stripe_session_id: "cs_test_1" }, false],
    ["what Stripe reported", "sk_live_abc123", { livemode: false }, false],
    ["the key in use, for a free order", "sk_test_abc123", { payment_method: "complimentary" }, false],
    ["nothing, for PayPal", "sk_test_abc123", { payment_method: "paypal" }, null],
  ])("marks real or test money by %s (%s)", async (_by, key, over, livemode) => {
    vi.stubEnv("STRIPE_SECRET_KEY", key);
    readOrder.mockResolvedValue(order({ payment_status: "unpaid", livemode: null, ...over }));
    await actions.confirmManualPaymentAction(ID, "");
    expect(markPaidIfWon.mock.calls[0][3]).toMatchObject({ livemode });
  });

  it("says whether the payment gave access", async () => {
    readOrder.mockResolvedValue(order({ payment_status: "unpaid", payment_method: "paypal" }));
    const confirm = () => actions.confirmManualPaymentAction(ID, "");
    expect(await confirm()).toMatchObject({
      ok: true,
      message: expect.stringContaining("It gave no access."),
    });
    tables.membership_periods = { data: { ends_at: "2029-02-01T05:00:00Z", revoked_at: null } };
    expect(await confirm()).toEqual({ ok: true, message: "Payment confirmed." });
    tables.membership_periods = { error: { message: "down" } };
    expect(await confirm()).toMatchObject({
      ok: true,
      message: expect.stringContaining("could not check"),
    });
  });

  it("says when a month bought for before the season starts after it began", async () => {
    const seasonStop = { seasonStartsAt: "2027-08-01T04:00:00Z", stopsAt: "2027-08-01T04:00:00Z", charges: [] };
    readOrder.mockResolvedValue(
      order({ payment_status: "awaiting_confirmation", payment_method: "paypal" }, { plan: "monthly", seasonStop }),
    );
    const dates = (starts_at: string) => {
      tables.membership_periods = { data: { starts_at, ends_at: "2028-03-01T05:00:00Z", revoked_at: null } };
    };
    dates("2028-02-01T05:00:00Z");
    expect(await actions.confirmManualPaymentAction(ID, "")).toEqual({
      ok: true,
      message:
        "Payment confirmed. It was bought for the weeks before a season that has already started, so this month starts on Feb 1, 2028. It does not renew.",
    });
    dates("2027-07-10T16:00:00Z");
    expect(await actions.confirmManualPaymentAction(ID, "")).toMatchObject({ message: "Payment confirmed." });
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

  it.each([
    [
      "comes from a payment with an open chargeback",
      { open: ["FFB-100000"] },
      "used credit from order FFB-100000, which has an open chargeback. Wait for it to close. If it closes without a loss, confirm this then.",
    ],
    [
      "comes from a payment that lost one",
      { lost: ["FFB-100000"], ended: true },
      "used credit from order FFB-100000, which lost a chargeback. Please return the money, cancel this order",
    ],
    [
      "is for time that has ended",
      { ended: true },
      "has already ended, by a refund or by another order. Please return the money, cancel this order",
    ],
  ])("refuses an upgrade whose credit %s", async (_what, found, words) => {
    readOrder.mockResolvedValue(order({ payment_status: "awaiting_confirmation", payment_method: "venmo" }));
    checkOrderCredit.mockResolvedValue(credit(found));
    expect(await actions.confirmManualPaymentAction(ID, "")).toEqual({
      ok: false,
      error: expect.stringContaining(words),
    });
    expect(markPaidIfWon).not.toHaveBeenCalled();
    expect(writes).toEqual([
      {
        table: "membership_events",
        op: "insert",
        value: expect.objectContaining({
          kind: "payment_confirm_refused",
          actor: "admin",
          actor_user_id: "admin-1",
          order_id: ID,
        }),
      },
    ]);
  });

  it("changes nothing when that credit cannot be checked", async () => {
    readOrder.mockResolvedValue(order({ payment_status: "awaiting_confirmation", payment_method: "venmo" }));
    checkOrderCredit.mockRejectedValue(new Error("down"));
    expect(await actions.confirmManualPaymentAction(ID, "")).toMatchObject({
      ok: false,
      error: expect.stringContaining("nothing was changed"),
    });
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
    expect((await actions.recordRefundAction(ID, 4499, "", false, false, 0)).ok).toBe(false);
    expect(recordRefund).not.toHaveBeenCalled();
    expect((await actions.recordRefundAction(ID, 4499, "", false, true, 0)).ok).toBe(true);
  });

  it("lets a partial refund through", async () => {
    expect((await actions.recordRefundAction(ID, 100, "", false, false, 0)).ok).toBe(true);
  });

  it("refuses a form drawn before a refund that is already recorded", async () => {
    readOrder.mockResolvedValue(order({ refunded_cents: 100 }));
    expect(await actions.recordRefundAction(ID, 100, "", false, false, 0)).toEqual({
      ok: false,
      error: "A refund was recorded since you opened this page. Refresh and check.",
    });
    expect(recordRefund).not.toHaveBeenCalled();
  });

  it("does not refund when the check fails", async () => {
    tables.membership_periods = { error: { message: "down" } };
    expect((await actions.recordRefundAction(ID, 4499, "", false, false, 0)).ok).toBe(false);
    expect(recordRefund).not.toHaveBeenCalled();
  });
});

describe("canceling an unpaid membership order", () => {
  it("refuses a renewal, whose card may already have been charged", async () => {
    const unpaid = { payment_status: "unpaid", stripe_invoice_id: "in_1" };
    readOrder.mockResolvedValue(order(unpaid, { renewal: true }));
    expect(await actions.cancelOrderAction(ID, "", false)).toMatchObject({
      ok: false,
      error: expect.stringContaining("may already have been charged"),
    });
    expect(writes).toEqual([]);
  });

  it("cancels any other", async () => {
    readOrder.mockResolvedValue(order({ payment_status: "unpaid" }));
    tables.orders = { data: { id: ID } };
    expect((await actions.cancelOrderAction(ID, "", false)).ok).toBe(true);
    expect(writes[0]).toMatchObject({ table: "orders", value: { payment_status: "cancelled" } });
  });
});

describe("finding a customer for a new order", () => {
  it("keeps a failed search apart from no match", async () => {
    rpcResult = { data: null, error: { message: "down" } };
    expect(await actions.searchCustomersAction("buyer")).toEqual({
      ok: false,
      error: "The search could not be completed. Try again.",
    });
    rpcResult = { data: [], error: null };
    expect(await actions.searchCustomersAction("buyer")).toEqual({ ok: true, matches: [] });
    rpcResult = { data: [{ user_id: "u1", email: "buyer@example.com" }], error: null };
    expect(await actions.searchCustomersAction("buyer")).toMatchObject({
      ok: true,
      matches: [{ userId: "u1", email: "buyer@example.com" }],
    });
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

describe("putting canceled work back in the queue", () => {
  const stalled = (payment_status: string) =>
    order({ payment_status, fulfillment_status: "cancelled" }, { kind: "team-review" });

  it.each(["refunded", "expired", "cancelled", "unpaid"])("is refused when %s", async (status) => {
    readOrder.mockResolvedValue(stalled(status));
    expect(await actions.setFulfillmentStatusAction(ID, "queued", "", false)).toEqual({
      ok: false,
      error: "Only a paid order can go back in the queue.",
    });
    expect(writes).toEqual([]);
  });

  it("is allowed while the order is paid", async () => {
    readOrder.mockResolvedValue(stalled("paid"));
    tables.orders = { data: { id: ID } };
    expect((await actions.setFulfillmentStatusAction(ID, "queued", "", false)).ok).toBe(true);
    expect(writes[0].value).toEqual({ fulfillment_status: "queued" });
    // A refund landing after the read must not put it back in the queue.
    expect(filters).toContainEqual(["payment_status", "paid"]);
  });
});

describe("removing a review section", () => {
  const section = { id: ID, order_id: ID, kind: "section", title: "Closing note" };

  it("leaves an internal note naming what went", async () => {
    tables.order_deliverables = { data: section };
    deleteDeliverable.mockResolvedValue({ ok: true });
    expect(await actions.deleteDeliverableAction(ID)).toEqual({
      ok: true,
      message: "Removed Closing note.",
    });
    expect(insertEvent.mock.calls[0][1]).toMatchObject({
      kind: "note",
      visible: false,
      title: "Removed section: Closing note",
    });
  });

  it("writes nothing when the delete fails", async () => {
    tables.order_deliverables = { data: section };
    deleteDeliverable.mockResolvedValue({ ok: false, error: "no" });
    expect((await actions.deleteDeliverableAction(ID)).ok).toBe(false);
    expect(insertEvent).not.toHaveBeenCalled();
  });
});
