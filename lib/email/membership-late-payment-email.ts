/**
 * The email the admin sends, by hand, when a season pass payment was applied to a
 * later season: it was confirmed after its season had ended, or the account
 * already had that season. Same shell as the order emails.
 */

import { lastCoveredInstant } from "@/lib/commerce/describe";
import { formatEasternLongDate as day } from "@/lib/datetime";
import {
  buildBrandedEmail,
  emailButton,
  emailParagraph,
  esc,
  EMAIL_SITE_URL,
} from "./layout";
import type { BuiltEmail } from "./order-emails";

export function buildLatePaymentEmail(args: {
  orderId: string;
  orderNumber: string;
  fromSeasonYear: number;
  toSeasonYear: number;
  /** The account already had the season it paid for. */
  alreadyHeld?: boolean;
  startsAt: string;
  /** Exclusive, as stored. */
  endsAt: string;
}): BuiltEmail {
  const subject = `Your Beacon Plus season pass covers the ${args.toSeasonYear} season`;
  const paragraphs = [
    args.alreadyHeld
      ? `We received your payment for order ${args.orderNumber}. You already had a season pass for the ${args.fromSeasonYear} season.`
      : `Your payment for order ${args.orderNumber} was confirmed after the ${args.fromSeasonYear} season had ended.`,
    `We applied it to ${args.alreadyHeld ? "a later" : "the next"} season. Your access covers the ${args.toSeasonYear} season, ${day(args.startsAt)} through ${day(lastCoveredInstant(args.endsAt))}.`,
    "If you have questions, reply to this email.",
  ];
  const url = `${EMAIL_SITE_URL}/my-beacon/orders/${args.orderId}`;
  const { html, text } = buildBrandedEmail({
    title: subject,
    preheader: paragraphs[1],
    innerHtml:
      paragraphs.map((p) => emailParagraph(esc(p))).join("") + emailButton("View your order", url),
    textBody: [...paragraphs, `View your order: ${url}`].join("\n\n"),
  });
  return { subject, html, text };
}
