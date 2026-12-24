/** Emails that confirm a change a member made to their renewal. */

import { formatMoney } from "@/lib/commerce/constants";
import { formatEasternLongDate as day } from "@/lib/datetime";
import type { AccessOutline } from "@/lib/membership/periods";
import type { CancelScope, WaitingRenewal } from "@/lib/membership/waiting-renewal";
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

/** The access already paid for, with any days without it before a later start. Empty when there is none. */
export function accessSentence(access: AccessOutline, now: Date): string {
  const { endsAt, next } = access;
  const running = endsAt !== null && Date.parse(endsAt) > now.getTime();
  const starts = next && (next.season ? "your season pass starts" : "your next period starts");
  if (running) {
    const through = `You have Beacon Plus through ${lastCoveredDay(endsAt)}.`;
    return next
      ? `${through} Access stops then and comes back on ${day(next.startsAt)}, when ${starts}.`
      : through;
  }
  if (next) return `You have no access right now. It starts on ${day(next.startsAt)}, when ${starts}.`;
  return endsAt ? `Your membership ended ${lastCoveredDay(endsAt)}.` : "";
}

type Charge = Pick<WaitingRenewal, "renewsAt" | "amountCents">;

export const chargeWords = ({ renewsAt, amountCents }: Charge): string =>
  amountCents === null
    ? `your card will be charged on ${day(renewsAt)}`
    : `${formatMoney(amountCents)} will be charged on ${day(renewsAt)}`;

/** The season pass renewal that canceling monthly leaves on. */
export const seasonStillRenews = (season: Charge): string =>
  `You still have a season pass renewal: ${chargeWords(season)}. You canceled monthly only.`;

/** Both were to stop, and the season pass renewal could not be. */
export const seasonNotStopped = (season: Charge): string =>
  `We could not cancel your season pass renewal. It is still on: ${chargeWords(season)}.`;

/** A monthly renewal left on when the season pass renewal alone is canceled. */
export interface MonthlyStillOn {
  /** When it is set to stop, or null when no stop date is set. */
  stopsAt: string | null;
  /** Its next charge, or null when that date is not known. */
  charge: Charge | null;
}

export const monthlyStillRenews = ({ stopsAt, charge }: MonthlyStillOn): string => {
  if (stopsAt) return `Your monthly renewal is still on. It stops ${day(stopsAt)}.`;
  return charge
    ? `Your monthly renewal is still on: ${chargeWords(charge)}.`
    : "Your monthly renewal is still on.";
};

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

/** What a cancel did, for its message and its email. */
export interface CanceledRenewal {
  scope: CancelScope;
  access: AccessOutline;
  /** The season pass renewal that is still on after this, or null. */
  seasonStillOn: Charge | null;
  /** For "season" alone: the monthly renewal that is still on after this, or null. */
  monthlyStillOn?: MonthlyStillOn | null;
}

export function buildRenewalCanceledEmail(canceled: CanceledRenewal, now: Date): BuiltEmail {
  const { scope, seasonStillOn, monthlyStillOn } = canceled;
  const access = accessSentence(canceled.access, now);
  const lines = (...all: string[]) => all.filter(Boolean);
  if (seasonStillOn && scope === "both") {
    return build("Your season pass renewal is still on", [
      "Your monthly renewal is canceled. Monthly will not be charged again.",
      seasonNotStopped(seasonStillOn),
      "To cancel it, open your membership page and cancel the season pass renewal there. You keep the season pass you already paid for.",
      ...lines(access),
    ]);
  }
  if (seasonStillOn) {
    return build(
      "Your monthly Beacon Plus renewal is canceled",
      lines(
        "Your monthly renewal is canceled. Monthly will not be charged again.",
        access,
        seasonStillRenews(seasonStillOn),
        "To cancel both, open your membership page and cancel the season pass renewal too. You keep the season pass you already paid for.",
      ),
    );
  }
  if (scope === "season") {
    return build(
      "Your season pass renewal is canceled",
      lines(
        "Your season pass renewal is canceled. You keep the season pass you already paid for.",
        monthlyStillOn ? monthlyStillRenews(monthlyStillOn) : "You will not be charged again.",
        access,
      ),
    );
  }
  return build(
    scope === "both"
      ? "Your Beacon Plus renewals are canceled"
      : "Your Beacon Plus renewal is canceled",
    lines(
      scope === "both"
        ? "Your monthly renewal and your season pass renewal are canceled. You will not be charged again."
        : "Your Beacon Plus renewal is canceled. You will not be charged again.",
      access,
    ),
  );
}

export function buildRenewalResumedEmail(
  renewsIso: string,
  amountCents: number,
): BuiltEmail {
  return build("Your Beacon Plus renewal is back on", [
    `Renewal is on. Your next payment is ${formatMoney(amountCents)} on ${day(renewsIso)}.`,
  ]);
}

/** A scheduled move to a smaller plan was undone. */
export function buildPlanKeptEmail(args: {
  /** The plan as it reads in a sentence, such as "yearly". */
  plan: string;
  effectiveIso: string;
  amountCents: number;
}): BuiltEmail {
  return build("Your Beacon Plus plan stays the same", [
    `You are keeping ${args.plan}. The scheduled plan change is canceled.`,
    `Nothing was charged today. Your next payment is ${formatMoney(args.amountCents)} on ${day(args.effectiveIso)}.`,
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
    `You are not charged before ${date}. That day you pay ${formatMoney(args.amountCents)} and ${args.plan} starts. Your membership page lists the days your access covers until then.`,
  ]);
}
