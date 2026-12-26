/**
 * What the membership page says, worked out from the account's windows of
 * access, its renewal and the time (docs/beacon-plus-design.md section 6).
 * Pure: every read and every price is made by the caller.
 */

import { formatMoney } from "@/lib/commerce/constants";
import type { Chip } from "@/lib/commerce/transitions";
import { formatEasternLongDate as day } from "@/lib/datetime";
import { lastCoveredDay } from "@/lib/email/membership-change-emails";
import { usedReviewSentence } from "@/lib/membership/credit";
import type { MembershipSettings } from "@/lib/membership/default-settings";
import { firstChargeTooFar } from "@/lib/membership/first-charge";
import { easternSameDayAt } from "@/lib/relays/eastern-time";
import { programStart } from "@/lib/membership/features";
import {
  CARD_OFF,
  cardOffRenewalOn,
  MONTHLY_RENEWAL_HELD,
  payOtherWay,
  RENEWAL_HELD,
  ASK_US,
} from "@/lib/membership/open-chargebacks";
import {
  accessTimeline,
  activePeriod,
  addMonthsEastern,
  effectiveEnd,
  hasAccess,
  heldSeasonYears,
} from "@/lib/membership/periods";
import { seasonAt, seasonWindow } from "@/lib/membership/seasons";
import {
  PLAN_RANK,
  type MembershipPeriod,
  type MembershipPlan,
  type PeriodPlan,
} from "@/lib/membership/types";

export interface MemberSubscription {
  id: string;
  plan: MembershipPlan;
  status: "pending" | "active" | "past_due" | "canceled";
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  renewalAmountCents: number;
  originOrderId: string | null;
  cancelReason: string | null;
  pastDueSince: string | null;
  /** Set while monthly is kept until a season pass starts: the day it stops. */
  stopsAt?: string | null;
  /** The site stopped it for a payment dispute and may turn it back on. */
  held?: boolean;
}

/** A manual payment the reader has started and we have not confirmed. */
export interface WaitingOrder {
  id: string;
  number: string;
  reportedAt: string | null;
  /** The sentence on an access start later than our confirmation, or null. */
  laterStart?: string | null;
}

/** How the order behind a period was paid. */
export interface PaidOrder {
  method: string;
  amountCents: number;
}

export interface MemberInput {
  periods: MembershipPeriod[];
  /** The live renewal, or else the latest canceled one. */
  subscription: MemberSubscription | null;
  waitingOrder: WaitingOrder | null;
  /** By order id. */
  orders: Record<string, PaidOrder>;
  /** When a declined renewal stops giving access; null when not past due. */
  graceEnd: Date | null;
  settings: MembershipSettings;
  now: Date;
  /**
   * A renewal's date has just passed and its payment is not recorded yet, so
   * access is on with no period to show for it (lib/membership/renewing.ts).
   */
  renewing?: boolean;
  /**
   * The season pass's own renewal, still to be set up because monthly runs until
   * the season (lib/membership/waiting-renewal.ts). Canceling monthly leaves it on.
   */
  waitingRenewal?: SeasonRenewal | null;
  /** A suspended account cannot update its card, so it is never told to. */
  suspended?: boolean;
  /** A payment dispute with the member's bank is open, so nothing renews by card. */
  disputeOpen?: boolean;
  /** A lost payment dispute turned card payments off, and no admin has allowed them since. */
  cardBlocked?: boolean;
  /** "PayPal or Venmo", when a plan can be bought that way now. Empty when not. */
  manualMethods?: string;
}

export interface SeasonRenewal {
  renewsAt: string;
  /** Null when the order did not keep the amount. */
  amountCents: number | null;
}

export type MemberKind =
  | "active-renews"
  | "renewing"
  | "active-once"
  | "monthly-until-season"
  | "season-renews"
  | "starts-later"
  | "canceled"
  | "between-seasons"
  | "payment-failed"
  | "manual-waiting"
  | "granted"
  | "ended"
  | "refunded"
  | "never";

export interface MemberState {
  kind: MemberKind;
  hasAccess: boolean;
  tag: Chip | null;
  sentence: string;
  facts: { label: string; value: string }[] | null;
  /** The declined card message, drawn as an alert. */
  alert: string | null;
  /** A second line under the sentence, such as current access during a wait. */
  detail: string | null;
  /** Set when renewal is switched off and can still be turned back on. */
  resume: { sentence: string } | null;
  /** What an open payment dispute means for the renewal. */
  dispute?: string | null;
}

export const PLAN_WORD: Record<PeriodPlan, string> = {
  monthly: "Monthly",
  season: "Season pass",
  yearly: "Yearly",
  comp: "From us",
};

/** The plan inside a sentence or a button. */
export const PLAN_IN_SENTENCE: Record<MembershipPlan, string> = {
  monthly: "monthly",
  season: "the season pass",
  yearly: "yearly",
};

export function isLiveRenewal(sub: MemberSubscription | null): sub is MemberSubscription {
  return sub !== null && sub.status !== "canceled";
}

const unrevoked = (periods: MembershipPeriod[]) => periods.filter((p) => !p.revokedAt);

/** Off for now, and coming back if the payment stands. */
const isHeld = (sub: MemberSubscription | null): boolean =>
  isLiveRenewal(sub) && sub.held === true && sub.cancelAtPeriodEnd && sub.status !== "past_due";

/** Nothing that charges a card may be started or changed now. */
const noCardNow = (input: MemberInput): boolean =>
  input.disputeOpen === true || input.cardBlocked === true;

function disputeSentence(input: MemberInput): string | null {
  const sub = input.subscription;
  // An open dispute has more to say about a renewal it is stopping, so it goes first.
  const stopping = input.disputeOpen && isLiveRenewal(sub) && (isHeld(sub) || !sub.cancelAtPeriodEnd);
  if (input.cardBlocked && !stopping) {
    if (isLiveRenewal(sub)) {
      // Its own plan cannot be bought again while it is there, so no other way to pay
      // is promised.
      if (sub.cancelAtPeriodEnd) return CARD_OFF;
      return cardOffRenewalOn(sub.status !== "past_due" && !sub.stopsAt);
    }
    return `${CARD_OFF}${payOtherWay(input.manualMethods ?? "")}`;
  }
  if (!input.disputeOpen) return null;
  const noCard = `A payment dispute with your bank is open. You cannot start a plan that renews by card or bank until it is closed.${payOtherWay(input.manualMethods ?? "")}`;
  if (!isLiveRenewal(sub)) return noCard;
  if (sub.status === "past_due") {
    const ending = "A payment dispute with your bank is open, so this renewal is being ended and will not come back.";
    return input.suspended ? ending : `${ending} Updating your payment method does not change that.`;
  }
  // With a season pass renewal to come as well, the sentence says which one it means.
  const waiting = !!input.waitingRenewal;
  if (isHeld(sub)) {
    const by = sub.currentPeriodEnd ? ` before ${day(sub.currentPeriodEnd)}` : "";
    return `${waiting ? MONTHLY_RENEWAL_HELD : RENEWAL_HELD} If it closes${by} and your payment stands, ${waiting ? "your monthly renewal" : "renewal"} turns back on and we email you.`;
  }
  if (sub.cancelAtPeriodEnd) {
    // Monthly that stops for a season pass can never be turned back on.
    if (sub.stopsAt) return noCard;
    return "Renewal is off. You cannot turn it back on while a payment dispute with your bank is open.";
  }
  return `A payment dispute with your bank is open, so your ${waiting ? "monthly renewal" : "renewal"} is being stopped. This can take about an hour.`;
}

/** The day a live renewal kept until a season stops, while that is still ahead. */
export function keptUntil(sub: MemberSubscription | null, now: Date): string | null {
  if (!isLiveRenewal(sub) || !sub.stopsAt) return null;
  return Date.parse(sub.stopsAt) > now.getTime() ? sub.stopsAt : null;
}

/**
 * When the season pass that takes over from a kept renewal starts; null when the
 * account no longer holds one, because it was refunded or removed.
 */
export function takeoverStart(periods: MembershipPeriod[], stopsAt: string): string | null {
  const pass = unrevoked(periods)
    .filter((p) => p.plan === "season" && Date.parse(p.endsAt) > Date.parse(stopsAt))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  return pass?.startsAt ?? null;
}

/**
 * The whole days with no access between an access end and the next start, as
 * day words. Null when there are none. Access that ends partway through a day is
 * said to run through that day, so the first day without it is the next one.
 */
function daysWithout(from: Date, to: Date): { first: string; last: string } | null {
  if (from >= to) return null;
  const endsMidDay = day(from.toISOString()) === lastCoveredDay(from.toISOString());
  const first = endsMidDay ? new Date(from.getTime() + 86_400_000) : from;
  return first < to
    ? { first: day(first.toISOString()), last: lastCoveredDay(to.toISOString()) }
    : null;
}

/** The sentence for those days, led by a space; empty when there are none. */
function gapSentence(from: Date | null, to: Date): string {
  const gap = from && daysWithout(from, to);
  if (!gap) return "";
  return gap.first === gap.last
    ? ` You will not have access on ${gap.first}.`
    : ` You will not have access from ${gap.first} through ${gap.last}.`;
}

/** "Your season pass starts August 1, 2027.", for a run of access still to come. */
function runStarts(periods: MembershipPeriod[], startsAt: Date, stays = false): string {
  const season = unrevoked(periods).some(
    (p) => p.plan === "season" && Date.parse(p.startsAt) === startsAt.getTime(),
  );
  return `${season ? "Your season pass" : "Your next period"}${stays ? " stays and" : ""} starts ${day(startsAt.toISOString())}.`;
}

/**
 * What follows the run of access that ends at `from` (the first run unless told
 * otherwise): the days without access and each later start already paid for, up
 * to `until`, the date a renewal takes over. Led by a space; empty when there is
 * nothing to say.
 */
export function accessAhead(
  periods: MembershipPeriod[],
  now: Date,
  options: { until?: Date; from?: Date | null; stays?: boolean } = {},
): string {
  const { until, stays, from = coveredThrough(periods, now) } = options;
  let end = from;
  let text = "";
  for (const run of accessTimeline(periods, now)) {
    if (!end || run.endsAt <= end) continue;
    if (until && run.startsAt >= until) break;
    text += `${gapSentence(end, run.startsAt)} ${runStarts(periods, run.startsAt, stays)}`;
    end = run.endsAt;
  }
  return until ? text + gapSentence(end, until) : text;
}

/** "renews August 1, 2028 for $44.99", for the season pass's own renewal. */
export function seasonRenewalWords({ renewsAt, amountCents }: SeasonRenewal): string {
  return amountCents === null
    ? `renews ${day(renewsAt)}, and you are charged that day`
    : `renews ${day(renewsAt)} for ${formatMoney(amountCents)}`;
}

/** What a kept renewal charges next; null once its last charge has been made. */
function keptCharge(sub: MemberSubscription, stopsAt: string, now: Date): string | null {
  const at = sub.currentPeriodEnd;
  if (!at || Date.parse(at) <= now.getTime() || Date.parse(at) >= Date.parse(stopsAt)) return null;
  // The month the stop date falls inside is billed only up to that day.
  const part = addMonthsEastern(new Date(at), 1).getTime() > Date.parse(stopsAt);
  const amount = formatMoney(sub.renewalAmountCents);
  return `${part ? `Less than ${amount}` : amount} on ${day(at)}`;
}

/** True when a declined charge was for the last, shorter month of a kept renewal. */
function declinedPartMonth(sub: MemberSubscription, now: Date): boolean {
  if (!sub.stopsAt || !sub.currentPeriodEnd) return false;
  const end = new Date(sub.currentPeriodEnd);
  // The date moves on to the end of the declined month once Stripe's update is in.
  const billedTo = end > now ? end : addMonthsEastern(end, 1);
  return billedTo.getTime() >= Date.parse(sub.stopsAt);
}

/** The end of the access running now, or of the first run still to come. */
export function coveredThrough(periods: MembershipPeriod[], now: Date): Date | null {
  return accessTimeline(periods, now)[0]?.endsAt ?? null;
}

/** The period the membership is described by: live, else next, else latest. */
export function describedPeriod(periods: MembershipPeriod[], now: Date): MembershipPeriod | null {
  const live = activePeriod(periods, now);
  if (live) return live;
  const ahead = unrevoked(periods)
    .filter((p) => new Date(p.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  if (ahead[0]) return ahead[0];
  const past = [...periods].sort((a, b) => effectiveEnd(b).getTime() - effectiveEnd(a).getTime());
  return past[0] ?? null;
}

/**
 * A move down changes the renewal at once, so a scheduled one is a renewal
 * naming a smaller plan than the running window was bought on. Returns that
 * window, or null when no move down is pending. The server's undo uses this too.
 * A renewal set to stop for a season pass cannot go back to the bigger plan: it
 * would be charged for a year and stopped partway through.
 */
export function scheduledMoveFrom(
  periods: MembershipPeriod[],
  renewal: Pick<MemberSubscription, "id" | "plan" | "status" | "originOrderId" | "stopsAt">,
  now: Date,
): (MembershipPeriod & { plan: MembershipPlan }) | null {
  const current = activePeriod(periods, now);
  if (renewal.status !== "active" || renewal.stopsAt) return null;
  if (!current || current.plan === "comp") return null;
  const paidByRenewal =
    current.subscriptionId === renewal.id ||
    (current.orderId !== null && current.orderId === renewal.originOrderId);
  if (!paidByRenewal || PLAN_RANK[current.plan] <= PLAN_RANK[renewal.plan]) return null;
  return current as MembershipPeriod & { plan: MembershipPlan };
}

export function paidWithWord(input: MemberInput): string {
  const period = describedPeriod(input.periods, input.now);
  if (period?.plan === "comp") return "Nothing to pay";
  if (isLiveRenewal(input.subscription)) return "Stripe";
  const order = period?.orderId ? input.orders[period.orderId] : undefined;
  if (!order || order.amountCents === 0 || order.method === "complimentary") {
    return "Nothing to pay";
  }
  if (order.method === "paypal") return "PayPal";
  if (order.method === "venmo") return "Venmo";
  return "Stripe";
}

export function memberState(input: MemberInput): MemberState {
  const { periods, subscription: sub, waitingOrder, now, graceEnd } = input;
  const live = isLiveRenewal(sub) ? sub : null;
  const access = hasAccess(periods, now);
  const through = coveredThrough(periods, now);
  const throughWords = through ? lastCoveredDay(through.toISOString()) : null;
  const renewsAt =
    live?.currentPeriodEnd && Date.parse(live.currentPeriodEnd) > now.getTime()
      ? live.currentPeriodEnd
      : null;
  const amount = live ? formatMoney(live.renewalAmountCents) : "";
  const next = unrevoked(periods)
    .filter((p) => new Date(p.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  const described = describedPeriod(periods, now);
  // The plan running now. A renewal can already name the one that comes after it.
  const current = activePeriod(periods, now);
  const plan: PeriodPlan | null =
    current && current.plan !== "comp" ? current.plan : (live?.plan ?? described?.plan ?? null);

  const stopsAt = keptUntil(live, now);

  // A kept renewal cannot be turned back on: it would charge beside the pass.
  const resume =
    live?.cancelAtPeriodEnd &&
    !stopsAt &&
    renewsAt &&
    live.status !== "past_due" &&
    !noCardNow(input)
      ? { sentence: `If you turn renewal back on, you pay ${amount} on ${day(renewsAt)}.` }
      : null;

  const facts = (accessThrough: string | null, payment: string) => [
    { label: "Plan", value: plan ? PLAN_WORD[plan] : "None" },
    { label: "Access through", value: accessThrough ?? "None" },
    { label: "Next payment", value: payment },
    { label: "Paid with", value: paidWithWord(input) },
  ];
  const waiting = input.waitingRenewal ?? null;
  const seasonPayment = waiting
    ? `${waiting.amountCents === null ? "Season pass renewal" : formatMoney(waiting.amountCents)} on ${day(waiting.renewsAt)}`
    : "None";
  const seasonRenews = waiting ? `Your season pass ${seasonRenewalWords(waiting)}.` : null;
  const nextPayment =
    live && !live.cancelAtPeriodEnd && renewsAt ? `${amount} on ${day(renewsAt)}` : seasonPayment;

  const make = (
    kind: MemberKind,
    tag: Chip | null,
    sentence: string,
    extra: Partial<MemberState> = {},
  ): MemberState => ({
    kind,
    hasAccess: access,
    tag,
    sentence,
    facts: facts(throughWords, nextPayment),
    alert: null,
    detail: null,
    resume,
    dispute: disputeSentence(input),
    ...extra,
  });

  if (live?.status === "past_due") {
    const end = graceEnd ? lastCoveredDay(graceEnd.toISOString()) : null;
    const inGrace = graceEnd !== null && now < graceEnd;
    // Other access, such as a grant or the season pass, can outlast the grace days.
    const runs = accessTimeline(periods, now);
    const beyond = graceEnd && runs.find((r) => r.startsAt <= graceEnd && r.endsAt > graceEnd);
    const beyondWords = beyond ? lastCoveredDay(beyond.endsAt.toISOString()) : null;
    const later = graceEnd && !beyond ? runs.find((r) => r.startsAt > graceEnd) : undefined;
    const ending = beyondWords
      ? `your plan stops renewing that day. Your access runs through ${beyondWords}.`
      : `your access ends that day.${later ? ` ${runStarts(periods, later.startsAt)}` : ""}`;
    const part = declinedPartMonth(live, now);
    const failed = part
      ? `We could not charge your payment method for the days up to ${day(live.stopsAt as string)}.`
      : `We could not charge your payment method for ${amount}.`;
    // An open dispute ends the renewal, so a new card would keep nothing.
    const disputed = input.disputeOpen === true;
    // Said only when saving a card really does charge it (lib/membership/stripe.ts).
    const chargesNow =
      !input.suspended &&
      !noCardNow(input) &&
      live.held !== true &&
      !(live.cancelAtPeriodEnd && !live.stopsAt);
    const charge = chargesNow ? "Saving a new payment method charges your overdue renewal right away." : "";
    // The site does not charge here, but the new card still goes on the
    // subscription and Stripe's own retries use it, so neither a charge nor none is
    // promised. An open dispute ends the renewal and has its own words, below.
    const stopped = disputed
      ? null
      : input.cardBlocked
        ? {
            headline: "Card payments are off on this account.",
            why: "We will not charge a new payment method right away, but this payment can still be tried again with it. To stop it, cancel your renewal.",
          }
        : live.held || (live.cancelAtPeriodEnd && !live.stopsAt)
          ? {
              headline: "Your renewal is off.",
              why: "Your renewal is off, but this payment can still be tried again, and a new payment method you save can be charged for it. To stop it, cancel your renewal.",
            }
          : null;
    const until = beyondWords ?? (inGrace ? end : null);
    const stillRuns = [
      until ? `Your access runs through ${until}.` : "",
      later ? runStarts(periods, later.startsAt) : "",
    ];
    const headline = stopped
      ? `Your payment was declined. ${stopped.headline}`
      : end && !input.suspended && !disputed
        ? `Your payment was declined. Update your payment method by ${end} to keep ${beyond ? "your plan renewing" : "Beacon Plus"}.`
        : "Your payment was declined.";
    // A suspended account has no way to save a payment method, so none is mentioned.
    // Cards off already says who to contact, in the paragraph below the alert.
    const contact = input.suspended && !input.cardBlocked ? ASK_US : "";
    const why =
      stopped && input.suspended
        ? "This payment can still be tried again. To stop it, cancel your renewal."
        : stopped?.why;
    const alert = stopped
      ? [failed, why, ...stillRuns, contact]
      : end && !disputed
        ? [failed, charge, `We will try again before ${end}. If it still fails, ${ending}`, contact]
        : [failed, charge, contact];
    return make(
      "payment-failed",
      { word: "Payment failed", tone: "danger" },
      headline,
      {
        hasAccess: access || inGrace,
        alert: alert.filter(Boolean).join(" "),
        facts: facts(
          inGrace ? (beyondWords ?? end) : throughWords,
          part ? "Declined" : `${amount}, declined`,
        ),
      },
    );
  }

  if (input.renewing && live && !access) {
    return make(
      "renewing",
      { word: "Active", tone: "positive" },
      "You have Beacon Plus. Your renewal is being processed.",
      {
        hasAccess: true,
        detail:
          "This usually takes about an hour. There is nothing you need to do, and your new dates will show here when it is done.",
        facts: facts("Being updated", "Being processed"),
      },
    );
  }

  if (waitingOrder) {
    return make(
      "manual-waiting",
      { word: "Waiting for payment", tone: "warning" },
      waitingOrder.reportedAt
        ? `Order ${waitingOrder.number} is waiting for us to confirm your payment.`
        : `Order ${waitingOrder.number} is waiting for your payment.`,
      {
        detail: 
          access && throughWords
            ? `Your current access runs through ${throughWords}.${accessAhead(periods, now)}`
            : null,
      },
    );
  }

  if (access && live && stopsAt) {
    const charge = keptCharge(live, stopsAt, now);
    const passStarts = takeoverStart(periods, stopsAt);
    const takeover = passStarts && day(passStarts);
    const until = charge
      ? `Monthly keeps charging until ${day(stopsAt)}`
      : `Monthly stops ${day(stopsAt)} with nothing more to charge`;
    let rest = charge ? ", then it stops." : ".";
    if (takeover) {
      rest = charge
        ? `, then the season pass you bought takes over. It starts ${takeover}.`
        : `. The season pass you bought takes over when it starts ${takeover}.`;
    }
    return make(
      "monthly-until-season",
      { word: "Active", tone: "positive" },
      `You have Beacon Plus. ${until}${rest}`,
      {
        facts: facts(throughWords, charge ?? seasonPayment),
        detail: takeover
          ? seasonRenews
          : "You no longer have a season pass. Monthly cannot be turned back on, but you can buy any plan again.",
      },
    );
  }

  // Monthly was canceled or has just stopped, and the pass still renews.
  if (waiting && access && throughWords && (!live || live.cancelAtPeriodEnd)) {
    return make(
      "season-renews",
      { word: "Active", tone: "positive" },
      `You have Beacon Plus through ${throughWords}. ${seasonRenews}`,
      {
        detail: accessAhead(periods, now).trim() || null,
        resume: null,
      },
    );
  }

  if (access && throughWords) {
    // A pass bought ahead can start after days without access.
    const detail = accessAhead(periods, now).trim() || null;
    if (live && !live.cancelAtPeriodEnd && renewsAt) {
      // A season pass renews months after its access ends.
      const gap = accessAhead(periods, now, { until: new Date(renewsAt) });
      const renews = `renews ${day(renewsAt)} for ${amount}.`;
      let coming = `It ${renews}`;
      if (scheduledMoveFrom(periods, live, now)) {
        coming = `Your plan changes to ${PLAN_IN_SENTENCE[live.plan]} on ${day(renewsAt)}. You pay ${amount} that day.`;
      } else if (plan !== live.plan) {
        coming = `Your ${live.plan === "season" ? "season pass" : `${live.plan} plan`} ${renews}`;
      }
      return make(
        "active-renews",
        { word: "Active", tone: "positive" },
        `You have Beacon Plus. ${coming}`,
        { detail: gap ? `Your access runs through ${throughWords}.${gap}` : null },
      );
    }
    const turnedOff =
      live?.cancelAtPeriodEnd ||
      (!live && (sub?.cancelReason === "customer" || sub?.cancelReason === "admin"));
    if (turnedOff) {
      return make(
        "canceled",
        { word: "Renewal off", tone: "muted" },
        `You have Beacon Plus through ${throughWords}.${isHeld(live) ? "" : " You will not be charged again."}`,
        { detail },
      );
    }
    const paid = unrevoked(periods).some(
      (p) => p.plan !== "comp" && effectiveEnd(p).getTime() > now.getTime(),
    );
    if (!paid) {
      return make(
        "granted",
        { word: "Active", tone: "positive" },
        `You have Beacon Plus through ${throughWords}, on us.`,
        { detail },
      );
    }
    return make(
      "active-once",
      { word: "Active", tone: "positive" },
      `You have Beacon Plus through ${throughWords}. It does not renew.`,
      { detail },
    );
  }

  if (next) {
    return make(
      "starts-later",
      { word: "Paid", tone: "positive" },
      `Your membership starts ${day(next.startsAt)}.`,
      { detail: seasonRenews },
    );
  }

  if (waiting && !live) {
    return make(
      "between-seasons",
      { word: "Between seasons", tone: "muted" },
      `You do not have access right now. ${seasonRenews}`,
      { facts: facts(null, nextPayment) },
    );
  }

  const hasHeldSeason = unrevoked(periods).some((p) => p.plan === "season");
  if (live?.plan === "season" && !live.cancelAtPeriodEnd && renewsAt && hasHeldSeason) {
    return make(
      "between-seasons",
      { word: "Between seasons", tone: "muted" },
      `Your season pass starts again ${day(renewsAt)}. It renews that day for ${amount}.`,
      { facts: facts(null, nextPayment) },
    );
  }

  // The same wait, for a renewal moved down to a plan that has not begun.
  const lastPaid = unrevoked(periods)
    .filter((p) => p.plan !== "comp")
    .sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))[0];
  if (
    live &&
    !live.cancelAtPeriodEnd &&
    renewsAt &&
    ((live.plan === "monthly" && lastPaid?.plan === "season") ||
      (live.plan === "season" && lastPaid?.plan === "yearly"))
  ) {
    const name = live.plan === "season" ? "Your season pass" : "Monthly";
    return make(
      "between-seasons",
      { word: "Between plans", tone: "muted" },
      `${name} starts ${day(renewsAt)}. You pay ${amount} that day. You do not have access until then.`,
      { facts: facts(null, nextPayment) },
    );
  }

  // A period revoked by an upgrade was replaced, so it says nothing about the end.
  const ended = periods
    .filter((p) => p.revokedReason !== "upgrade")
    .sort((a, b) => effectiveEnd(b).getTime() - effectiveEnd(a).getTime())[0];
  if (!ended) {
    return make("never", null, "You do not have Beacon Plus yet.", { facts: null });
  }
  // A payment returned after its time had run out did not end anything.
  const cutShort = ended.revokedAt !== null && Date.parse(ended.revokedAt) < Date.parse(ended.endsAt);
  if (cutShort && (ended.revokedReason === "refund" || ended.revokedReason === "dispute")) {
    return make(
      "refunded",
      { word: "Ended", tone: "muted" },
      `Your membership ended ${day(ended.revokedAt as string)} because the payment was returned.`,
      { facts: null },
    );
  }
  return make(
    "ended",
    { word: "Ended", tone: "muted" },
    `Your membership ended ${lastCoveredDay(effectiveEnd(ended).toISOString())}.`,
    { facts: null },
  );
}

export interface TimelineItem {
  key: string;
  type: "window" | "gap";
  now: boolean;
  dates: string;
  line: string;
}

const range = (start: Date, end: Date) =>
  `${day(start.toISOString())} through ${lastCoveredDay(end.toISOString())}`;

/**
 * The first season to start on or after the Eastern day of `at`, the rule Stripe
 * is charged by (seasonChargeDate in lib/membership/stripe.ts).
 */
export function seasonStartingFrom(at: Date, settings: MembershipSettings) {
  const from = easternSameDayAt(at, 0);
  let year = at.getUTCFullYear() - 1;
  while (seasonWindow(year, settings).startsAt.getTime() < from) year += 1;
  return seasonWindow(year, settings);
}

type Span = { key: string; start: Date; end: Date; plan: PeriodPlan; line: string; now: boolean };

/** The window a renewal being processed right now will pay for. */
function renewingSpan(input: MemberInput, sub: MemberSubscription, stopsAt: string | null): Span {
  const { periods, settings, now } = input;
  const ends = unrevoked(periods)
    .map((p) => Date.parse(p.endsAt))
    .filter((end) => end <= now.getTime());
  const ended = ends.length > 0 ? new Date(Math.max(...ends)) : now;
  const season = seasonAt(now, settings);
  const seasonStart = seasonWindow(season.year, settings).startsAt;
  // A move from the pass to monthly is charged when the season starts.
  const fromPass = unrevoked(periods).some(
    (p) => p.plan === "season" && Date.parse(p.endsAt) === ended.getTime(),
  );
  let start = ended;
  if ((sub.plan === "season" || fromPass) && season.inSeason && seasonStart > ended) start = seasonStart;
  let end =
    sub.plan === "season"
      ? seasonWindow(season.year, settings).endsAt
      : addMonthsEastern(start, sub.plan === "monthly" ? 1 : 12);
  if (stopsAt && Date.parse(stopsAt) < end.getTime()) end = new Date(stopsAt);
  return {
    key: "renewal",
    start,
    end,
    plan: sub.plan,
    now: true,
    line: `Beacon Plus is on. ${PLAN_WORD[sub.plan]}. Your renewal is being processed.`,
  };
}

export function memberTimeline(input: MemberInput): {
  items: TimelineItem[];
  earlier: TimelineItem[];
} {
  const { periods, subscription: sub, settings, now } = input;
  const spans: Span[] = periods
    .map((p) => ({ p, start: new Date(p.startsAt), end: effectiveEnd(p) }))
    // A revoked window that never began gave no access.
    .filter(({ p, start, end }) => end > start && (!p.revokedAt || start <= now))
    .map(({ p, start, end }) => {
      const current = start <= now && now < end;
      const word = `${PLAN_WORD[p.plan]}.`;
      return {
        key: p.id,
        start,
        end,
        plan: p.plan,
        now: current,
        line: current ? `Beacon Plus is on. ${word}` : start > now ? `Paid. ${word}` : `Ended. ${word}`,
      };
    })
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  const stopsAt = keptUntil(sub, now);
  const underway = input.renewing === true && isLiveRenewal(sub) && !hasAccess(periods, now);
  if (underway) spans.push(renewingSpan(input, sub, stopsAt));

  const past = spans.filter((s) => s.end <= now);
  const shown = spans.filter((s) => s.end > now);
  if (!shown.some((s) => s.now) && past.length > 0) {
    const latest = [...past].sort((a, b) => b.end.getTime() - a.end.getTime())[0];
    past.splice(past.indexOf(latest), 1);
    shown.unshift(latest);
  }

  if (underway) {
    shown.sort((a, b) => a.start.getTime() - b.start.getTime());
  } else if (sub && stopsAt) {
    const charge = keptCharge(sub, stopsAt, now);
    // No check for a later window: the season pass always starts after these months.
    if (charge && sub.status !== "past_due") {
      shown.push({
        key: "renewal",
        start: new Date(sub.currentPeriodEnd as string),
        end: new Date(stopsAt),
        plan: sub.plan,
        now: false,
        line: `Monthly keeps charging until ${day(stopsAt)}. Next charge: ${charge}.`,
      });
    }
    for (const span of shown) {
      if (span.plan === "season" && span.start > now) span.line += " It takes over from monthly.";
    }
    shown.sort((a, b) => a.start.getTime() - b.start.getTime());
  } else if (
    sub &&
    isLiveRenewal(sub) &&
    sub.status !== "past_due" &&
    !sub.cancelAtPeriodEnd &&
    sub.currentPeriodEnd &&
    Date.parse(sub.currentPeriodEnd) > now.getTime()
  ) {
    const at = new Date(sub.currentPeriodEnd);
    const window =
      sub.plan === "season"
        ? seasonStartingFrom(at, settings)
        : { startsAt: at, endsAt: addMonthsEastern(at, sub.plan === "monthly" ? 1 : 12) };
    if (!shown.some((s) => s.start >= window.startsAt)) {
      shown.push({
        key: "renewal",
        start: window.startsAt,
        end: window.endsAt,
        plan: sub.plan,
        now: false,
        line: `Starts when your plan renews. ${formatMoney(sub.renewalAmountCents)} on ${day(sub.currentPeriodEnd)}.`,
      });
    }
  }

  const item = (s: Span): TimelineItem => ({
    key: s.key,
    type: "window",
    now: s.now,
    dates: range(s.start, s.end),
    line: s.line,
  });
  const items: TimelineItem[] = [];
  const hadPass = unrevoked(periods).some(
    (p) => p.plan === "season" && Date.parse(p.startsAt) <= now.getTime(),
  );
  let covered: Date | null = null;
  for (const span of shown) {
    if (covered && span.start > covered) {
      const gap = daysWithout(covered, span.start);
      items.push({
        key: `gap-${span.key}`,
        type: "gap",
        now: covered <= now && now < span.start,
        dates: gap ? `${gap.first} through ${gap.last}` : range(covered, span.start),
        line:
          span.plan === "season"
            ? `No access. Your season pass starts ${hadPass ? "again " : ""}${day(span.start.toISOString())}.`
            : "No access.",
      });
    }
    items.push(item(span));
    if (!covered || span.end > covered) covered = span.end;
  }
  return { items, earlier: past.map(item) };
}

/** What the checkout would sell right now for one plan. */
export interface PlanOffer {
  startsAt: string;
  endsAt: string;
  amountCents: number;
  creditCents: number;
  /** What a used included review took off that credit, and the plan it came with. */
  usedReviewCents?: number;
  upgradeFromPlan?: MembershipPlan | null;
  /** True when the checkout asks what happens to a monthly renewal. */
  asksMonthly?: boolean;
}

export interface ChangeInput extends MemberInput {
  offers: Partial<Record<MembershipPlan, PlanOffer | null>>;
  /** List prices. */
  prices: Partial<Record<MembershipPlan, number>>;
  /** False when sales are off or the account may not buy. */
  canSell: boolean;
  hasUnusedBasicCode: boolean;
  /** What undoing a scheduled move down restores; absent when it cannot be offered. */
  keep?: { amountCents: number; chargeAt: string } | null;
}

export type ChangeControl =
  | { type: "link"; label: string; href: string }
  | {
      type: "confirm";
      /** null cancels the renewal; a plan moves the renewal to it. */
      plan: MembershipPlan | null;
      /** Undoes a scheduled move down, back to the plan paid for now. */
      keep?: boolean;
      /** Which renewal a cancel stops; the live one when it is absent. */
      scope?: "season";
      label: string;
      title: string;
      text: string;
      confirmLabel: string;
      /** A second choice that cancels the live renewal and the season pass's. */
      bothLabel?: string;
      keepLabel: string;
    };

export interface ChangeRow {
  key: string;
  title: string;
  sentence: string;
  control: ChangeControl | null;
}

/** The season pass bought by a monthly member before its season. */
function seasonAheadSentence(input: ChangeInput, year: number): string {
  const { periods, subscription, offers, settings, now } = input;
  const renewing = isLiveRenewal(subscription) && !subscription.cancelAtPeriodEnd;
  const offer = offers.season;
  if (renewing && (offer?.asksMonthly ?? true)) {
    return "You can buy the season pass now and choose there whether monthly stops at the end of the month or runs until the season starts.";
  }
  const starts = offer ? new Date(offer.startsAt) : seasonWindow(year, settings).startsAt;
  const through = coveredThrough(periods, now);
  const ends =
    through && through < starts
      ? `, and your monthly access ends ${lastCoveredDay(through.toISOString())}`
      : "";
  const stops = renewing ? " Your monthly plan is not charged again once you have paid for the pass." : "";
  return `You can buy the season pass now. It starts ${day(starts.toISOString())}${ends}.${stops}`;
}

const checkoutHref = (plan: MembershipPlan) => `/plus/checkout?plan=${plan}`;

export function memberChanges(input: ChangeInput): ChangeRow[] {
  const { periods, subscription, now, settings, offers, prices, canSell, graceEnd } = input;
  const live = isLiveRenewal(subscription) ? subscription : null;
  const rows: ChangeRow[] = [];
  const byHand = noCardNow(input) ? ` Pay with ${input.manualMethods}.` : "";
  const access = hasAccess(periods, now);
  const through = coveredThrough(periods, now);
  const throughWords = through ? lastCoveredDay(through.toISOString()) : null;
  const paidAhead = unrevoked(periods).some((p) => effectiveEnd(p) > now);
  const described = describedPeriod(periods, now);
  const basePlan: PeriodPlan | null = live?.plan ?? (paidAhead ? (described?.plan ?? null) : null);
  const waiting = input.waitingRenewal ?? null;
  if (!basePlan && !waiting) return rows;

  const movedFrom = live ? scheduledMoveFrom(periods, live, now) : null;
  const scheduled = movedFrom !== null;

  if (live && movedFrom && live.currentPeriodEnd && !live.cancelAtPeriodEnd) {
    const kept = PLAN_IN_SENTENCE[movedFrom.plan];
    const { keep } = input;
    rows.push({
      key: "scheduled",
      title: `Changing to ${PLAN_IN_SENTENCE[live.plan]}`,
      sentence: `Your plan changes on ${day(live.currentPeriodEnd)}. You pay ${formatMoney(live.renewalAmountCents)} that day.${accessAhead(periods, now, { until: new Date(live.currentPeriodEnd) })}`,
      control: keep && !noCardNow(input)
        ? {
            type: "confirm",
            plan: movedFrom.plan,
            keep: true,
            label: `Keep ${kept}`,
            title: `Keep ${kept}?`,
            text: `Your renewal goes back to ${kept}. Nothing is charged today. Your next payment is ${formatMoney(keep.amountCents)} on ${day(keep.chargeAt)}.`,
            confirmLabel: `Keep ${kept}`,
            keepLabel: "Go back",
          }
        : null,
    });
  }

  const startWords = (iso: string) => (Date.parse(iso) <= now.getTime() ? "today" : day(iso));
  const payWords = (offer: PlanOffer) => {
    const pay =
      offer.creditCents > 0
        ? `You pay ${formatMoney(offer.amountCents)} after a ${formatMoney(offer.creditCents)} credit for unused time.`
        : `You pay ${formatMoney(offer.amountCents)}.`;
    return [pay, usedReviewSentence(offer)].filter(Boolean).join(" ");
  };

  // A renewal being processed is charged already, so nothing is sold beside it.
  const underway = input.renewing === true && live !== null && !access;
  // Paying by card is off with a dispute open or lost, so another way has to be on.
  const sells =
    canSell &&
    !scheduled &&
    !underway &&
    live?.status !== "past_due" &&
    (!noCardNow(input) || !!input.manualMethods);

  if (sells && !live) {
    const plan = basePlan === "comp" ? null : basePlan;
    const offer = plan ? offers[plan] : null;
    if (plan && offer) {
      rows.push({
        key: "extend",
        title: "Extend your access",
        sentence: `Add time to the end of what you have. Your new days start ${day(offer.startsAt)}.${byHand}`,
        control: { type: "link", label: "Add more time", href: checkoutHref(plan) },
      });
      const paidWith = paidWithWord(input);
      if ((paidWith === "PayPal" || paidWith === "Venmo") && !noCardNow(input)) {
        rows.push({
          key: "card",
          title: "Renew on its own",
          sentence: "Pay by card or bank and your plan renews on its own until you cancel.",
          control: { type: "link", label: "Set up automatic renewal", href: checkoutHref(plan) },
        });
      }
    } else if (basePlan === "comp") {
      rows.push({
        key: "extend",
        title: "Extend your access",
        sentence: `Pick a plan to keep Beacon Plus after this.${byHand}`,
        control: { type: "link", label: "See the plans", href: "/plus" },
      });
    }
  }

  // A yearly plan can still be running beside the smaller renewal that follows it.
  const onYearly = activePeriod(periods, now)?.plan === "yearly";
  if (sells && !onYearly && (basePlan === "monthly" || basePlan === "season") && offers.yearly) {
    const offer = offers.yearly;
    const replaced =
      basePlan === "season" && input.hasUnusedBasicCode
        ? " Your unused Basic Review code is replaced by a Premium Review code."
        : "";
    rows.push({
      key: "yearly",
      title: "Move to yearly",
      sentence: `Starts ${startWords(offer.startsAt)} and runs through ${lastCoveredDay(offer.endsAt)}. ${payWords(offer)} Includes one Premium Review.${replaced}${byHand}`,
      control: { type: "link", label: "Move to yearly", href: checkoutHref("yearly") },
    });
  }

  const stopsAt = keptUntil(live, now);

  // The pass monthly was to run into was refunded, so any plan can be bought.
  if (sells && stopsAt && !takeoverStart(periods, stopsAt)) {
    rows.push({
      key: "plans",
      title: "Choose a plan",
      sentence: `Monthly stops ${day(stopsAt)} and cannot be turned back on. Buy any plan to keep Beacon Plus after that.${byHand}`,
      control: { type: "link", label: "See the plans", href: "/plus" },
    });
  }

  // A kept renewal already has its season pass.
  if (sells && basePlan === "monthly" && !stopsAt) {
    const season = seasonAt(now, settings);
    if (!season.inSeason && now >= programStart(settings)) {
      if (!heldSeasonYears(periods, now).includes(season.year)) {
        rows.push({
          key: "season-later",
          title: "Move to the season pass",
          sentence: `${seasonAheadSentence(input, season.year)}${byHand}`,
          control: { type: "link", label: "Buy the season pass", href: checkoutHref("season") },
        });
      }
    } else if (offers.season) {
      const offer = offers.season;
      rows.push({
        key: "season",
        title: "Move to the season pass",
        sentence: `Starts ${startWords(offer.startsAt)} and runs through ${lastCoveredDay(offer.endsAt)}. ${payWords(offer)}${byHand}`,
        control: { type: "link", label: "Move to the season pass", href: checkoutHref("season") },
      });
    }
  }

  const renewEnd =
    live?.currentPeriodEnd && Date.parse(live.currentPeriodEnd) > now.getTime()
      ? live.currentPeriodEnd
      : null;

  // Moving down only changes a running card renewal; nothing is charged today.
  if (
    live &&
    live.status === "active" &&
    !live.cancelAtPeriodEnd &&
    !scheduled &&
    !noCardNow(input) &&
    access &&
    renewEnd
  ) {
    const keepLabel = `Keep ${live.plan === "season" ? "the season pass" : live.plan}`;
    const currentName = live.plan === "season" ? "season pass" : "yearly plan";
    // A season pass renews months after its access ends, so the last day is the
    // end of access and never the day before the next charge. A pass bought ahead
    // is a later run than the one going now, so it is the last run before the charge.
    const paidEnd =
      accessTimeline(periods, now)
        .filter((run) => run.startsAt.getTime() < Date.parse(renewEnd))
        .at(-1)?.endsAt ?? through;
    const lastDay = lastCoveredDay(
      paidEnd && paidEnd.getTime() < Date.parse(renewEnd) ? paidEnd.toISOString() : renewEnd,
    );
    // A move whose first charge is further ahead than Stripe accepts would be
    // refused after the member confirmed it, so it is not offered (first-charge.ts).
    const seasonAhead = seasonStartingFrom(new Date(renewEnd), settings).startsAt;
    if (
      live.plan === "yearly" &&
      prices.season !== undefined &&
      !firstChargeTooFar(seasonAhead, now.getTime())
    ) {
      const window = seasonStartingFrom(new Date(renewEnd), settings);
      const starts = window.startsAt.toISOString();
      const price = formatMoney(prices.season);
      const gap = accessAhead(periods, now, { until: window.startsAt, from: paidEnd });
      rows.push({
        key: "switch-season",
        title: "Move to the season pass",
        sentence: `Your yearly plan runs through ${lastDay}. The season pass then starts ${day(starts)} for ${price}.${gap}`,
        control: {
          type: "confirm",
          plan: "season",
          label: "Switch to the season pass",
          title: "Switch to the season pass?",
          text: `Your yearly plan still runs through ${lastDay}.${gap} On ${day(starts)} you pay ${price} and the season pass starts.`,
          confirmLabel: "Switch to the season pass",
          keepLabel,
        },
      });
    }
    if (
      live.plan !== "monthly" &&
      prices.monthly !== undefined &&
      !firstChargeTooFar(renewEnd, now.getTime())
    ) {
      const price = formatMoney(prices.monthly);
      const gap = gapSentence(paidEnd, new Date(renewEnd));
      rows.push({
        key: "switch-monthly",
        title: "Move to monthly",
        sentence: `Your ${currentName} runs through ${lastDay}.${gap} Monthly then starts ${day(renewEnd)} for ${price} a month.`,
        control: {
          type: "confirm",
          plan: "monthly",
          label: "Switch to monthly",
          title: "Switch to monthly?",
          text: `Your ${currentName} still runs through ${lastDay}.${gap} On ${day(renewEnd)} you pay ${price} and monthly starts.`,
          confirmLabel: "Switch to monthly",
          keepLabel,
        },
      });
    }
  }

  // The flag is set on a kept renewal before its last charge has been made, and a
  // declined one is still being tried, so both can be stopped whatever it says.
  const declined = live?.status === "past_due";
  if (live && (!live.cancelAtPeriodEnd || declined || (underway && stopsAt))) {
    const keeps = throughWords ? `You keep Beacon Plus through ${throughWords}.` : null;
    // Access already paid for that starts later is not touched by a cancel.
    const ahead = accessAhead(periods, now, { stays: true }).trim();
    const firstRun = accessTimeline(periods, now)[0];
    const laterRun = firstRun ? ` ${runStarts(periods, firstRun.startsAt, true)}` : "";
    // A declined renewal ends at once when canceled, so grace days go with it.
    const declinedText = `We will stop trying the payment. ${
      access && throughWords
        ? `Your access ends ${throughWords}. ${ahead}`.trim()
        : `Your access ends now.${laterRun}`
    }`;
    const charged = renewEnd
      ? `You will not be charged on ${day(renewEnd)}.`
      : waiting
        ? "Monthly is not charged again."
        : "You will not be charged again.";
    // With no days between, the pass is part of the run going now.
    const passStarts = stopsAt ? takeoverStart(periods, stopsAt) : null;
    const passWords =
      ahead || (passStarts ? `Your season pass stays and starts ${day(passStarts)}.` : null);
    let text = [charged, keeps, passWords, "This does not refund your last payment."]
      .filter(Boolean)
      .join(" ");
    if (declined) text = declinedText;
    // Canceling now ends a charge that has not gone through (cancelRenewal).
    if (underway) {
      text =
        "Your renewal is being processed right now. If the payment has not gone through, canceling stops it and your access ends. If it has, you keep Beacon Plus for the time it paid for. This does not refund a payment already made.";
    }
    if (waiting) {
      text = `You have two renewals, monthly and your season pass. If you cancel monthly: ${text} Your season pass still ${seasonRenewalWords(waiting)}, unless you cancel both.`;
    }
    let sentence = keeps ?? charged;
    if (declined && (!keeps || (graceEnd && !access))) sentence = "Canceling ends your access now.";
    if (underway) sentence = "Your renewal is being processed right now.";
    rows.push({
      key: "cancel",
      title: waiting ? "Cancel monthly renewal" : "Cancel renewal",
      sentence,
      control: {
        type: "confirm",
        plan: null,
        label: waiting ? "Cancel monthly renewal" : "Cancel renewal",
        title: waiting ? "Cancel monthly renewal?" : "Cancel renewal?",
        text,
        confirmLabel: waiting ? "Cancel monthly only" : "Cancel renewal",
        ...(waiting ? { bothLabel: "Cancel both" } : {}),
        keepLabel: waiting ? "Keep both" : "Keep my plan",
      },
    });
  }

  if (isHeld(live)) {
    const keeps = throughWords ? ` You keep Beacon Plus through ${throughWords}.` : "";
    rows.push({
      key: "cancel",
      title: waiting ? "Cancel monthly renewal" : "Cancel renewal",
      sentence: "Renewal is stopped for now and can turn back on. Cancel it to keep it off.",
      control: {
        type: "confirm",
        plan: null,
        label: waiting ? "Cancel monthly renewal" : "Cancel renewal",
        title: waiting ? "Cancel monthly renewal?" : "Cancel renewal?",
        text: `Your renewal stays off after the payment dispute closes, and you will not be charged for it again.${keeps} This does not refund your last payment.`,
        confirmLabel: waiting ? "Cancel monthly only" : "Cancel renewal",
        ...(waiting ? { bothLabel: "Cancel both" } : {}),
        keepLabel: "Go back",
      },
    });
  }

  if (waiting) {
    const monthlyOn = stopsAt ? ` Your monthly renewal stays on until ${day(stopsAt)}.` : "";
    rows.push({
      key: "season-renewal",
      title: "Season pass renewal",
      sentence: `Your season pass ${seasonRenewalWords(waiting)}.`,
      control: {
        type: "confirm",
        plan: null,
        scope: "season",
        label: "Cancel season pass renewal",
        title: "Cancel season pass renewal?",
        text: `Your season pass will not renew, and you are not charged for it on ${day(waiting.renewsAt)}. You keep the season pass you already paid for.${monthlyOn} This renewal cannot be turned back on.`,
        confirmLabel: "Cancel season pass renewal",
        keepLabel: "Keep it on",
      },
    });
  }

  return rows;
}
