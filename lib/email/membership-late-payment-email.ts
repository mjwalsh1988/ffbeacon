/**
 * The email the admin sends, by hand, when a season pass payment arrived after
 * its season had ended and was applied to the next one. Same shell as the order
 * emails.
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
  startsAt: string;
  /** Exclusive, as stored. */
  endsAt: string;
}): BuiltEmail {
  const subject = `Your Beacon Plus season pass covers the ${args.toSeasonYear} season`;
  const paragraphs = [
    `Your payment for order ${args.orderNumber} arrived after the ${args.fromSeasonYear} season had ended.`,
    `We applied it to the next season. Your access covers the ${args.toSeasonYear} season, ${day(args.startsAt)} through ${day(lastCoveredInstant(args.endsAt))}.`,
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
