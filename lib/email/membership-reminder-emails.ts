/** The reminders before a membership ends or renews, in the shell the order emails use. */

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
const LABEL = "Manage your membership";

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

/** `accessEndsIso` is the first moment without access, so the day before it can be the last. */
export function buildExpiryReminderEmail(accessEndsIso: string): BuiltEmail {
  const last = day(new Date(Date.parse(accessEndsIso) - 1).toISOString());
  return build(`Your Beacon Plus access ends on ${last}`, [
    `The last day of your Beacon Plus access is ${last}. It will not renew on its own.`,
    "To keep your access, pay for another period, or switch to a card so it renews.",
  ]);
}

export function buildRenewalReminderEmail(args: {
  plan: "season" | "yearly";
  renewsAtIso: string;
  amountCents: number;
}): BuiltEmail {
  const date = day(args.renewsAtIso);
  const name = args.plan === "season" ? "season pass" : "yearly membership";
  return build(`Your Beacon Plus renews on ${date}`, [
    `Your Beacon Plus ${name} renews on ${date}. Your card will be charged ${formatMoney(args.amountCents)}.`,
    "You do not need to do anything to keep it. To cancel, open your membership page before that day. You keep the access you have already paid for.",
  ]);
}
