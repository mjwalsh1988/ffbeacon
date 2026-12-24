/**
 * Emails about a change FF Beacon made to a member's renewal. The member did not
 * press anything, so each one says who made the change, the next charge with its
 * date and amount, and how to cancel.
 */

import { formatMoney } from "@/lib/commerce/constants";
import { formatEasternLongDate as day } from "@/lib/datetime";
import type { AccessOutline } from "@/lib/membership/periods";
import type { WaitingRenewal } from "@/lib/membership/waiting-renewal";
import { buildBrandedEmail, emailButton, emailParagraph, esc, EMAIL_SITE_URL } from "./layout";
import { accessSentence, chargeWords } from "./membership-change-emails";
import type { BuiltEmail } from "./order-emails";

const MEMBERSHIP_URL = `${EMAIL_SITE_URL}/my-beacon/membership`;
const LABEL = "View your membership";
const HOW_TO_CANCEL = `You can cancel at any time. Open ${MEMBERSHIP_URL} and choose Cancel renewal.`;
const QUESTIONS = `If you did not expect this, contact us at ${EMAIL_SITE_URL}/contact.`;
/** After a dispute the member opened, the change is no surprise. */
const DISPUTE_QUESTIONS = `If you have a question, contact us at ${EMAIL_SITE_URL}/contact.`;

type Charge = Pick<WaitingRenewal, "renewsAt" | "amountCents">;

function build(subject: string, sentences: string[], questions = QUESTIONS): BuiltEmail {
  const paragraphs = [...sentences.filter(Boolean), questions];
  const { html, text } = buildBrandedEmail({
    title: subject,
    preheader: paragraphs[0],
    innerHtml:
      paragraphs.map((p) => emailParagraph(esc(p))).join("") + emailButton(LABEL, MEMBERSHIP_URL),
    textBody: [...paragraphs, `${LABEL}: ${MEMBERSHIP_URL}`].join("\n\n"),
  });
  return { subject, html, text };
}

export interface AdminRenewalOff {
  /** What was turned off. */
  off: "renewal" | "monthly" | "season" | "both";
  access: AccessOutline;
  /** The season pass renewal that is still on after this, or null. */
  seasonStillOn: Charge | null;
  /** The season pass renewal was to stop too, and that is not confirmed. */
  seasonUnconfirmed?: boolean;
  /** The monthly renewal that is still on after this, or null. */
  monthlyStillOn: { stopsAt: string | null; charge: Charge | null } | null;
}

const OFF_WORDS: Record<AdminRenewalOff["off"], string> = {
  renewal: "your Beacon Plus renewal",
  monthly: "your monthly Beacon Plus renewal",
  season: "your season pass renewal",
  both: "your monthly and season pass renewals",
};

export function buildAdminRenewalOffEmail(change: AdminRenewalOff, now: Date): BuiltEmail {
  const { off, access, seasonStillOn, seasonUnconfirmed, monthlyStillOn } = change;
  const stillOn: string[] = [];
  if (seasonUnconfirmed) {
    stillOn.push("Your season pass renewal may still be on. Your membership page shows where it stands.");
  } else if (seasonStillOn) {
    stillOn.push(`Your season pass renewal is still on: ${chargeWords(seasonStillOn)}.`);
  }
  if (monthlyStillOn) {
    const { stopsAt, charge } = monthlyStillOn;
    stillOn.push(
      [
        "Your monthly renewal is still on.",
        // The last part month before a season costs less than the full price.
        charge &&
          (stopsAt && charge.amountCents !== null
            ? `Your next charge is at most ${formatMoney(charge.amountCents)} on ${day(charge.renewsAt)}.`
            : `Next, ${chargeWords(charge)}.`),
        stopsAt && `It stops ${day(stopsAt)}.`,
      ]
        .filter(Boolean)
        .join(" "),
    );
  }
  const what = OFF_WORDS[off];
  return build(`We turned off ${what}`, [
    `FF Beacon turned off ${what}.${stillOn.length ? "" : " You will not be charged again."}`,
    ...stillOn,
    accessSentence(access, now),
    stillOn.length ? HOW_TO_CANCEL : "",
  ]);
}

export function buildAdminRenewalOnEmail(charge: {
  renewsAt: string;
  amountCents: number;
  /** Set for monthly that runs only until a season pass starts. */
  stopsAt?: string | null;
  /** It was stopped for a payment dispute that has closed, not by the admin. */
  afterDispute?: boolean;
}): BuiltEmail {
  const { renewsAt, stopsAt } = charge;
  const amount = formatMoney(charge.amountCents);
  let next = `Your next charge is ${amount} on ${day(renewsAt)}. Your membership then renews until you cancel.`;
  if (stopsAt) {
    next =
      Date.parse(renewsAt) < Date.parse(stopsAt)
        ? `Your next charge is on ${day(renewsAt)}, for ${amount} or less. Monthly still stops on ${day(stopsAt)} for your season pass.`
        : `Monthly still stops on ${day(stopsAt)} for your season pass. Nothing more is charged for it.`;
  }
  return build(
    "We turned your Beacon Plus renewal back on",
    [
      charge.afterDispute
        ? "The payment dispute with your bank has closed and your payment stands, so your Beacon Plus renewal is back on."
        : "FF Beacon turned your Beacon Plus renewal back on.",
      next,
      HOW_TO_CANCEL,
    ],
    charge.afterDispute ? DISPUTE_QUESTIONS : QUESTIONS,
  );
}

export function buildAdminPlanChangeEmail(change: {
  /** The plan as it reads in a sentence, such as "monthly". */
  plan: string;
  renewsAt: string;
  amountCents: number;
}): BuiltEmail {
  const date = day(change.renewsAt);
  return build("We changed your Beacon Plus renewal plan", [
    `FF Beacon changed your Beacon Plus renewal to ${change.plan}, starting ${date}.`,
    `You are not charged before ${date}. Your next charge is ${formatMoney(change.amountCents)} on that day.`,
    HOW_TO_CANCEL,
  ]);
}
