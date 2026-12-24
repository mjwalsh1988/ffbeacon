/** Membership emails about the renewal itself, in the shell the order emails use. */

import {
  buildBrandedEmail,
  emailButton,
  emailParagraph,
  esc,
  EMAIL_SITE_URL,
} from "./layout";
import { lastCoveredDay } from "./membership-change-emails";
import type { BuiltEmail } from "./order-emails";

const MEMBERSHIP_URL = `${EMAIL_SITE_URL}/my-beacon/membership`;
const PLANS_URL = `${EMAIL_SITE_URL}/plus`;

function build(
  subject: string,
  paragraphs: string[],
  label: string,
  url: string = MEMBERSHIP_URL,
): BuiltEmail {
  const { html, text } = buildBrandedEmail({
    title: subject,
    preheader: paragraphs[0],
    innerHtml:
      paragraphs.map((p) => emailParagraph(esc(p))).join("") +
      emailButton(label, url),
    textBody: [...paragraphs, `${label}: ${url}`].join("\n\n"),
  });
  return { subject, html, text };
}

export function buildPaymentFailedEmail(
  accessUntilIso: string | null,
): BuiltEmail {
  return build(
    "Your Beacon Plus payment was declined",
    [
      "Your card was declined when we tried to renew your Beacon Plus membership.",
      accessUntilIso
        ? `Your access continues through ${lastCoveredDay(accessUntilIso)}.`
        : "Your access continues for a few more days.",
      "To fix it, check with your bank that the card is valid and can be charged. We will try it again automatically. To use a different card, reply to this email.",
    ],
    "View your membership",
  );
}

export function buildMembershipEndedEmail(
  accessEndsIso: string | null,
  now: Date,
): BuiltEmail {
  const stops = !accessEndsIso
    ? "Your paid access has ended."
    : Date.parse(accessEndsIso) > now.getTime()
      ? `You have access through ${lastCoveredDay(accessEndsIso)}.`
      : `Your paid access ended on ${lastCoveredDay(accessEndsIso)}.`;
  return build(
    "Your Beacon Plus membership has ended",
    ["Your Beacon Plus membership has ended and it will not renew.", stops],
    "Join again",
    PLANS_URL,
  );
}
