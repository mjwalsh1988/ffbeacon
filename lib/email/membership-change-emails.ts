/** Emails that confirm a change a member made to their renewal. */

import { formatMoney } from "@/lib/commerce/constants";
import { formatEasternLongDate as day } from "@/lib/datetime";
import {
  buildBrandedEmail,
  emailButton,
  emailParagraph,
  esc,
  EMAIL_SITE_URL,
} from "./layout";
import type { BuiltEmail } from "./order-emails";

const MEMBERSHIP_URL = `${EMAIL_SITE_URL}/my-beacon/membership`;
const LABEL = "View your membership";

/** A window's end is exclusive, so the last day it covers is the instant before. */
export function lastCoveredDay(endsIso: string): string {
  return day(new Date(Date.parse(endsIso) - 1).toISOString());
}

/** What the member has left once nothing will renew. */
export function accessSentence(accessEndsIso: string | null, now: Date): string {
  if (!accessEndsIso) return "You will not be charged again.";
  return Date.parse(accessEndsIso) > now.getTime()
    ? `You have Beacon Plus through ${lastCoveredDay(accessEndsIso)}.`
    : `Your membership ended ${lastCoveredDay(accessEndsIso)}.`;
}

function build(subject: string, paragraphs: string[]): BuiltEmail {
  const { html, text } = buildBrandedEmail({
    title: subject,
    preheader: paragraphs[0],
    innerHtml:
      paragraphs.map((p) => emailParagraph(esc(p))).join("") +
      emailButton(LABEL, MEMBERSHIP_URL),
    textBody: [...paragraphs, `${LABEL}: ${MEMBERSHIP_URL}`].join("\n\n"),
  });
  return { subject, html, text };
}

export function buildRenewalCanceledEmail(
  accessEndsIso: string | null,
  now: Date,
): BuiltEmail {
  return build("Your Beacon Plus renewal is canceled", [
    "Your Beacon Plus renewal is canceled. You will not be charged again.",
    accessSentence(accessEndsIso, now),
  ]);
}

export function buildRenewalResumedEmail(
  renewsIso: string,
  amountCents: number,
): BuiltEmail {
  return build("Your Beacon Plus renewal is back on", [
    `Renewal is on. Your next payment is ${formatMoney(amountCents)} on ${day(renewsIso)}.`,
  ]);
}

export function buildPlanChangeEmail(args: {
  /** The plan as it reads in a sentence, such as "monthly". */
  plan: string;
  effectiveIso: string;
  amountCents: number;
}): BuiltEmail {
  const date = day(args.effectiveIso);
  return build("Your Beacon Plus plan change is scheduled", [
    `Your plan changes to ${args.plan} on ${date}.`,
    `Nothing changes until ${date}. That day you pay ${formatMoney(args.amountCents)} and ${args.plan} starts.`,
  ]);
}
