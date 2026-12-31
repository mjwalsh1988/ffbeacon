/**
 * Every email about an order, E1 to E14 to the customer and A1 to A8 to the admin.
 *
 * Each `buildX` is pure and returns { subject, html, text }, so the wording is
 * tested without a network call. `renderOrderEmail` is the dispatcher: an order and
 * a template name go in, which is also how the Resend button rebuilds a failed
 * send from what the event recorded.
 *
 * ABSOLUTE RULE: nothing here sets `replyTo`. A customer message takes the default
 * in lib/email/send.ts, michael@ffbeacon.com. Admin notices are sent by
 * lib/commerce/notify.ts, the one sender allowed to set it, so a reply reaches the
 * customer. lib/email/reply-to-guard.test.ts holds that line.
 *
 * Every timestamp is Eastern with its zone, every subject carries the order number,
 * and the preheader says the useful thing rather than repeating the subject.
 */

import {
  buildBrandedEmail,
  emailButton,
  emailHeading,
  emailParagraph,
  emailQuoteCard,
  emailStepList,
  emailSubheading,
  esc,
  EMAIL_SITE_URL,
  EMAIL_COLORS,
} from "./layout";
import { formatEastern, formatEasternDate } from "@/lib/datetime";
import {
  REFUND_POLICY_SENTENCE,
  SELLER_EMAIL,
  SELLER_NAME,
  formatMoney,
} from "@/lib/commerce/constants";
import {
  accessWindowWords,
  lastCoveredInstant,
  laterStartDay,
  laterStartSentence,
  membershipPlanName,
  membershipPriceLines,
  orderSubjectLabel,
  orderSubjectLine,
  renewalSentence,
  reorderPlace,
  withinDays,
} from "@/lib/commerce/describe";
import { PAY_HANDLE_DISPLAY, manualPayUrl } from "@/lib/commerce/pay-links";
import { blocksToText, parseRichText, type Block } from "@/lib/commerce/rich-text";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "@/lib/membership/default-settings";
import { includesFreeReview } from "@/lib/membership/perks";
import type { MembershipContext, MembershipPlan } from "@/lib/membership/types";
import {
  isMembershipContext,
  isTradeReviewContext,
  isTradeReviewIntake,
  type Order,
  type PaymentMethod,
} from "@/lib/commerce/types";

export type BuiltEmail = { subject: string; html: string; text: string };

export type OrderEmailTemplate =
  | "E1"
  | "E2"
  | "E3"
  | "E4"
  | "E5"
  | "E6"
  | "E7"
  | "E8"
  | "E9"
  | "E10"
  | "E11"
  | "E12"
  | "E13"
  | "E14";

/** What a template needs beyond the order. Stored on the event, so plain values only. */
export type OrderEmailExtra = {
  note?: string;
  toStatus?: string;
  firstSection?: string;
  failure?: "not-found" | "card";
  refundDeltaCents?: number;
  refundTotalCents?: number;
  refundedAtIso?: string;
  subject?: string;
  body?: string;
  /** E14: the included review code. */
  code?: string;
  codeExpiresAt?: string;
  reviewName?: string;
};

/** Settings read when the email is built, so a resend states today's. Never stored. */
export type OrderEmailSettings = {
  /** Membership setting: the longest a PayPal or Venmo payment waits for us. */
  manualActivationHours: number;
};

const DELIVERY_CLIP = 1200;
const MEMBERSHIP_URL = `${EMAIL_SITE_URL}/my-beacon/membership`;

/**
 * The shared refund sentence without its last clause, which is about work not
 * started yet and has no meaning for a membership.
 */
const MEMBERSHIP_REFUND_SENTENCE =
  "All sales are final. We consider refund requests case by case.";

function orderUrl(orderId: string): string {
  return `${EMAIL_SITE_URL}/my-beacon/orders/${orderId}`;
}

function methodWord(method: PaymentMethod): string {
  switch (method) {
    case "stripe":
      return "Stripe";
    case "paypal":
      return "PayPal";
    case "venmo":
      return "Venmo";
    case "complimentary":
      return "No payment needed";
  }
}

function manualWord(method: PaymentMethod): "PayPal" | "Venmo" {
  return method === "venmo" ? "Venmo" : "PayPal";
}

/** "Night Owls in The League", or the trade. */
function teamLine(order: Order): string {
  return orderSubjectLine(order.context);
}

/** "Your Premium Review for Night Owls in The League", or "Your Trade Review of A for B". */
function reviewOf(order: Order): string {
  const joiner = isTradeReviewContext(order.context) ? "of" : "for";
  return `${order.product_snapshot.name} ${joiner} ${teamLine(order)}`;
}

type MembershipOrder = Order & { context: MembershipContext };

function isMembershipOrder(order: Order): order is MembershipOrder {
  return isMembershipContext(order.context);
}

const PLAN_PERIOD: Record<MembershipPlan, string> = {
  monthly: "one month",
  season: "one season",
  yearly: "one year",
};

/** What a PayPal or Venmo payment buys, said before the money is sent. */
function manualMembershipNote(order: MembershipOrder, hours: number): string {
  const wait = `up to ${hours} ${hours === 1 ? "hour" : "hours"}`;
  const later = laterStartSentence(order);
  const activation = later
    ? `We confirm these payments by hand, which can take ${wait}. ${later}`
    : `We confirm these payments by hand, so activation can take ${wait}.`;
  return `This is a one-time payment for ${PLAN_PERIOD[order.context.plan]} of Beacon Plus. It does not renew on its own. ${activation}`;
}

/** What a membership email says about the next charge. The same sentences in both parts. */
function renewalLines(context: MembershipContext): { sentences: string[]; cancels: boolean } {
  const { autoRenew, renewsAt, windowEndsAt } = context;
  const renews = autoRenew && renewsAt !== null && !context.insideSeasonPass && !context.accessWaiting;
  // A season pass is charged again when the next season starts, months after it ends.
  const gap =
    renews &&
    context.plan === "season" &&
    windowEndsAt !== null &&
    Date.parse(renewsAt) > Date.parse(windowEndsAt);
  return {
    sentences: [
      renewalSentence(context),
      ...(gap
        ? [
            `Your season pass access ends ${formatEasternDate(lastCoveredInstant(windowEndsAt))}. It starts again ${formatEasternDate(renewsAt)}, when the pass renews.`,
          ]
        : []),
    ],
    cancels: renews,
  };
}

/** How to stop a renewal, for the receipt of anything that renews. */
const CANCEL_HTML = emailParagraph(
  `To cancel, open <a href="${esc(MEMBERSHIP_URL)}" target="_blank" style="color:${EMAIL_COLORS.link};font-weight:bold;text-decoration:underline;">your membership page in My Beacon</a>.`,
);
const CANCEL_TEXT = `To cancel, open your membership page in My Beacon: ${MEMBERSHIP_URL}`;

/** The plan and the dates it covers, as rows. A window not set yet has no row. */
function membershipRows(context: MembershipContext): Array<{ label: string; value: string }> {
  const access = context.accessWaiting
    ? "Not started yet"
    : accessWindowWords(context.windowStartsAt, context.windowEndsAt);
  return [
    { label: "Membership", value: membershipPlanName(context.plan) },
    ...(access ? [{ label: "Access", value: access }] : []),
  ];
}

/** What was sold, for an admin notice. The plan alone: its dates move until it is paid. */
function soldLine(order: Order): string {
  if (isMembershipOrder(order)) return membershipPlanName(order.context.plan);
  return `${order.product_snapshot.name}, ${teamLine(order)}`;
}

/** What the customer told us, in one line for an admin notice. A membership asks nothing. */
function intakeLine(order: Order): string | null {
  if (order.intake.kind === "membership") return null;
  if (isTradeReviewIntake(order.intake)) return `Notes: ${order.intake.notes || "None given."}`;
  return `Questions: ${order.intake.questions || "None given."}`;
}

/** Blocks to table-safe HTML. Every string goes through `esc`; nothing passes through. */
export function blocksToEmailHtml(blocks: Block[]): string {
  return blocks
    .map((b) => {
      switch (b.kind) {
        case "heading":
          return emailSubheading(b.text);
        case "paragraph":
          return emailParagraph(esc(b.text));
        case "link":
          return emailParagraph(`<a href="${esc(b.href)}">${esc(b.href)}</a>`);
        case "bullets":
        case "numbered": {
          const tag = b.kind === "bullets" ? "ul" : "ol";
          const items = b.items
            .map(
              (item) =>
                `<li style="margin:6px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:${EMAIL_COLORS.ink};">${esc(item)}</li>`,
            )
            .join("");
          return `<${tag} style="margin:14px 0 0;padding-left:22px;">${items}</${tag}>`;
        }
      }
    })
    .join("");
}

function wrap(
  subject: string,
  preheader: string,
  innerHtml: string,
  textBody: string,
): BuiltEmail {
  const { html, text } = buildBrandedEmail({ title: subject, preheader, innerHtml, textBody });
  return { subject, html, text };
}

function button(order: Order, label = "Open your order"): { html: string; text: string } {
  const url = orderUrl(order.id);
  return { html: emailButton(label, url), text: `${label}: ${url}` };
}

/** The amount rows of a receipt, with the code lines when one applied. */
function amountRows(order: Order): Array<{ label: string; value: string }> {
  const rows = [{ label: "Amount", value: formatMoney(order.amount_cents) }];
  if (order.coupon_code && order.discount_cents > 0) {
    rows.push({
      label: "Code",
      value: `${order.coupon_code}: ${formatMoney(order.discount_cents)} off`,
    });
    rows.push({ label: "List price", value: formatMoney(order.list_price_cents) });
  }
  return rows;
}

/** The receipt of a membership: the plan, its price line by line, and its dates. */
function buildMembershipReceipt(order: MembershipOrder, kind: "E1" | "E3"): BuiltEmail {
  const context = order.context;
  const plan = membershipPlanName(context.plan);
  const free = order.amount_cents === 0;
  const subject =
    kind === "E3"
      ? `Order ${order.order_number}: payment confirmed`
      : context.insideSeasonPass
        ? `Order ${order.order_number}: you were charged for ${plan}`
        : context.renewal
          ? `Order ${order.order_number}: your ${plan} membership has renewed`
          : free && !context.accessWaiting
            ? `Order ${order.order_number}: your ${plan} membership is confirmed`
            : free
              ? `Order ${order.order_number}: we have your ${plan} order`
              : `Order ${order.order_number}: your ${plan} membership is paid for`;
  // The charge gave nothing, and renewalSentence says why and what happens next.
  const heading = context.insideSeasonPass
    ? "You were charged for monthly."
    : context.renewal
      ? "Thank you. Your membership has renewed."
      : "Thank you. We have your order.";
  const rows = [
    { label: "Order", value: order.order_number },
    ...membershipRows(context),
    ...membershipPriceLines(order),
    { label: "Paid", value: formatEastern(order.paid_at) },
    { label: "Payment", value: methodWord(order.payment_method) },
    { label: "Sold by", value: `${SELLER_NAME}, ${SELLER_EMAIL}` },
  ];
  const { sentences, cancels } = renewalLines(context);
  const renewal =
    kind === "E3"
      ? [`This was a one-time payment for ${PLAN_PERIOD[context.plan]} of Beacon Plus. ${renewalSentence(context)}`]
      : sentences;
  const howToCancel = cancels && kind === "E1";
  const lines = [
    "Keep this email as your receipt.",
    ...(free ? [] : [`${MEMBERSHIP_REFUND_SENTENCE} Reply to this email and quote the order number.`]),
  ];
  const cta = button(order);
  const innerHtml = [
    emailHeading(heading),
    emailQuoteCard(rows),
    ...renewal.map((line) => emailParagraph(esc(line))),
    howToCancel ? CANCEL_HTML : "",
    ...lines.map((line) => emailParagraph(esc(line))),
    cta.html,
  ].join("");
  const text = [
    heading,
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
    "",
    ...[...renewal, ...(howToCancel ? [CANCEL_TEXT] : []), ...lines].flatMap((line) => [line, ""]),
    cta.text,
  ].join("\n");
  return wrap(subject, `${plan}. ${renewalSentence(context)}`, innerHtml, text);
}

function buildReceipt(order: Order, kind: "E1" | "E3"): BuiltEmail {
  if (isMembershipOrder(order)) return buildMembershipReceipt(order, kind);
  const free = order.amount_cents === 0;
  const name = order.product_snapshot.name;
  const subject =
    kind === "E3"
      ? `Order ${order.order_number}: payment confirmed`
      : free
        ? `Order ${order.order_number}: your ${name} is on its way`
        : `Order ${order.order_number}: your ${name} is paid for`;

  const rows = [
    { label: "Order", value: order.order_number },
    { label: "Review", value: name },
    { label: orderSubjectLabel(order.context), value: teamLine(order) },
    ...amountRows(order),
    { label: "Paid", value: formatEastern(order.paid_at) },
    { label: "Payment", value: methodWord(order.payment_method) },
    { label: "Sold by", value: `${SELLER_NAME}, ${SELLER_EMAIL}` },
  ];
  const within = `Expect it in your My Beacon portal ${withinDays(order.product_snapshot.turnaround_days)}, and an email the moment it lands.`;
  const promise = isTradeReviewContext(order.context)
    ? `We write every review by hand, against the trade exactly as Signal Check priced it and whatever you told us about your league. ${within}`
    : `We write every review by hand, against your Game Plan and your league's own numbers. ${within}`;
  const refund = free
    ? null
    : `${REFUND_POLICY_SENTENCE} Reply to this email and quote the order number.`;
  const cta = button(order);

  const innerHtml = [
    emailHeading("Thank you. We have your order."),
    emailQuoteCard(rows),
    emailParagraph(esc(promise)),
    emailParagraph("Keep this email as your receipt."),
    refund ? emailParagraph(esc(refund)) : "",
    cta.html,
  ].join("");

  const text = [
    "Thank you. We have your order.",
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
    "",
    promise,
    "",
    "Keep this email as your receipt.",
    ...(refund ? ["", refund] : []),
    "",
    cta.text,
  ].join("\n");

  return wrap(subject, `Your receipt for order ${order.order_number}, and when to expect the review.`, innerHtml, text);
}

function paySteps(order: Order): {
  word: "PayPal" | "Venmo";
  html: string;
  lines: string[];
} {
  const word = manualWord(order.payment_method);
  const method = order.payment_method === "venmo" ? "venmo" : "paypal";
  const url = manualPayUrl(method, order.amount_cents, order.order_number);
  const amount = formatMoney(order.amount_cents);
  const html = emailStepList([
    {
      title: `Open ${word}`,
      body: `Pay ${esc(PAY_HANDLE_DISPLAY)} on ${esc(word)}.`,
      linkLabel: `Open ${word}`,
      href: url,
    },
    {
      title: "Send the exact amount",
      body: `Send ${esc(amount)} with ${esc(order.order_number)} in the note.`,
      linkLabel: "Open your order",
      href: orderUrl(order.id),
    },
    {
      title: "Tell us you sent it",
      body: "Come back to your order and press I sent the payment.",
      linkLabel: "Open your order",
      href: orderUrl(order.id),
    },
  ]);
  const lines = [
    `1. Open ${word}: ${url}`,
    `2. Send ${amount} with ${order.order_number} in the note`,
    `3. Come back and press "I sent the payment": ${orderUrl(order.id)}`,
  ];
  return { word, html, lines };
}

function buildAwaitingManual(order: Order, hours: number): BuiltEmail {
  const steps = paySteps(order);
  const subject = `Order ${order.order_number}: how to finish paying with ${steps.word}`;
  const rows = [
    { label: "Order", value: order.order_number },
    ...(isMembershipOrder(order)
      ? [{ label: "Membership", value: membershipPlanName(order.context.plan) }]
      : []),
    { label: "Amount", value: formatMoney(order.amount_cents) },
    { label: "Pay to", value: `${PAY_HANDLE_DISPLAY} on ${steps.word}` },
    { label: "Put in the note", value: order.order_number },
  ];
  // The hold is the order's own expiry, which the admin can set, not a fixed week.
  const held = order.expires_at
    ? `The order is held until ${formatEasternDate(order.expires_at)}.`
    : "The order is held for a limited time.";
  const closing = isMembershipOrder(order)
    ? `${manualMembershipNote(order, hours)} ${held}`
    : `We confirm these by hand, usually within a day. ${held}`;
  const cta = button(order);
  const innerHtml = [
    emailHeading("One step left."),
    emailQuoteCard(rows),
    steps.html,
    emailParagraph(esc(closing)),
    cta.html,
  ].join("");
  const text = [
    "One step left.",
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
    "",
    ...steps.lines,
    "",
    closing,
    "",
    cta.text,
  ].join("\n");
  return wrap(subject, `Send ${formatMoney(order.amount_cents)} with ${order.order_number} in the note.`, innerHtml, text);
}

function buildStatusUpdate(order: Order, extra: OrderEmailExtra): BuiltEmail {
  const noun = isMembershipOrder(order) ? "membership" : "review";
  const subject =
    extra.toStatus === "in_progress" && noun === "review"
      ? `Order ${order.order_number}: we have started on your review`
      : `Order ${order.order_number}: an update on your ${noun}`;
  const note = extra.note ?? "";
  const cta = button(order);
  const innerHtml = [
    emailHeading(`An update on your ${noun}.`),
    emailQuoteCard([{ label: "From FF Beacon", value: note }]),
    cta.html,
  ].join("");
  return wrap(subject, note.slice(0, 120), innerHtml, [note, "", cta.text].join("\n"));
}

function buildDelivered(order: Order, extra: OrderEmailExtra): BuiltEmail {
  const name = order.product_snapshot.name;
  const subject = `Your ${name} is ready, ${order.order_number}`;
  const intro = `Your ${reviewOf(order)} is finished and waiting for you. Here is how it opens:`;
  const raw = extra.firstSection ?? "";
  const clipped = raw.length > DELIVERY_CLIP;
  const blocks = parseRichText(clipped ? raw.slice(0, DELIVERY_CLIP) : raw);
  // The follow-up question is the Premium team review's; no trade review has one.
  const premium = order.product_snapshot.family !== "trade-review" && order.product_snapshot.tier_rank >= 2;
  const followUp =
    "You have one follow-up question included. Reply to this email within 7 days and we will answer it.";
  const cta = button(order, "Read the full review");

  const innerHtml = [
    emailHeading("Your review is ready."),
    emailParagraph(esc(intro)),
    blocksToEmailHtml(blocks),
    clipped ? emailParagraph("Read the rest in your portal.") : "",
    cta.html,
    premium ? emailParagraph(esc(followUp)) : "",
  ].join("");

  const text = [
    "Your review is ready.",
    "",
    intro,
    "",
    blocksToText(blocks),
    ...(clipped ? ["", "Read the rest in your portal."] : []),
    "",
    cta.text,
    ...(premium ? ["", followUp] : []),
  ].join("\n");

  return wrap(subject, `Your ${name} is in your My Beacon portal.`, innerHtml, text);
}

function buildPaymentReminder(order: Order, hours: number): BuiltEmail {
  const steps = paySteps(order);
  const subject = `Order ${order.order_number} is waiting for your ${steps.word} payment`;
  const note = isMembershipOrder(order) ? manualMembershipNote(order, hours) : null;
  const closing = `If you have changed your mind, there is nothing to do: the order closes on its own on ${formatEasternDate(order.expires_at)}.`;
  const cta = button(order);
  const innerHtml = [
    emailHeading(`Your order is waiting for your ${steps.word} payment.`),
    steps.html,
    note ? emailParagraph(esc(note)) : "",
    emailParagraph(esc(closing)),
    cta.html,
  ].join("");
  const text = [...steps.lines, ...(note ? ["", note] : []), "", closing, "", cta.text].join("\n");
  const preheader = note
    ? `Send ${formatMoney(order.amount_cents)} to start your membership.`
    : `Send ${formatMoney(order.amount_cents)} and the review goes in the queue.`;
  return wrap(subject, preheader, innerHtml, text);
}

function buildPaymentProblem(order: Order, extra: OrderEmailExtra, hours: number): BuiltEmail {
  const card = extra.failure === "card";
  const subject = card
    ? `Order ${order.order_number}: the payment did not go through`
    : `Order ${order.order_number}: we could not find your payment`;
  const heading = card ? "The payment did not go through." : "We could not find your payment.";
  const cta = button(order);
  const manual = order.payment_method === "paypal" || order.payment_method === "venmo";
  const steps = manual ? paySteps(order) : null;
  const again = card ? "You can try again from your order." : null;
  const terms = manual && isMembershipOrder(order) ? manualMembershipNote(order, hours) : null;

  const innerHtml = [
    emailHeading(heading),
    extra.note ? emailQuoteCard([{ label: "From FF Beacon", value: extra.note }]) : "",
    steps?.html ?? "",
    terms ? emailParagraph(esc(terms)) : "",
    again ? emailParagraph(esc(again)) : "",
    cta.html,
  ].join("");
  const text = [
    heading,
    ...(extra.note ? ["", extra.note] : []),
    ...(steps ? ["", ...steps.lines] : []),
    ...(terms ? ["", terms] : []),
    ...(again ? ["", again] : []),
    "",
    cta.text,
  ].join("\n");
  return wrap(subject, "Here is how to finish paying.", innerHtml, text);
}

function buildRefunded(order: Order, extra: OrderEmailExtra): BuiltEmail {
  const delta = extra.refundDeltaCents ?? 0;
  const total = extra.refundTotalCents ?? delta;
  const partial = total < order.amount_cents;
  const subject = partial
    ? `Order ${order.order_number}: a partial refund`
    : `Order ${order.order_number} has been refunded`;
  const rows = [
    { label: "Order", value: order.order_number },
    { label: "Amount refunded", value: formatMoney(delta) },
    ...(total !== delta ? [{ label: "Total refunded", value: formatMoney(total) }] : []),
    { label: "Refunded on", value: formatEastern(extra.refundedAtIso ?? order.refunded_at) },
    { label: "Refunded through", value: methodWord(order.payment_method) },
  ];
  const timing =
    order.payment_method === "stripe"
      ? "Refunds take 5 to 10 business days to show on your statement."
      : null;
  const cta = button(order);
  const innerHtml = [
    emailHeading(partial ? "A partial refund is on its way." : "Your refund is on its way."),
    emailQuoteCard(rows),
    timing ? emailParagraph(esc(timing)) : "",
    cta.html,
  ].join("");
  const text = [
    ...rows.map((r) => `${r.label}: ${r.value}`),
    ...(timing ? ["", timing] : []),
    "",
    cta.text,
  ].join("\n");
  return wrap(subject, `${formatMoney(delta)} back to the way you paid.`, innerHtml, text);
}

function buildCancelled(order: Order, extra: OrderEmailExtra): BuiltEmail {
  const subject = `Order ${order.order_number} was canceled`;
  const note = extra.note ?? "";
  const cta = button(order);
  const innerHtml = [
    emailHeading("Your order was canceled."),
    note ? emailQuoteCard([{ label: "From FF Beacon", value: note }]) : "",
    cta.html,
  ].join("");
  return wrap(subject, "Nothing further will happen on this order.", innerHtml, [note, "", cta.text].join("\n"));
}

function buildExpired(order: Order): BuiltEmail {
  const subject = `Order ${order.order_number} has closed`;
  const noun = isMembershipOrder(order) ? "membership" : "review";
  const body = `We did not see a payment, so this order closed on its own. Nothing was charged. If you still want the ${noun}, start a new order from ${reorderPlace(order.context)} any time.`;
  const cta = button(order);
  const innerHtml = [emailHeading("This order has closed."), emailParagraph(esc(body)), cta.html].join("");
  return wrap(subject, "Nothing was charged.", innerHtml, [body, "", cta.text].join("\n"));
}

function buildFreeForm(order: Order, extra: OrderEmailExtra): BuiltEmail {
  const subject = (extra.subject ?? `Order ${order.order_number}`).slice(0, 160);
  const blocks = parseRichText(extra.body ?? "");
  const cta = button(order);
  const innerHtml = [emailHeading(subject), blocksToEmailHtml(blocks), cta.html].join("");
  return wrap(subject, `About order ${order.order_number}.`, innerHtml, [blocksToText(blocks), "", cta.text].join("\n"));
}

function buildDeliveryUpdated(order: Order, extra: OrderEmailExtra): BuiltEmail {
  const subject = `Order ${order.order_number}: we updated your review`;
  const cta = button(order, "Read the full review");
  const line = "We made a change to your review. The latest version is in your portal.";
  const innerHtml = [
    emailHeading("Your review has been updated."),
    emailParagraph(esc(line)),
    extra.note ? emailQuoteCard([{ label: "From FF Beacon", value: extra.note }]) : "",
    cta.html,
  ].join("");
  return wrap(subject, line, innerHtml, [line, ...(extra.note ? ["", extra.note] : []), "", cta.text].join("\n"));
}

/** E13 for a membership: no due date and nothing to answer. */
function buildComplimentaryMembership(order: MembershipOrder, extra: OrderEmailExtra): BuiltEmail {
  const context = order.context;
  const plan = membershipPlanName(context.plan);
  const free = order.amount_cents === 0;
  const heading = free
    ? "A membership, on the house."
    : context.accessWaiting
      ? "We have set up your order."
      : "Your membership is set up.";
  const rows = [
    { label: "Order", value: order.order_number },
    ...membershipRows(context),
    ...(free ? [{ label: "Amount", value: "$0.00, complimentary" }] : membershipPriceLines(order)),
  ];
  const { sentences, cancels } = renewalLines(context);
  const lines = [...(extra.note ? [extra.note] : []), ...sentences];
  const cta = button(order);
  const innerHtml = [
    emailHeading(heading),
    emailQuoteCard(rows),
    ...lines.map((line) => emailParagraph(esc(line))),
    cancels ? CANCEL_HTML : "",
    cta.html,
  ].join("");
  const text = [
    heading,
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
    "",
    ...[...lines, ...(cancels ? [CANCEL_TEXT] : [])].flatMap((line) => [line, ""]),
    cta.text,
  ].join("\n");
  return wrap(
    `Order ${order.order_number}: we set up a ${plan} membership for you`,
    free ? `${plan}, with no payment needed.` : `${plan}. ${renewalSentence(context)}`,
    innerHtml,
    text,
  );
}

/**
 * E14: the code for the review a membership includes, or one added to it at
 * checkout, sent after the receipt. An added one was paid for, so it is not free.
 */
function buildReviewCode(order: Order, extra: OrderEmailExtra): BuiltEmail {
  const code = extra.code;
  // An email with no code in it is worse than no email, so a caller's mistake is loud.
  if (!code) throw new Error("E14 needs a code");
  const review = extra.reviewName ?? "team review";
  const included = includesFreeReview(order.context as Partial<MembershipContext>);
  const subject = `Order ${order.order_number}: your ${included ? "free " : ""}${review} code`;
  const heading = included ? "Your free team review." : "Your team review code.";
  const intro = included
    ? `Your membership includes one free ${review}, a team review written by hand. This code takes the full price off.`
    : `You added one ${review} to your membership. It is a team review written by hand. This code takes the full price off.`;
  const rows = [
    { label: "Code", value: code },
    { label: "Good for", value: `One ${review}` },
    ...(extra.codeExpiresAt ? [{ label: "Expires", value: formatEastern(extra.codeExpiresAt) }] : []),
  ];
  const lines = [
    `Nothing is ordered yet. You place the review order yourself, whenever you want it${extra.codeExpiresAt ? " before the code expires" : ""}.`,
    "Only your account can use this code, and it works once. Sign in to the account that has the membership.",
    `To use it, open one of your leagues, then open its Game Plan. Choose the ${review} and enter the code at checkout.`,
  ];
  const label = "Open your leagues";
  const url = `${EMAIL_SITE_URL}/my-beacon/sleeper-leagues`;
  const innerHtml = [
    emailHeading(heading),
    emailParagraph(esc(intro)),
    emailQuoteCard(rows),
    ...lines.map((line) => emailParagraph(esc(line))),
    emailButton(label, url),
  ].join("");
  const text = [
    heading,
    "",
    intro,
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
    "",
    ...lines.flatMap((line) => [line, ""]),
    `${label}: ${url}`,
  ].join("\n");
  const preheader = included
    ? `Code ${code}, included with your membership.`
    : `Code ${code}, for the review you added to your membership.`;
  return wrap(subject, preheader, innerHtml, text);
}

function buildComplimentary(order: Order, extra: OrderEmailExtra): BuiltEmail {
  if (isMembershipOrder(order)) return buildComplimentaryMembership(order, extra);
  const name = order.product_snapshot.name;
  const subject = `Order ${order.order_number}: we set up a ${name} for you`;
  const rows = [
    { label: "Order", value: order.order_number },
    { label: "Review", value: name },
    { label: orderSubjectLabel(order.context), value: teamLine(order) },
    { label: "Amount", value: "$0.00, complimentary" },
    { label: "Due by", value: formatEasternDate(order.due_at) },
  ];
  const closing = "If there is anything you want answered, add it on the order page before we start.";
  const cta = button(order);
  const innerHtml = [
    emailHeading("A review, on the house."),
    emailQuoteCard(rows),
    extra.note ? emailParagraph(esc(extra.note)) : "",
    emailParagraph(esc(closing)),
    cta.html,
  ].join("");
  const text = [
    "A review, on the house.",
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
    ...(extra.note ? ["", extra.note] : []),
    "",
    closing,
    "",
    cta.text,
  ].join("\n");
  return wrap(subject, `A ${reviewOf(order)}, with no payment needed.`, innerHtml, text);
}

/**
 * The dispatcher. An order and a template name in, a finished email out. The
 * caller passes the membership settings for a membership order; without them the
 * default hours are stated.
 */
export function renderOrderEmail(
  template: OrderEmailTemplate,
  order: Order,
  extra: OrderEmailExtra = {},
  settings: OrderEmailSettings = DEFAULT_MEMBERSHIP_SETTINGS,
): BuiltEmail {
  const hours = settings.manualActivationHours;
  switch (template) {
    case "E1":
      return buildReceipt(order, "E1");
    case "E2":
      return buildAwaitingManual(order, hours);
    case "E3":
      return buildReceipt(order, "E3");
    case "E4":
      return buildStatusUpdate(order, extra);
    case "E5":
      return buildDelivered(order, extra);
    case "E6":
      return buildPaymentReminder(order, hours);
    case "E7":
      return buildPaymentProblem(order, extra, hours);
    case "E8":
      return buildRefunded(order, extra);
    case "E9":
      return buildCancelled(order, extra);
    case "E10":
      return buildExpired(order);
    case "E11":
      return buildFreeForm(order, extra);
    case "E12":
      return buildDeliveryUpdated(order, extra);
    case "E13":
      return buildComplimentary(order, extra);
    case "E14":
      return buildReviewCode(order, extra);
  }
}

/* -------------------------------------------------------------------------- */
/* Admin notices                                                               */
/* -------------------------------------------------------------------------- */

function adminUrl(orderId: string): string {
  return `${EMAIL_SITE_URL}/admin/orders/${orderId}`;
}

function adminNotice(subject: string, lines: string[], orderId: string): BuiltEmail {
  const url = adminUrl(orderId);
  const innerHtml = [
    emailHeading(subject),
    ...lines.map((line) => emailParagraph(esc(line))),
    emailButton("Open the order", url),
  ].join("");
  return wrap(subject, lines[0] ?? subject, innerHtml, [...lines, "", `Open the order: ${url}`].join("\n"));
}

/** When a payment confirmed by hand starts its access, for the admin. */
function manualStart(order: MembershipOrder): string {
  const starts = laterStartDay(order);
  return starts
    ? `Access starts ${starts}, or when you confirm the payment if that is later.`
    : "Access starts when you confirm the payment.";
}

/** A1. */
export function buildAdminOrderPlaced(order: Order): BuiltEmail {
  return adminNotice(
    `[Orders] ${order.order_number} placed, awaiting ${manualWord(order.payment_method)}`,
    [
      `${soldLine(order)}.`,
      `Amount expected: ${formatMoney(order.amount_cents)}.`,
      ...(isMembershipOrder(order) ? [manualStart(order)] : []),
    ],
    order.id,
  );
}

/** A2. */
export function buildAdminOrderPaid(
  order: Order,
  customer: { displayName: string; email: string | null },
  /** Null when the count could not be read. */
  openChargebacksElsewhere: number | null,
): BuiltEmail {
  const coupon =
    order.coupon_code && order.discount_cents > 0
      ? ` Code ${order.coupon_code}: ${formatMoney(order.discount_cents)} off.`
      : "";
  const intake = intakeLine(order);
  const access = isMembershipOrder(order)
    ? accessWindowWords(order.context.windowStartsAt, order.context.windowEndsAt)
    : "";
  return adminNotice(
    `[Orders] ${order.order_number} ${isMembershipOrder(order) && order.context.renewal ? "renewal paid" : "paid"}: ${soldLine(order)}`,
    [
      `Customer: ${customer.displayName}, ${customer.email ?? "no address on the account"}.`,
      `Amount: ${formatMoney(order.amount_cents)}.${coupon}`,
      ...(isMembershipOrder(order)
        ? order.context.accessWaiting
          ? ["No access was given yet. Open the order to see why."]
          : [...(access ? [`Access: ${access}.`] : []), renewalSentence(order.context)]
        : [`Due by ${formatEastern(order.due_at)}.`]),
      ...(intake ? [intake] : []),
      ...(openChargebacksElsewhere === null
        ? ["Other open chargebacks could not be checked."]
        : openChargebacksElsewhere > 0
          ? [
              `${openChargebacksElsewhere} open chargeback${openChargebacksElsewhere === 1 ? "" : "s"} on another order.`,
            ]
          : []),
    ],
    order.id,
  );
}

/** A3. */
export function buildAdminPaymentReported(order: Order): BuiltEmail {
  return adminNotice(
    `[Orders] ${order.order_number}: customer says ${manualWord(order.payment_method)} was sent`,
    [
      `Reference: ${order.external_payment_reference || "None given."}`,
      `Amount expected: ${formatMoney(order.amount_cents)}.`,
      ...(isMembershipOrder(order) ? [`${soldLine(order)}. ${manualStart(order)}`] : []),
    ],
    order.id,
  );
}

/** The short note when a customer adds questions to a complimentary order. */
export function buildAdminQuestionsAdded(order: Order): BuiltEmail {
  const intake = intakeLine(order);
  // A membership has no questions, so nothing sends this for one.
  if (order.intake.kind === "membership" || !intake) {
    return adminNotice(`[Orders] ${order.order_number}: the order was updated`, [`${soldLine(order)}.`], order.id);
  }
  const lines = isTradeReviewIntake(order.intake)
    ? [intake]
    : [intake, `Off the table: ${order.intake.offLimits || "None given."}`];
  return adminNotice(
    `[Orders] ${order.order_number}: the customer added their questions`,
    lines,
    order.id,
  );
}

/** A4. */
export function buildAdminDuplicatePayment(
  order: Order,
  args: { firstUrl: string; secondUrl: string; amountCents: number },
): BuiltEmail {
  return adminNotice(
    `[Orders] ${order.order_number}: a second payment arrived`,
    [
      `First payment: ${args.firstUrl}`,
      `Second payment: ${args.secondUrl}`,
      `Amount: ${formatMoney(args.amountCents)}.`,
      "Refund the second one in Stripe, then press Mark duplicate refunded on the order.",
    ],
    order.id,
  );
}

/** A5. */
export function buildAdminAmountMismatch(
  order: Order,
  args: { reportedCents: number; currency: string | null; paymentUrl: string | null; sessionId: string },
): BuiltEmail {
  return adminNotice(
    `[Orders] ${order.order_number}: Stripe reported ${formatMoney(args.reportedCents)} for an order of ${formatMoney(order.amount_cents)}`,
    [
      `Expected ${formatMoney(order.amount_cents)} USD; Stripe reported ${formatMoney(args.reportedCents)} ${(args.currency ?? "unknown").toUpperCase()}.`,
      `Session: ${args.sessionId}`,
      ...(args.paymentUrl ? [`Payment: ${args.paymentUrl}`] : []),
      "The order was NOT marked paid. Decide on the order page.",
    ],
    order.id,
  );
}

/** A6. */
export function buildAdminDisputeOpened(
  order: Order,
  args: {
    amountCents: number;
    reason: string | null;
    dueByIso: string | null;
    disputeUrl: string | null;
    fulfillment: string;
    /** It is on the second payment for the order, so nothing the order gave changes. */
    secondPayment?: boolean;
  },
): BuiltEmail {
  const due = args.dueByIso ? `, evidence due ${formatEastern(args.dueByIso)}` : "";
  return adminNotice(
    `[Orders] ${order.order_number}: chargeback opened${due}`,
    [
      `Amount: ${formatMoney(args.amountCents)}.`,
      `Reason code: ${args.reason ?? "not given"}.`,
      ...(args.disputeUrl ? [`In Stripe: ${args.disputeUrl}`] : []),
      ...(args.secondPayment
        ? [
            "It is on the second payment for this order. The first payment and the order have not changed.",
            ...(order.duplicate_resolved_at
              ? []
              : ["The duplicate payment stays flagged on the order until it is refunded or you press Mark duplicate refunded."]),
          ]
        : isMembershipOrder(order)
          ? [
              `${soldLine(order)}. The member's card renewal is stopped until the dispute closes. Losing it ends the access the order paid for and keeps every membership renewal on the account off.`,
            ]
          : [
              `Fulfillment: ${args.fulfillment}.`,
              "Do not deliver until this is resolved unless you choose to.",
            ]),
    ],
    order.id,
  );
}

/** A7. */
export function buildAdminDisputeClosed(
  order: Order,
  args: { outcome: "won" | "lost" | "closed"; recorded: string },
): BuiltEmail {
  return adminNotice(
    `[Orders] ${order.order_number}: chargeback ${args.outcome}`,
    [`Outcome: ${args.outcome}.`, args.recorded],
    order.id,
  );
}

/** A9. Stripe took a refund and could not pay it out. The order is left for the admin. */
export function buildAdminRefundFailed(
  order: Order,
  args: { amountCents: number; reason: string; paymentUrl: string; secondPayment: boolean },
): BuiltEmail {
  return adminNotice(
    `[Orders] ${order.order_number}: a refund of ${formatMoney(args.amountCents)} failed`,
    [
      `Stripe could not return ${formatMoney(args.amountCents)} to the customer. Reason: ${args.reason}.`,
      "The money goes back to your Stripe balance, so the customer does not have it.",
      `In Stripe: ${args.paymentUrl}`,
      args.secondPayment
        ? "It was a refund of the second payment for this order."
        : isMembershipOrder(order)
          ? "The site has not changed the order. If it was refunded in full, the member's access is still off."
          : "The site has not changed the order.",
      "Pay the customer back another way, or decide what to do on the order page.",
    ],
    order.id,
  );
}

/** A8. Sent once when the due date is a day away or less, and once when it has passed. */
export function buildAdminOrderDue(order: Order, late: boolean): BuiltEmail {
  return adminNotice(
    `[Orders] ${order.order_number}: ${late ? "past its due date" : "due in less than a day"}`,
    [
      `${soldLine(order)}.`,
      `${late ? "It was due by" : "Due by"} ${formatEastern(order.due_at)}.`,
      order.fulfillment_status === "in_progress"
        ? "The review is in progress and has not been delivered."
        : "The review has not been started.",
    ],
    order.id,
  );
}
