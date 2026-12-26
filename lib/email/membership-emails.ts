/** Membership emails about the renewal itself, in the shell the order emails use. */

import {
  buildBrandedEmail,
  emailButton,
  emailParagraph,
  esc,
  EMAIL_SITE_URL,
} from "./layout";
import { ASK_US, CARD_OFF, cardOffRenewalOn, payOtherWay, RENEWAL_HELD, type CardHold } from "@/lib/membership/open-chargebacks";
import { boardsKeptSentence } from "@/lib/membership/copy";
import type { AccessOutline } from "@/lib/membership/periods";
import type { WaitingRenewal } from "@/lib/membership/waiting-renewal";
import { accessSentence, chargeWords, lastCoveredDay } from "./membership-change-emails";
import type { BuiltEmail } from "./order-emails";

const MEMBERSHIP_URL = `${EMAIL_SITE_URL}/my-beacon/membership`;
const PLANS_URL = `${EMAIL_SITE_URL}/plus`;

function build(
  subject: string,
  paragraphs: string[],
  /** Null for an email with nothing to press. */
  label: string | null,
  url: string = MEMBERSHIP_URL,
): BuiltEmail {
  const { html, text } = buildBrandedEmail({
    title: subject,
    preheader: paragraphs[0],
    innerHtml:
      paragraphs.map((p) => emailParagraph(esc(p))).join("") +
      (label ? emailButton(label, url) : ""),
    textBody: [...paragraphs, ...(label ? [`${label}: ${url}`] : [])].join("\n\n"),
  });
  return { subject, html, text };
}

export function buildPaymentFailedEmail(
  /** Null only when there is no access now. */
  accessUntilIso: string | null,
  /**
   * Only "charges" says a new card is charged at once, and only "disputed" that
   * none will be: in "off", "blocked" and "suspended" Stripe can still retry.
   * The "suspended" kinds never mention saving one, which that account cannot do.
   */
  newCard: "charges" | "off" | "blocked" | "disputed" | "suspended" | "suspended-disputed" = "charges",
): BuiltEmail {
  const STOP = "To stop it, cancel your renewal on your membership page.";
  const next = {
    charges:
      "To fix it, check with your bank that the payment can be taken. We will try it again automatically. To use a different payment method, open your membership page and choose Update your payment method. A new payment method is charged for this payment as soon as you save it.",
    off: `Your renewal is off, but this payment can still be tried again, and a new payment method you save can be charged for it. ${STOP}`,
    blocked: `We will not charge a new payment method right away, but this payment can still be tried again with it. ${STOP} ${cardOffRenewalOn(false)}`,
    disputed: `A new payment method will not be charged. ${RENEWAL_HELD}`,
    suspended: `This account is suspended. This payment can still be tried again. You can cancel your renewal on your membership page. ${ASK_US}`,
    "suspended-disputed": `This account is suspended. ${RENEWAL_HELD} ${ASK_US}`,
  }[newCard];
  return build(
    "Your Beacon Plus payment was declined",
    [
      "Your payment was declined when we tried to renew your Beacon Plus membership.",
      accessUntilIso
        ? `Your access continues through ${lastCoveredDay(accessUntilIso)}.`
        : "You do not have Beacon Plus access right now.",
      next,
    ],
    "View your membership",
  );
}

export function buildMembershipEndedEmail(
  access: AccessOutline,
  now: Date,
  /** A season pass renewal that is still to come. */
  season: Pick<WaitingRenewal, "renewsAt" | "amountCents"> | null = null,
  /** Why a card purchase would be refused: an open payment dispute, or a lost one. */
  cardHold: CardHold = null,
  /** "PayPal or Venmo", when a plan can be bought that way now. Empty when not. */
  manualMethods = "",
  /** The free ranking board limit, when it is in force. Null says nothing about boards. */
  boardsFreeLimit: number | null = null,
): BuiltEmail {
  const boardsKept = boardsFreeLimit === null ? [] : [boardsKeptSentence(boardsFreeLimit)];
  // A season pass follows, so the membership goes on and only monthly is over.
  if (season || access.next) {
    return build(
      "Your monthly Beacon Plus renewal has ended",
      [
        "Your monthly renewal has ended. Monthly will not be charged again.",
        accessSentence(access, now),
        ...(season
          ? [
              `Your season pass renewal is still on: ${chargeWords(season)}. You can cancel it on your membership page.`,
            ]
          : []),
      ].filter(Boolean),
      "View your membership",
    );
  }
  const accessEndsIso = access.endsAt;
  const stops = !accessEndsIso
    ? "Your paid access has ended."
    : Date.parse(accessEndsIso) > now.getTime()
      ? `You have access through ${lastCoveredDay(accessEndsIso)}.`
      : `Your paid access ended on ${lastCoveredDay(accessEndsIso)}.`;
  if (cardHold) {
    return build(
      "Your Beacon Plus membership has ended",
      [
        "Your Beacon Plus membership has ended and it will not renew.",
        stops,
        `${cardHold === "lost" ? CARD_OFF : "A payment dispute with your bank is open. You can start a plan by card or bank once it closes."}${payOtherWay(manualMethods)}`,
        ...boardsKept,
      ],
      manualMethods ? "See the plans" : null,
      PLANS_URL,
    );
  }
  return build(
    "Your Beacon Plus membership has ended",
    ["Your Beacon Plus membership has ended and it will not renew.", stops, ...boardsKept],
    "Join again",
    PLANS_URL,
  );
}
