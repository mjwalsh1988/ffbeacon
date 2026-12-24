/** The admin's changes to a renewal, and the email each one sends the member. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./test-db";

const stripe = vi.hoisted(() => ({
  cancelSubscriptionNow: vi.fn(),
  resumeRenewal: vi.fn(),
  changeRenewalPlan: vi.fn(),
  cancelRenewal: vi.fn(),
  keepRenewalOff: vi.fn(),
}));
vi.mock("./stripe", () => stripe);
const mail = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/email/send", () => mail);
vi.mock("@/lib/commerce/orders", () => ({ customerEmailFor: async () => "buyer@example.com" }));

import { removeAccess, renewalHoldWords, setMemberRenewal, setMemberRenewalPlan } from "./admin";

const change = { userId: "u", adminId: "a", note: "asked" };
const STILL_ON =
  "The season pass renewal is still on: $44.99 will be charged on August 1, 2099.";

function seed(monthly: Record<string, unknown> | null = {}) {
  return fakeDb({
    membership_subscriptions: monthly
      ? [
          {
            id: "s",
            user_id: "u",
            plan: "monthly",
            status: "active",
            cancel_at_period_end: false,
            origin_order_id: "m",
            metadata: { cancel_at: Date.parse("2098-08-01T04:00:00Z") / 1000 },
            ...monthly,
          },
        ]
      : [],
    membership_periods: [
      { id: "pm", user_id: "u", plan: "monthly", order_id: "m", starts_at: "2020-01-01T00:00:00Z", ends_at: "2098-01-01T00:00:00Z", revoked_at: null },
      { id: "ps", user_id: "u", plan: "season", order_id: "o", starts_at: "2098-08-01T04:00:00Z", ends_at: "2099-02-01T05:00:00Z", revoked_at: null },
    ],
    membership_events: [],
    coupons: [],
    orders: [
      {
        id: "o",
        user_id: "u",
        payment_status: "paid",
        payment_method: "stripe",
        paid_at: "2027-01-01T00:00:00Z",
        livemode: null,
        subscription_id: null,
        context: {
          kind: "membership",
          plan: "season",
          autoRenew: true,
          renewsAt: "2099-08-01T04:00:00.000Z",
          renewalCents: 4499,
          monthlyEnding: { choice: "until-season", subscriptionId: "s", stopsAt: null, text: "" },
        },
      },
    ],
  });
}
const passOn = (db: ReturnType<typeof seed>) =>
  (db.tables.orders[0].context as { autoRenew: boolean }).autoRenew;

beforeEach(() => {
  vi.clearAllMocks();
  stripe.cancelSubscriptionNow.mockResolvedValue(true);
  stripe.resumeRenewal.mockResolvedValue({ ok: true });
  stripe.changeRenewalPlan.mockResolvedValue({ ok: true });
  stripe.cancelRenewal.mockResolvedValue({ ok: true, atOnce: false, paidThrough: null });
  mail.sendEmail.mockResolvedValue({ ok: true, id: "e" });
});

describe("setMemberRenewal", () => {
  it("turns monthly off alone, and says the season pass still renews", async () => {
    const db = seed();
    expect(await setMemberRenewal(db.client, change, false)).toEqual({
      ok: true,
      message: `Monthly renewal turned off. ${STILL_ON} The member was emailed.`,
    });
    expect(stripe.cancelRenewal).toHaveBeenCalledTimes(1);
    expect(passOn(db)).toBe(true);
  });

  it("turns both off, or the season pass's alone", async () => {
    const both = seed();
    expect(await setMemberRenewal(both.client, change, false, "both")).toMatchObject({
      ok: true,
      message: "Monthly and season pass renewals turned off. The member was emailed.",
    });
    expect(passOn(both)).toBe(false);

    expect(mail.sendEmail).toHaveBeenCalledTimes(1);
    stripe.cancelRenewal.mockClear();
    const later = seed(null);
    expect(await setMemberRenewal(later.client, change, false)).toMatchObject({
      ok: false,
      error: `Monthly has already stopped. ${STILL_ON}`,
    });
    expect(await setMemberRenewal(later.client, change, false, "season")).toMatchObject({ ok: true });
    expect(passOn(later)).toBe(false);
    expect(stripe.cancelRenewal).not.toHaveBeenCalled();
    expect(later.tables.membership_events.map((e) => e.kind)).toEqual([
      "season_renewal_stopped",
      "admin_renewal_change",
      "email_sent",
    ]);
  });

  it("does not say the season pass is off or still on when its stop is unconfirmed", async () => {
    const db = seed();
    db.failNext("orders", "update");
    const result = await setMemberRenewal(db.client, change, false, "both");
    expect(result).toEqual({
      ok: true,
      message:
        "Monthly renewal turned off. We could not confirm that the season pass renewal was turned off. Reload this page to see where it stands. The member was emailed.",
    });
    const { text } = mail.sendEmail.mock.calls[0][0] as { text: string };
    expect(text).toContain("Your season pass renewal may still be on.");
    expect(text).not.toContain("You will not be charged again");
    expect(text).not.toContain("is still on");
  });

  it("changes nothing when Stripe refuses, and never restarts a stopped monthly", async () => {
    const db = seed();
    stripe.cancelRenewal.mockResolvedValue({ ok: false });
    expect(await setMemberRenewal(db.client, change, false, "both")).toMatchObject({ ok: false });
    expect(mail.sendEmail).not.toHaveBeenCalled();
    expect(passOn(db)).toBe(true);
    expect(await setMemberRenewal(db.client, change, true)).toMatchObject({
      ok: false,
      error: expect.stringContaining("cannot be turned back on"),
    });
    expect(stripe.resumeRenewal).not.toHaveBeenCalled();
  });
});

describe("removeAccess", () => {
  it("says the season pass renewal is still on when monthly alone is removed", async () => {
    const db = seed();
    const result = await removeAccess(db.client, change, "pm");
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining(STILL_ON) });
    const all = await removeAccess(seed().client, change, "all");
    expect(all).toMatchObject({ ok: true, message: expect.not.stringContaining("still on") });
  });
});

describe("telling the member", () => {
  /** A plain renewal, with no season pass waiting beside it. */
  const plain = (over: Record<string, unknown> = {}) => {
    const db = seed({
      metadata: {},
      current_period_end: "2098-01-01T05:00:00.000Z",
      renewal_amount_cents: 799,
      updated_at: "2027-03-01T00:00:00.123456+00:00",
      ...over,
    });
    db.tables.orders = [];
    return db;
  };
  const mails = () => mail.sendEmail.mock.calls.map(([sent]) => sent as { subject: string; text: string });
  const logged = (db: ReturnType<typeof seed>) =>
    db.tables.membership_events.filter((e) => e.kind === "email_sent").map((e) => e.data);

  it("gives the next charge and how to cancel when renewal is turned back on", async () => {
    const db = plain({ cancel_at_period_end: true });
    expect(await setMemberRenewal(db.client, change, true)).toEqual({
      ok: true,
      message:
        "Renewal turned back on. $7.99 will be charged on January 1, 2098. The member was emailed.",
    });
    expect(mails()).toHaveLength(1);
    expect(mails()[0].text).toContain("Your next charge is $7.99 on January 1, 2098.");
    expect(mails()[0].text).toContain("/my-beacon/membership and choose Cancel renewal");
    expect(logged(db)).toEqual([expect.objectContaining({ template: "admin_renewal_on", status: "sent" })]);
  });

  it("sends one email for one change, and another for a later one", async () => {
    const db = plain();
    await setMemberRenewal(db.client, change, false);
    // The fake Stripe changes no row, so this stands for a second press on the same one.
    await setMemberRenewal(db.client, change, false);
    expect(mails()).toHaveLength(1);
    db.tables.membership_subscriptions[0].updated_at = "2027-04-01T00:00:00+00:00";
    await setMemberRenewal(db.client, change, false);
    expect(mails()).toHaveLength(2);
  });

  it("does not turn on a renewal with no coming charge", async () => {
    const db = plain({ cancel_at_period_end: true, current_period_end: "2020-01-01T00:00:00Z" });
    expect(await setMemberRenewal(db.client, change, true)).toMatchObject({ ok: false });
    expect(stripe.resumeRenewal).not.toHaveBeenCalled();
  });

  it("says a declined renewal ended at once, under the key of the ended email", async () => {
    stripe.cancelRenewal.mockResolvedValue({ ok: true, atOnce: true, paidThrough: null });
    const db = plain({ status: "past_due" });
    expect(await setMemberRenewal(db.client, change, false)).toMatchObject({
      ok: true,
      message: expect.stringContaining("any grace days of access are over"),
    });
    expect(logged(db)).toEqual([
      expect.objectContaining({ template: "membership_ended", key: "ended:s", status: "sent" }),
    ]);
  });

  it("gives the new plan's date and amount as the change stored them", async () => {
    const db = plain({ plan: "yearly", renewal_amount_cents: 7999 });
    stripe.changeRenewalPlan.mockImplementation(async () => {
      db.tables.membership_subscriptions[0].renewal_amount_cents = 799;
      return { ok: true };
    });
    expect(await setMemberRenewalPlan(db.client, change, "monthly")).toMatchObject({
      ok: true,
      message: expect.stringContaining("$7.99 will be charged on January 1, 2098. The member was emailed."),
    });
    expect(mails()[0].text).toContain("to monthly, starting January 1, 2098.");
    expect(mails()[0].text).toContain("Your next charge is $7.99");
  });

  it("keeps the change and tells the admin when the email does not go out", async () => {
    mail.sendEmail.mockResolvedValue({ ok: false, skipped: false, error: "down" });
    expect(await setMemberRenewal(plain().client, change, false)).toEqual({
      ok: true,
      message: "Renewal turned off. No email to the member is confirmed, so tell them yourself.",
    });
  });

  it("says a change is unconfirmed, and emails and records nothing until it is", async () => {
    const unconfirmed = { ok: false, unconfirmed: true };
    stripe.resumeRenewal.mockResolvedValue(unconfirmed);
    stripe.cancelRenewal.mockResolvedValue(unconfirmed);
    stripe.changeRenewalPlan.mockResolvedValue({ ...unconfirmed, reason: "failed" });
    const off = plain({ cancel_at_period_end: true });
    const on = plain();
    const yearly = plain({ plan: "yearly" });
    const answers = [
      await setMemberRenewal(off.client, change, true),
      await setMemberRenewal(on.client, change, false),
      await setMemberRenewalPlan(yearly.client, change, "monthly"),
    ];
    for (const answer of answers) {
      expect(answer).toEqual({
        ok: false,
        error: "We could not confirm that change. Reload this page to see where it stands.",
      });
    }
    expect(mail.sendEmail).not.toHaveBeenCalled();
    for (const db of [off, on, yearly]) expect(db.tables.membership_events).toEqual([]);
  });
});

describe("while a chargeback is open", () => {
  const held = () => {
    const db = seed({
      cancel_at_period_end: true,
      renewal_held_at: "2027-01-02T00:00:00Z",
      current_period_end: "2098-01-01T00:00:00Z",
      metadata: {},
    });
    db.tables.orders[0].dispute_status = "open";
    return db;
  };

  it("refuses to turn the renewal back on, and says why", async () => {
    expect(await setMemberRenewal(held().client, change, true)).toEqual({
      ok: false,
      error:
        "This account has a chargeback open on a membership payment, so its renewal stays off until the chargeback closes.",
    });
    expect(stripe.resumeRenewal).not.toHaveBeenCalled();
  });

  it("can turn it off for good", async () => {
    stripe.keepRenewalOff.mockResolvedValue(true);
    expect(await setMemberRenewal(held().client, change, false)).toMatchObject({ ok: true });
    expect(stripe.keepRenewalOff).toHaveBeenCalledTimes(1);
    expect(stripe.cancelRenewal).not.toHaveBeenCalled();
  });

  it("says so when it could not", async () => {
    stripe.keepRenewalOff.mockResolvedValue(false);
    expect(await setMemberRenewal(held().client, change, false)).toMatchObject({ ok: false });
  });
});

describe("renewalHoldWords", () => {
  const held = { renewal_held_at: "2027-01-02T00:00:00Z", cancel_at_period_end: true };

  it("names the renewal date as the limit, not the end of access", () => {
    expect(renewalHoldWords(held, true)).toContain("before the renewal date");
  });

  it("says what comes next when the chargeback closed and the mark is still on", () => {
    expect(renewalHoldWords(held, false)).toContain("a chargeback that has since closed");
    expect(renewalHoldWords({ ...held, renewal_held_at: null }, false)).toBeNull();
  });
});

describe("an admin plan change while a chargeback is open", () => {
  it("passes on why it was refused", async () => {
    stripe.changeRenewalPlan.mockResolvedValue({
      ok: false,
      reason: "not-active",
      message: "This account has a chargeback open.",
    });
    const db = seed({ plan: "yearly", metadata: {}, current_period_end: "2098-01-01T00:00:00Z" });
    expect(await setMemberRenewalPlan(db.client, change, "monthly")).toMatchObject({
      ok: false,
      error: "This account has a chargeback open.",
    });
  });
});

it("turning off a held monthly kept for a season ends it at once", async () => {
  const db = seed({ cancel_at_period_end: true, renewal_held_at: "2027-01-02T00:00:00Z" });
  expect(await setMemberRenewal(db.client, change, false)).toMatchObject({ ok: true });
  expect(stripe.cancelRenewal).toHaveBeenCalledTimes(1);
  expect(stripe.keepRenewalOff).not.toHaveBeenCalled();
});
