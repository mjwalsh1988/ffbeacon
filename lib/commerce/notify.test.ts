import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Order } from "./types";

const sendEmail = vi.hoisted(() =>
  vi.fn(async (_args: unknown) => ({ ok: true as const, id: "re_1" })),
);
const lookupCustomers = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email/send", () => ({ sendEmail }));
vi.mock("./customers", () => ({ lookupCustomers, searchCustomers: vi.fn() }));
const insertEvent = vi.hoisted(() => vi.fn());
vi.mock("./orders", () => ({
  insertEvent,
  readOrder: vi.fn(async () => ORDER),
  loadCustomerHistory: vi.fn(async () => ({ orderCount: 1, openChargebacksElsewhere: 0 })),
}));

import { DEFAULT_COMMERCE_SETTINGS } from "./default-settings";
import { loadCustomerHistory } from "./orders";
import {
  adminEmailFor,
  notifyDuplicatePayment,
  notifyOrderDue,
  notifyOrderPaid,
  notifyOrderPlaced,
  notifyPaymentReported,
} from "./notify";

const ORDER = {
  id: "o1",
  order_number: "FFB-100001",
  user_id: "u1",
  payment_method: "venmo",
  amount_cents: 1995,
  discount_cents: 0,
  coupon_code: null,
  due_at: "2026-11-06T12:00:00Z",
  external_payment_reference: null,
  product_snapshot: { name: "Premium Review" },
  context: { teamName: "Night Owls", leagueName: "The League" },
  intake: { questions: "" },
} as unknown as Order;

const admin = {} as never;

type SentArgs = { to: string; replyTo?: string | null };
const lastSend = () => sendEmail.mock.calls.at(-1)?.[0] as SentArgs;

beforeEach(() => {
  insertEvent.mockClear();
  sendEmail.mockClear();
  lookupCustomers.mockReset();
  lookupCustomers.mockResolvedValue(
    new Map([["u1", { userId: "u1", email: "reader@example.com", displayName: "Reader" }]]),
  );
});

describe("admin notices", () => {
  it("go to the admin address with reply-to set to the customer", async () => {
    await notifyPaymentReported(admin, ORDER, DEFAULT_COMMERCE_SETTINGS);
    expect(lastSend().to).toBe(DEFAULT_COMMERCE_SETTINGS.notifications.adminEmail);
    expect(lastSend().replyTo).toBe("reader@example.com");
  });

  it("leave reply-to unset when the account has no address", async () => {
    lookupCustomers.mockResolvedValue(new Map());
    await notifyDuplicatePayment(admin, ORDER, DEFAULT_COMMERCE_SETTINGS, {
      firstUrl: "https://dashboard.stripe.com/payments/pi_1",
      secondUrl: "https://dashboard.stripe.com/payments/pi_2",
      amountCents: 1995,
    });
    expect(lastSend().replyTo).toBeUndefined();
  });

  it("respect the switches for A1 and A2 but not for A4", async () => {
    const quiet = {
      ...DEFAULT_COMMERCE_SETTINGS,
      notifications: { ...DEFAULT_COMMERCE_SETTINGS.notifications, notifyOnNew: false, notifyOnPaid: false },
    };
    await notifyOrderPlaced(admin, ORDER, quiet);
    await notifyOrderPaid(admin, ORDER.id, quiet);
    expect(sendEmail).not.toHaveBeenCalled();
    await notifyDuplicatePayment(admin, ORDER, quiet, {
      firstUrl: "a",
      secondUrl: "b",
      amountCents: 1,
    });
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("A2 carries the reply-to too", async () => {
    await notifyOrderPaid(admin, ORDER.id, DEFAULT_COMMERCE_SETTINGS);
    expect(lastSend().replyTo).toBe("reader@example.com");
  });
});

describe("the due date alert", () => {
  const sent = () => sendEmail.mock.calls.at(-1)?.[0] as { to: string; subject: string; text: string };

  it("says the date is near, then that it has passed", async () => {
    await notifyOrderDue(admin, ORDER, DEFAULT_COMMERCE_SETTINGS, false);
    expect(sent().to).toBe(DEFAULT_COMMERCE_SETTINGS.notifications.adminEmail);
    expect(sent().subject).toBe("[Orders] FFB-100001: due in less than a day");
    expect(sent().text).toMatch(/Due by Nov 6, 2026.*E[SD]T/);
    expect(sent().text).toContain("The review has not been started.");

    const started = { ...ORDER, fulfillment_status: "in_progress" } as Order;
    await notifyOrderDue(admin, started, DEFAULT_COMMERCE_SETTINGS, true);
    expect(sent().subject).toBe("[Orders] FFB-100001: past its due date");
    expect(sent().text).toContain("It was due by Nov 6, 2026");
    expect(sent().text).toContain("The review is in progress and has not been delivered.");
  });
});

describe("adminEmailFor", () => {
  it("prefers the setting, then the environment, then the seller constant", () => {
    const prior = process.env.ADMIN_NOTIFICATION_EMAIL;
    process.env.ADMIN_NOTIFICATION_EMAIL = "env@example.com";
    expect(adminEmailFor(DEFAULT_COMMERCE_SETTINGS)).toBe(
      DEFAULT_COMMERCE_SETTINGS.notifications.adminEmail,
    );
    expect(adminEmailFor(null)).toBe("env@example.com");
    delete process.env.ADMIN_NOTIFICATION_EMAIL;
    expect(adminEmailFor(null)).toBe("michael@ffbeacon.com");
    if (prior !== undefined) process.env.ADMIN_NOTIFICATION_EMAIL = prior;
  });
});

describe("an urgent notice that does not go out", () => {
  const send = () =>
    notifyDuplicatePayment(admin, ORDER, DEFAULT_COMMERCE_SETTINGS, {
      paymentIntentId: "pi_1",
      amountCents: 1995,
      dashboardUrl: "https://example.com",
    } as never);

  it.each([
    ["fails", { ok: false, error: "rate limited" }, "rate limited"],
    ["is skipped", { ok: false, skipped: true }, "email is not set up on the site"],
  ])("is written on the order for the admin when it %s", async (_name, result, why) => {
    sendEmail.mockResolvedValueOnce(result as never);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await send();
    expect(insertEvent).toHaveBeenCalledWith(
      admin,
      expect.objectContaining({ orderId: "o1", kind: "note", visible: false }),
    );
    expect(insertEvent.mock.calls[0][1].body).toContain(why);
  });

  it("writes nothing when it is sent", async () => {
    await send();
    expect(insertEvent).not.toHaveBeenCalled();
  });
});

describe("the paid notice", () => {
  it("says when other chargebacks could not be checked", async () => {
    vi.mocked(loadCustomerHistory).mockResolvedValueOnce(null);
    await notifyOrderPaid(admin, ORDER.id, DEFAULT_COMMERCE_SETTINGS);
    expect((sendEmail.mock.calls.at(-1)?.[0] as { text: string }).text).toContain(
      "Other open chargebacks could not be checked.",
    );
  });

  it("says nothing of them when there are none", async () => {
    await notifyOrderPaid(admin, ORDER.id, DEFAULT_COMMERCE_SETTINGS);
    expect((sendEmail.mock.calls.at(-1)?.[0] as { text: string }).text).not.toContain("chargeback");
  });
});
