import { describe, expect, it } from "vitest";
import {
  blocksToEmailHtml,
  buildAdminAmountMismatch,
  buildAdminDisputeClosed,
  buildAdminDisputeOpened,
  buildAdminDuplicatePayment,
  buildAdminOrderPaid,
  buildAdminOrderPlaced,
  buildAdminPaymentReported,
  buildAdminQuestionsAdded,
  buildAdminRefundFailed,
  renderOrderEmail,
  type OrderEmailTemplate,
} from "./order-emails";
import { REFUND_POLICY_SENTENCE } from "@/lib/commerce/constants";
import { parseRichText } from "@/lib/commerce/rich-text";
import type { Order } from "@/lib/commerce/types";
import type { MembershipContext } from "@/lib/membership/types";

const ORDER = {
  id: "11111111-1111-4111-8111-111111111111",
  order_number: "FFB-100001",
  user_id: "u1",
  payment_method: "stripe",
  origin: "customer",
  amount_cents: 1995,
  list_price_cents: 1995,
  discount_cents: 0,
  coupon_code: null,
  paid_at: "2026-07-01T16:30:00Z",
  due_at: "2026-07-06T16:30:00Z",
  expires_at: "2026-07-08T16:30:00Z",
  refunded_at: "2026-07-02T16:30:00Z",
  external_payment_reference: "txn 42",
  product_snapshot: { name: "Premium Review", turnaround_days: 5, tier_rank: 2 },
  context: { teamName: "Night Owls", leagueName: "The League" },
  intake: { questions: "Should I sell?", offLimits: "" },
} as unknown as Order;

const manual = (method: "paypal" | "venmo") => ({ ...ORDER, payment_method: method }) as Order;

describe("customer emails", () => {
  it("carries the order number in every subject and ends with the order link", () => {
    const templates: OrderEmailTemplate[] = [
      "E1", "E2", "E3", "E4", "E5", "E6", "E7", "E8", "E9", "E10", "E12", "E13",
    ];
    for (const template of templates) {
      const email = renderOrderEmail(template, manual("venmo"), { note: "A note" });
      expect(email.subject, template).toContain("FFB-100001");
      expect(email.html, template).toContain(`/my-beacon/orders/${ORDER.id}`);
      expect(email.text, template).toContain(`/my-beacon/orders/${ORDER.id}`);
    }
  });

  it("writes the plan's subjects", () => {
    const cases: Array<[OrderEmailTemplate, Order, object, string]> = [
      ["E1", ORDER, {}, "Order FFB-100001: your Premium Review is paid for"],
      ["E2", manual("paypal"), {}, "Order FFB-100001: how to finish paying with PayPal"],
      ["E2", manual("venmo"), {}, "Order FFB-100001: how to finish paying with Venmo"],
      ["E3", manual("venmo"), {}, "Order FFB-100001: payment confirmed"],
      ["E4", ORDER, { toStatus: "in_progress", note: "n" }, "Order FFB-100001: we have started on your review"],
      ["E4", ORDER, { toStatus: "queued", note: "n" }, "Order FFB-100001: an update on your review"],
      ["E5", ORDER, {}, "Your Premium Review is ready, FFB-100001"],
      ["E6", manual("paypal"), {}, "Order FFB-100001 is waiting for your PayPal payment"],
      ["E7", ORDER, { failure: "not-found" }, "Order FFB-100001: we could not find your payment"],
      ["E7", ORDER, { failure: "card" }, "Order FFB-100001: the payment did not go through"],
      ["E8", ORDER, { refundDeltaCents: 1995, refundTotalCents: 1995 }, "Order FFB-100001 has been refunded"],
      ["E8", ORDER, { refundDeltaCents: 500, refundTotalCents: 500 }, "Order FFB-100001: a partial refund"],
      ["E9", ORDER, {}, "Order FFB-100001 was canceled"],
      ["E10", ORDER, {}, "Order FFB-100001 has closed"],
      ["E12", ORDER, {}, "Order FFB-100001: we updated your review"],
      ["E13", ORDER, {}, "Order FFB-100001: we set up a Premium Review for you"],
    ];
    for (const [template, order, extra, subject] of cases) {
      expect(renderOrderEmail(template, order, extra).subject).toBe(subject);
    }
  });

  it("uses the typed subject on a free-form message", () => {
    const email = renderOrderEmail("E11", ORDER, { subject: "A question", body: "Hello" });
    expect(email.subject).toBe("A question");
    expect(email.text).toContain("Hello");
  });

  it("describes a trade review by its trade, in the receipt, the delivery and the admin notice", () => {
    const trade = {
      ...ORDER,
      amount_cents: 395,
      list_price_cents: 395,
      product_snapshot: { name: "Trade Review", turnaround_days: 2, tier_rank: 1, family: "trade-review" },
      context: {
        kind: "trade-review",
        summary: "Josh Allen for Bijan Robinson",
        trade: { formatDisplay: "Dynasty Superflex", sides: [] },
        links: { share: null, calculator: "/tools/trade-calculator" },
      },
      intake: { kind: "trade-review", notes: "@handle in The League" },
    } as unknown as Order;
    const receipt = renderOrderEmail("E1", trade);
    expect(receipt.text).toContain("Trade: Josh Allen for Bijan Robinson");
    expect(receipt.text).toContain("exactly as Signal Check priced it");
    expect(receipt.text).not.toContain("Team Blueprint");
    const delivered = renderOrderEmail("E5", trade, { firstSection: "Take it." });
    expect(delivered.text).toContain("Your Trade Review of Josh Allen for Bijan Robinson is finished");
    expect(delivered.text).not.toContain("one follow-up question");
    expect(renderOrderEmail("E10", trade).text).toContain("start a new order from the trade calculator");
    const paid = buildAdminOrderPaid(trade, { displayName: "Sam", email: "s@example.com" }, 0);
    expect(paid.subject).toBe("[Orders] FFB-100001 paid: Trade Review, Josh Allen for Bijan Robinson");
    expect(paid.text).toContain("Notes: @handle in The League");
  });

  it("prints Eastern time with the zone", () => {
    const email = renderOrderEmail("E1", ORDER);
    expect(email.text).toContain("Jul 1, 2026, 12:30 PM EDT");
  });

  it("names the seller and the refund sentence on a paid receipt, E1 and E3", () => {
    for (const email of [renderOrderEmail("E1", ORDER), renderOrderEmail("E3", manual("venmo"))]) {
      expect(email.text).toContain("FF Beacon, michael@ffbeacon.com");
      expect(email.text).toContain(REFUND_POLICY_SENTENCE);
      expect(email.text).toContain("Keep this email as your receipt.");
    }
  });

  it("drops the refund sentence on a zero total and changes the subject", () => {
    const free = {
      ...ORDER,
      amount_cents: 0,
      discount_cents: 1995,
      coupon_code: "FREEREVIEW",
      payment_method: "complimentary",
    } as Order;
    const email = renderOrderEmail("E1", free);
    expect(email.subject).toBe("Order FFB-100001: your Premium Review is on its way");
    expect(email.text).not.toContain(REFUND_POLICY_SENTENCE);
    expect(email.text).toContain("Amount: $0.00");
    expect(email.text).toContain("FREEREVIEW: $19.95 off");
    expect(email.text).toContain("No payment needed");
  });

  it("prints the code lines on a discounted receipt", () => {
    const coupon = {
      ...ORDER,
      amount_cents: 1596,
      discount_cents: 399,
      coupon_code: "SAVE20",
    } as Order;
    const email = renderOrderEmail("E1", coupon);
    expect(email.text).toContain("SAVE20: $3.99 off");
    expect(email.text).toContain("List price: $19.95");
  });

  it("clips the delivery email at 1200 characters and says so", () => {
    const long = "x".repeat(1500);
    const clipped = renderOrderEmail("E5", ORDER, { firstSection: long });
    expect(clipped.text).toContain("Read the rest in your portal.");
    expect(clipped.text).not.toContain("x".repeat(1201));
    const short = renderOrderEmail("E5", ORDER, { firstSection: "Short and sweet." });
    expect(short.text).not.toContain("Read the rest in your portal.");
  });

  it("offers the follow-up on Premium only", () => {
    expect(renderOrderEmail("E5", ORDER).text).toContain("one follow-up question");
    const basic = {
      ...ORDER,
      product_snapshot: { ...ORDER.product_snapshot, tier_rank: 1 },
    } as Order;
    expect(renderOrderEmail("E5", basic).text).not.toContain("one follow-up question");
  });

  it("gives E13 its heading, the note and the Due by line", () => {
    const email = renderOrderEmail("E13", ORDER, { note: "On me, for the bug report." });
    expect(email.text).toContain("A review, on the house.");
    expect(email.text).toContain("$0.00, complimentary");
    expect(email.text).toContain("On me, for the bug report.");
    expect(email.text).toContain("Due by: Jul 6, 2026");
  });

  it("puts the amount, handle and order number in the manual pay steps", () => {
    const email = renderOrderEmail("E2", manual("venmo"));
    expect(email.text).toContain("Pay to: @mjwalsh1988 on Venmo");
    expect(email.text).toContain("Send $19.95 with FFB-100001 in the note");
    // The hold reads from the order's own expiry, which the admin can change.
    expect(email.text).toMatch(/The order is held until [A-Z][a-z]{2} \d{1,2}, \d{4}\./);
    expect(email.text).not.toContain("7 days");
  });

  it("escapes what a person typed", () => {
    const email = renderOrderEmail("E11", ORDER, {
      subject: "Hi",
      body: "<script>alert(1)</script>",
    });
    expect(email.html).not.toContain("<script>alert");
    expect(email.html).toContain("&lt;script&gt;");
  });
});

describe("blocksToEmailHtml", () => {
  it("renders each block kind", () => {
    const html = blocksToEmailHtml(parseRichText("## Head\n\nPara\n\n- one\n\n1. two\n\nhttps://a.example/x"));
    expect(html).toContain("<h2");
    expect(html).toContain("<ul");
    expect(html).toContain("<ol");
    expect(html).toContain('href="https://a.example/x"');
  });
});

describe("admin notices", () => {
  it("writes the plan's subjects", () => {
    expect(buildAdminOrderPlaced(manual("venmo")).subject).toBe(
      "[Orders] FFB-100001 placed, awaiting Venmo",
    );
    expect(
      buildAdminOrderPaid(ORDER, { displayName: "Ace", email: "a@example.com" }, 0).subject,
    ).toBe("[Orders] FFB-100001 paid: Premium Review, Night Owls in The League");
    expect(buildAdminPaymentReported(manual("venmo")).subject).toBe(
      "[Orders] FFB-100001: customer says Venmo was sent",
    );
    expect(
      buildAdminDuplicatePayment(ORDER, { firstUrl: "u1", secondUrl: "u2", amountCents: 1995 })
        .subject,
    ).toBe("[Orders] FFB-100001: a second payment arrived");
    expect(
      buildAdminAmountMismatch(ORDER, {
        reportedCents: 100,
        currency: "usd",
        paymentUrl: null,
        sessionId: "cs_1",
      }).subject,
    ).toBe("[Orders] FFB-100001: Stripe reported $1.00 for an order of $19.95");
    expect(
      buildAdminDisputeOpened(ORDER, {
        amountCents: 1995,
        reason: "fraudulent",
        dueByIso: "2026-07-20T16:30:00Z",
        disputeUrl: null,
        fulfillment: "queued",
      }).subject,
    ).toBe("[Orders] FFB-100001: chargeback opened, evidence due Jul 20, 2026, 12:30 PM EDT");
    expect(buildAdminDisputeClosed(ORDER, { outcome: "lost", recorded: "r" }).subject).toBe(
      "[Orders] FFB-100001: chargeback lost",
    );
  });

  it("names the other open chargeback on A2 only when true", () => {
    const customer = { displayName: "Ace", email: "a@example.com" };
    expect(buildAdminOrderPaid(ORDER, customer, 1).text).toContain(
      "1 open chargeback on another order.",
    );
    expect(buildAdminOrderPaid(ORDER, customer, 0).text).not.toContain("chargeback");
  });

  it("says the order was not marked paid on A5", () => {
    expect(
      buildAdminAmountMismatch(ORDER, {
        reportedCents: 100,
        currency: "eur",
        paymentUrl: "https://dashboard.stripe.com/payments/pi_1",
        sessionId: "cs_1",
      }).text,
    ).toContain("The order was NOT marked paid.");
  });
});

describe("membership orders", () => {
  const CONTEXT: MembershipContext = {
    kind: "membership",
    plan: "season",
    renewal: false,
    autoRenew: true,
    seasonYear: 2027,
    windowStartsAt: "2027-10-05T16:00:00Z",
    windowEndsAt: "2028-02-01T05:00:00Z",
    listCents: 4499,
    seasonReductionCents: 750,
    reviewAddOnCents: 499,
    couponDiscountCents: 0,
    creditCents: 0,
    includedReview: "basic",
    upgradeFromPlan: null,
    replacesPeriodIds: [],
    renewsAt: "2028-08-01T04:00:00Z",
    renewalCents: 4499,
    summary: "Beacon Plus Season Pass, Oct 5, 2027 through Jan 31, 2028",
  };
  const member = (over: Partial<Order> = {}, context: Partial<MembershipContext> = {}) =>
    ({
      ...ORDER,
      amount_cents: 4248,
      list_price_cents: 4499,
      due_at: null,
      product_snapshot: { name: "Season Pass", turnaround_days: 1, tier_rank: 2, family: "beacon-plus" },
      context: { ...CONTEXT, ...context },
      intake: { kind: "membership", contact: "email" },
      ...over,
    }) as unknown as Order;
  const oneTime = (method: "paypal" | "venmo") =>
    member({ payment_method: method }, { autoRenew: false, renewsAt: null, renewalCents: null });
  const CUSTOMER = { displayName: "Ace", email: "a@example.com" };

  /** Review wording, once the one allowed price line is taken out. */
  const reviewWords = (email: { subject: string; html: string; text: string }) =>
    `${email.subject}\n${email.html}\n${email.text}`
      .replaceAll("Basic Review code", "")
      .match(/review|turnaround|due by|questions|game plan and your league|undefined|not started on/gi);

  it("itemizes the card receipt with the plan, the window and the renewal", () => {
    const email = renderOrderEmail("E1", member());
    expect(email.subject).toBe("Order FFB-100001: your Beacon Plus Season Pass membership is paid for");
    expect(email.text).toContain("Membership: Beacon Plus Season Pass\n");
    expect(email.text).toContain("Access: Oct 5, 2027 through Jan 31, 2028");
    expect(email.text).toContain("Price: $44.99");
    expect(email.text).toContain("Mid-season price: $7.50 off");
    expect(email.text).toContain("Basic Review code: $4.99");
    expect(email.text).toContain("Total: $42.48");
    expect(email.text).toContain("It renews automatically on Aug 1, 2028 for $44.99.");
    expect(email.text).toContain("All sales are final.");
    expect(email.html).toContain("Mid-season price");
  });

  it("says how to cancel on every receipt of something that renews, in both parts", () => {
    const url = "/my-beacon/membership";
    for (const [template, order] of [
      ["E1", member()],
      ["E1", member({}, { renewal: true })],
      ["E1", member({}, { plan: "monthly", seasonYear: null })],
      ["E13", member({ origin: "admin" } as Partial<Order>)],
    ] as const) {
      const email = renderOrderEmail(template, order);
      expect(email.text, template).toMatch(
        /To cancel, open your membership page in My Beacon: https?:\/\/\S+\/my-beacon\/membership\n/,
      );
      expect(email.html, template).toMatch(
        /To cancel, open <a href="https?:\/\/[^"]+\/my-beacon\/membership"[^>]*>your membership page in My Beacon<\/a>\./,
      );
    }
    for (const email of [
      renderOrderEmail("E3", oneTime("paypal")),
      renderOrderEmail("E1", member({}, { autoRenew: false, renewsAt: null })),
      renderOrderEmail("E13", member({ amount_cents: 0 }, { autoRenew: false })),
    ]) {
      for (const body of [email.text, email.html]) {
        expect(body).not.toContain("To cancel");
        expect(body).not.toContain(url);
      }
    }
  });

  it("states the months between a season pass ending and its next charge", () => {
    const email = renderOrderEmail("E1", member());
    for (const body of [email.text, email.html]) {
      expect(body).toContain(
        "Your season pass access ends Jan 31, 2028. It starts again Aug 1, 2028, when the pass renews.",
      );
    }
    // The dates are the order's own, and a pass with no days between says nothing.
    const moved = member({}, { windowEndsAt: "2028-03-01T05:00:00Z", renewsAt: "2028-07-15T04:00:00Z" });
    expect(renderOrderEmail("E1", moved).text).toContain(
      "access ends Feb 29, 2028. It starts again Jul 15, 2028",
    );
    for (const order of [
      member({}, { windowEndsAt: "2028-08-01T04:00:00Z" }),
      member({}, { windowEndsAt: null, windowStartsAt: null }),
      member({}, { autoRenew: false, renewsAt: null }),
    ]) {
      expect(renderOrderEmail("E1", order).text).not.toContain("starts again");
    }
  });

  it("says a renewal renewed", () => {
    const email = renderOrderEmail("E1", member({}, { renewal: true }));
    expect(email.subject).toBe("Order FFB-100001: your Beacon Plus Season Pass membership has renewed");
  });

  it("says a monthly charge inside a season pass is being checked, and claims no renewal", () => {
    const inside = { plan: "monthly", renewal: true, insideSeasonPass: true, windowStartsAt: null, windowEndsAt: null } as const;
    const email = renderOrderEmail("E1", member({}, inside));
    expect(email.subject).toBe("Order FFB-100001: you were charged for Beacon Plus Monthly");
    for (const body of [email.text, email.html]) {
      expect(body).toContain("You were charged for monthly.");
      expect(body).toContain(
        "Your season pass already covers this time. We are checking this charge and will be in touch.",
      );
      expect(body).not.toMatch(/has renewed|It does not renew|It renews|To cancel/);
    }
  });

  it("calls a PayPal or Venmo receipt one-time, with no renewal", () => {
    const email = renderOrderEmail("E3", oneTime("venmo"));
    expect(email.text).toContain("This was a one-time payment for one season of Beacon Plus. It does not renew");
    expect(email.text).not.toContain("renews automatically");
  });

  it("leaves the access row out when the window is not set", () => {
    const email = renderOrderEmail("E1", member({}, { windowStartsAt: null, windowEndsAt: null }));
    expect(email.text).not.toContain("Access:");
  });

  it("sets up a complimentary membership with its dates and the note", () => {
    const email = renderOrderEmail("E13", member({ amount_cents: 0 }, { autoRenew: false }), { note: "On me." });
    expect(email.subject).toBe("Order FFB-100001: we set up a Beacon Plus Season Pass membership for you");
    expect(email.text).toContain("Access: Oct 5, 2027 through Jan 31, 2028");
    expect(email.text).toContain("$0.00, complimentary");
    expect(email.text).toContain("On me.");
  });

  it("warns about one period and the 24 hour wait on every manual payment email", () => {
    for (const template of ["E2", "E6", "E7"] as const) {
      for (const method of ["paypal", "venmo"] as const) {
        const email = renderOrderEmail(template, oneTime(method));
        for (const body of [email.text, email.html]) {
          expect(body, template).toContain("one-time payment for one season");
          expect(body, template).toContain("up to 24 hours");
        }
      }
      expect(renderOrderEmail(template, manual("venmo")).text).not.toContain("Beacon Plus");
    }
    expect(renderOrderEmail("E7", member(), { failure: "card" }).text).not.toContain("one-time");
  });

  it("states the confirmation hours the settings have", () => {
    for (const template of ["E2", "E6", "E7"] as const) {
      const at = (hours: number) =>
        renderOrderEmail(template, oneTime("venmo"), {}, { manualActivationHours: hours });
      expect(at(48).text, template).toContain("up to 48 hours.");
      expect(at(48).html, template).toContain("up to 48 hours.");
      expect(at(48).text, template).not.toContain("24 hours");
      expect(at(1).text, template).toContain("up to 1 hour.");
    }
  });

  it("says when access starts on a manual payment for a membership bought ahead", () => {
    const order = (createdAt: string) =>
      member(
        { payment_method: "venmo", created_at: createdAt },
        { plan: "monthly", autoRenew: false, windowStartsAt: "2027-02-01T05:00:00Z", windowEndsAt: "2027-03-01T05:00:00Z" },
      );
    for (const template of ["E2", "E6", "E7"] as const) {
      const ahead = renderOrderEmail(template, order("2026-12-24T17:00:00Z"));
      for (const body of [ahead.text, ahead.html]) {
        expect(body, template).toContain(
          "This access starts Feb 1, 2027, or when we confirm your payment if that is later.",
        );
        expect(body, template).not.toContain("activation");
      }
      const now = renderOrderEmail(template, order("2027-02-01T05:00:01Z"));
      expect(now.text, template).toContain("so activation can take up to 24 hours.");
      expect(now.text, template).not.toContain("This access starts");
    }
  });

  it("tells the admin when a membership bought ahead starts", () => {
    const order = (createdAt: string) =>
      member({ payment_method: "venmo", created_at: createdAt }, { windowStartsAt: "2027-02-01T05:00:00Z" });
    for (const build of [buildAdminOrderPlaced, buildAdminPaymentReported]) {
      expect(build(order("2026-12-24T17:00:00Z")).text).toContain(
        "Access starts Feb 1, 2027, or when you confirm the payment if that is later.",
      );
      expect(build(order("2027-02-02T17:00:00Z")).text).toContain(
        "Access starts when you confirm the payment.",
      );
    }
  });

  it("says access is waiting, with no dates, when a paid order could not be given it", () => {
    const waiting = { accessWaiting: true };
    for (const email of [
      renderOrderEmail("E1", member({}, waiting)),
      renderOrderEmail("E1", member({ amount_cents: 0 }, waiting)),
      renderOrderEmail("E3", member({ payment_method: "paypal" }, { ...waiting, autoRenew: false })),
      renderOrderEmail("E13", member({}, waiting)),
    ]) {
      for (const body of [email.text, email.html]) {
        expect(body).toContain("Not started yet");
        expect(body).toContain("We are checking this order and will be in touch.");
        expect(body).not.toMatch(/2028|To cancel|It does not renew|It renews|is set up/);
      }
    }
    expect(renderOrderEmail("E1", member({ amount_cents: 0 }, waiting)).subject).not.toContain("confirmed");
    const paid = buildAdminOrderPaid(member({}, waiting), CUSTOMER, 0).text;
    expect(paid).toContain("No access was given yet.");
    expect(paid).not.toContain("Access: ");
  });

  it("dates a card receipt from the program start for a membership bought ahead", () => {
    const { text } = renderOrderEmail(
      "E1",
      member(
        { created_at: "2026-12-24T17:00:00Z", paid_at: "2026-12-24T17:01:00Z" },
        {
          plan: "monthly",
          seasonYear: null,
          windowStartsAt: "2027-02-01T05:00:00Z",
          windowEndsAt: "2027-03-01T05:00:00Z",
          renewsAt: "2027-03-01T05:00:00Z",
          renewalCents: 799,
        },
      ),
    );
    expect(text).toContain("Access: Feb 1, 2027 through Feb 28, 2027");
    expect(text).toContain("It renews automatically on Mar 1, 2027 for $7.99.");
  });

  it("sends an expired order back to the Beacon Plus page", () => {
    expect(renderOrderEmail("E10", member()).text).toContain(
      "If you still want the membership, start a new order from the Beacon Plus page any time.",
    );
  });

  it("has no review wording in any customer email or admin notice", () => {
    const templates = ["E1", "E2", "E3", "E4", "E6", "E7", "E8", "E9", "E10", "E13"] as const;
    for (const template of templates) {
      for (const order of [member(), oneTime("venmo"), member({ amount_cents: 0 })]) {
        const email = renderOrderEmail(template, order, { note: "A note", toStatus: "in_progress" });
        expect(reviewWords(email), template).toBeNull();
      }
    }
    const notices = [
      buildAdminOrderPlaced(oneTime("venmo")),
      buildAdminOrderPaid(member(), CUSTOMER, 0),
      buildAdminPaymentReported(oneTime("paypal")),
      buildAdminQuestionsAdded(member()),
      buildAdminDuplicatePayment(member(), { firstUrl: "u1", secondUrl: "u2", amountCents: 4248 }),
      buildAdminAmountMismatch(member(), { reportedCents: 1, currency: "usd", paymentUrl: null, sessionId: "s" }),
      buildAdminDisputeOpened(member(), {
        amountCents: 4248,
        reason: null,
        dueByIso: null,
        disputeUrl: null,
        fulfillment: "delivered",
      }),
      buildAdminDisputeClosed(member(), { outcome: "won", recorded: "r" }),
    ];
    for (const notice of notices) {
      expect(reviewWords(notice), notice.subject).toBeNull();
      expect(notice.text, notice.subject).not.toContain("deliver");
    }
  });

  it("tells the admin what a chargeback does to the member's renewals", () => {
    const args = { amountCents: 4248, reason: null, dueByIso: null, disputeUrl: null, fulfillment: "delivered" };
    expect(buildAdminDisputeOpened(member(), args).text).toContain(
      "The member's card renewal is stopped until the dispute closes. Losing it ends the access the order paid for and keeps every membership renewal on the account off.",
    );
    expect(buildAdminDisputeOpened(ORDER, args).text).not.toContain("renewal");
  });

  it("says a chargeback on the second payment leaves the order and its renewal alone", () => {
    const args = {
      amountCents: 4248,
      reason: null,
      dueByIso: null,
      disputeUrl: null,
      fulfillment: "delivered",
      secondPayment: true,
    };
    const { text } = buildAdminDisputeOpened(member(), args);
    expect(text).toContain("It is on the second payment for this order.");
    expect(text).toContain("stays flagged");
    expect(text).not.toContain("renewal");
    const settled = member({ duplicate_resolved_at: "2027-10-06T00:00:00Z" });
    expect(buildAdminDisputeOpened(settled, args).text).not.toContain("stays flagged");
  });

  it("tells the admin a refund failed, and what the order still says", () => {
    const args = { amountCents: 4248, reason: "declined", paymentUrl: "u1", secondPayment: false };
    const notice = buildAdminRefundFailed(member(), args);
    expect(notice.subject).toBe("[Orders] FFB-100001: a refund of $42.48 failed");
    expect(notice.text).toContain("Reason: declined.");
    expect(notice.text).toContain("the member's access is still off");
    expect(buildAdminRefundFailed(ORDER, args).text).not.toContain("member");
    expect(buildAdminRefundFailed(ORDER, { ...args, secondPayment: true }).text).toContain(
      "It was a refund of the second payment for this order.",
    );
  });

  it("gives the admin the plan, its access and its renewal on A2", () => {
    const paid = buildAdminOrderPaid(member(), CUSTOMER, 0);
    expect(paid.subject).toBe("[Orders] FFB-100001 paid: Beacon Plus Season Pass");
    expect(paid.text).toContain("Access: Oct 5, 2027 through Jan 31, 2028.");
    expect(paid.text).toContain("It renews automatically on Aug 1, 2028 for $44.99.");
    expect(buildAdminOrderPaid(member({}, { renewal: true }), CUSTOMER, 0).subject).toContain("renewal paid");
  });

  it("calls an added review code paid for, even when the add-on cost nothing", () => {
    for (const cents of [499, 0]) {
      const email = renderOrderEmail("E14", member({}, { reviewAddOnCents: cents, reviewAddOnKind: "basic" }), {
        code: "PLUS-ABC123",
        reviewName: "Basic Review",
      });
      expect(email.subject).toBe("Order FFB-100001: your Basic Review code");
      expect(email.text).toContain("Your team review code.");
      expect(email.text).toContain(
        "You added one Basic Review to your membership. It is a team review written by hand. This code takes the full price off.",
      );
      expect(email.html).toContain("Code PLUS-ABC123, for the review you added to your membership.");
      expect(`${email.subject} ${email.text} ${email.html}`).not.toMatch(/free|includes one|included with/i);
    }
  });

  it("sends the included review code with its rules and where to use it", () => {
    const email = renderOrderEmail("E14", member({}, { reviewAddOnCents: 0 }), {
      code: "PLUS-ABC123",
      codeExpiresAt: "2028-10-05T16:00:00Z",
      reviewName: "Basic Review",
    });
    expect(email.subject).toBe("Order FFB-100001: your free Basic Review code");
    expect(email.text).toContain("Your membership includes one free Basic Review");
    expect(email.text).toContain("Code: PLUS-ABC123");
    expect(email.text).toContain("Expires: Oct 5, 2028, 12:00 PM EDT");
    expect(email.text).toContain("Only your account can use this code");
    // The membership placed no review order, so no delivery time is given.
    for (const body of [email.text, email.html]) {
      expect(body).toContain(
        "Nothing is ordered yet. You place the review order yourself, whenever you want it before the code expires.",
      );
      expect(body).not.toMatch(/within \d+ (hours|days)|expect (it|the review|your review)|on its way|due by/i);
    }
    expect(email.text).toContain("open its Game Plan");
    expect(email.text).toContain("enter the code at checkout");
    expect(email.html).toContain("/my-beacon/sleeper-leagues");
    expect(email.html).toContain("PLUS-ABC123");
  });

  it("refuses to build a code email with no code", () => {
    expect(() => renderOrderEmail("E14", member())).toThrow("E14 needs a code");
  });
});
