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
import { CARD_OFF, payOtherWay } from "@/lib/membership/open-chargebacks";
import { gapWords } from "@/lib/membership/season-switch";
import type { MembershipPlan } from "@/lib/membership/types";
import { lastCoveredDay } from "./membership-change-emails";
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

/**
 * `accessEndsIso` is the first moment without access. `canceledRenewalIso` is
 * the next charge date of a card renewal the member turned off and can still
 * turn back on. A season pass is charged months after its access ends, so
 * turning it back on brings the access back that day and does not extend it.
 * `held` is a renewal the site stopped for a payment dispute, not the member.
 * While a dispute is open (`disputeOpen`) no renewal can be turned back on and no
 * plan bought by card, so neither is advised. `manualMethods` ("PayPal or Venmo")
 * names what can still be used by a member with no renewal; empty when nothing can.
 * `cardBlocked` says the same of an account whose card payments are off for good.
 */
export function buildExpiryReminderEmail(
  accessEndsIso: string,
  canceledRenewalIso: string | null = null,
  {
    held = false,
    disputeOpen = false,
    cardBlocked = false,
    manualMethods = "",
  }: {
    held?: boolean;
    disputeOpen?: boolean;
    cardBlocked?: boolean;
    manualMethods?: string;
  } = {},
): BuiltEmail {
  const last = lastCoveredDay(accessEndsIso);
  const gap =
    canceledRenewalIso !== null &&
    Date.parse(canceledRenewalIso) - Date.parse(accessEndsIso) > 86_400_000;
  if (cardBlocked && !held) {
    return build(`Your Beacon Plus access ends on ${last}`, [
      `The last day of your Beacon Plus access is ${last}. It will not renew on its own.`,
      `${CARD_OFF}${payOtherWay(manualMethods)}`,
    ]);
  }
  if (disputeOpen && !held) {
    return build(`Your Beacon Plus access ends on ${last}`, [
      `The last day of your Beacon Plus access is ${last}. It will not renew on its own.`,
      canceledRenewalIso
        ? "You canceled renewal. It cannot be turned back on while a payment dispute with your bank is open."
        : `You cannot start a plan that renews by card or bank while a payment dispute with your bank is open.${payOtherWay(manualMethods)}`,
    ]);
  }
  const keep = !canceledRenewalIso
    ? "To keep your access, pay for another period, or pay by card or bank so it renews."
    : gap
      ? `You canceled renewal. To start again on ${day(canceledRenewalIso)}, turn renewal back on from your membership page before that day.`
      : "You canceled renewal. To keep your access, turn renewal back on from your membership page before that day.";
  if (held) {
    return build(`Your Beacon Plus access ends on ${last}`, [
      `The last day of your Beacon Plus access is ${last}.`,
      `Renewal is stopped while a payment dispute with your bank is open. If the dispute closes before ${gap ? day(canceledRenewalIso as string) : "then"} and your payment stands, renewal turns back on and we email you.${gap ? ` Your access then starts again on ${day(canceledRenewalIso as string)}.` : ""}`,
    ]);
  }
  return build(`Your Beacon Plus access ends on ${last}`, [
    `The last day of your Beacon Plus access is ${last}. It will not renew on its own.`,
    keep,
  ]);
}

const PLAN_NAME: Record<MembershipPlan, string> = {
  monthly: "monthly membership",
  season: "season pass",
  yearly: "yearly membership",
};

/** A move to a smaller plan that the next charge puts in place. */
export interface ScheduledPlanChange {
  /** The plan the member has now. The new one is the reminder's `plan`. */
  fromPlan: MembershipPlan;
  /** The first moment without the access already paid for. */
  accessEndsIso: string;
}

export interface RenewalReminderArgs {
  /** The plan the next charge pays for. */
  plan: MembershipPlan;
  renewsAtIso: string;
  amountCents: number;
  /**
   * The first moment without the access already paid for. When the charge is
   * later than that, as with a season pass, the email states the days between.
   */
  accessEndsIso?: string | null;
  /** Set when the charge starts a smaller plan: the email then says what changes. */
  scheduledChange?: ScheduledPlanChange | null;
  now?: Date;
}

const isOver = (iso: string, now: Date) => Date.parse(iso) <= now.getTime();

function buildScheduledChangeEmail(
  args: RenewalReminderArgs,
  { fromPlan, accessEndsIso }: ScheduledPlanChange,
): BuiltEmail {
  const date = day(args.renewsAtIso);
  const [from, to] = [PLAN_NAME[fromPlan], PLAN_NAME[args.plan]];
  const over = isOver(accessEndsIso, args.now ?? new Date());
  const gap = gapWords(accessEndsIso, args.renewsAtIso);
  return build(`Your Beacon Plus plan changes on ${date}`, [
    `Your ${from} ${over ? "ended" : "ends"} ${lastCoveredDay(accessEndsIso)}. Your ${to} starts ${date}, and you will be charged ${formatMoney(args.amountCents)} that day.`,
    ...(gap ? [over ? `You have no access until ${date}.` : `You have ${gap}.`] : []),
    over
      ? "To cancel, open your membership page before that day."
      : `To keep your ${from}, or to cancel, open your membership page before that day. You keep the access you have already paid for.`,
  ]);
}

export function buildRenewalReminderEmail(args: RenewalReminderArgs): BuiltEmail {
  if (args.scheduledChange) return buildScheduledChangeEmail(args, args.scheduledChange);
  const date = day(args.renewsAtIso);
  const ends = args.accessEndsIso;
  const gap =
    ends && gapWords(ends, args.renewsAtIso)
      ? `Your access ${isOver(ends, args.now ?? new Date()) ? "ended" : "ends"} ${lastCoveredDay(ends)}. It starts again ${date}, when the ${PLAN_NAME[args.plan]} renews.`
      : null;
  return build(`Your Beacon Plus renews on ${date}`, [
    `Your Beacon Plus ${PLAN_NAME[args.plan]} renews on ${date}. You will be charged ${formatMoney(args.amountCents)}.`,
    ...(gap ? [gap] : []),
    "You do not need to do anything to keep it. To cancel, open your membership page before that day. You keep the access you have already paid for.",
  ]);
}
