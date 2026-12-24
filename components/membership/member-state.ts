/**
 * What the membership page says, worked out from the account's windows of
 * access, its renewal and the time (docs/beacon-plus-design.md section 6).
 * Pure: every read and every price is made by the caller.
 */

import { formatMoney } from "@/lib/commerce/constants";
import type { Chip } from "@/lib/commerce/transitions";
import { formatEasternLongDate as day } from "@/lib/datetime";
import { lastCoveredDay } from "@/lib/email/membership-change-emails";
import type { MembershipSettings } from "@/lib/membership/default-settings";
import { programStart } from "@/lib/membership/features";
import {
  accessTimeline,
  activePeriod,
  addMonthsEastern,
  effectiveEnd,
  hasAccess,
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
}

/** A manual payment the reader has started and we have not confirmed. */
export interface WaitingOrder {
  id: string;
  number: string;
  reportedAt: string | null;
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
}

export type MemberKind =
  | "active-renews"
  | "active-once"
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

export function paidWithWord(input: MemberInput): string {
  const period = describedPeriod(input.periods, input.now);
  if (period?.plan === "comp") return "Nothing to pay";
  if (isLiveRenewal(input.subscription)) return "Card";
  const order = period?.orderId ? input.orders[period.orderId] : undefined;
  if (!order || order.amountCents === 0 || order.method === "complimentary") {
    return "Nothing to pay";
  }
  if (order.method === "paypal") return "PayPal";
  if (order.method === "venmo") return "Venmo";
  return "Card";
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
  const plan: PeriodPlan | null = live?.plan ?? described?.plan ?? null;

  const resume =
    live?.cancelAtPeriodEnd && renewsAt && live.status !== "past_due"
      ? { sentence: `Renews ${day(renewsAt)} for ${amount} if you do.` }
      : null;

  const facts = (accessThrough: string | null, payment: string) => [
    { label: "Plan", value: plan ? PLAN_WORD[plan] : "None" },
    { label: "Access through", value: accessThrough ?? "None" },
    { label: "Next payment", value: payment },
    { label: "Paid with", value: paidWithWord(input) },
  ];
  const nextPayment =
    live && !live.cancelAtPeriodEnd && renewsAt ? `${amount} on ${day(renewsAt)}` : "None";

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
    ...extra,
  });

  if (live?.status === "past_due") {
    const end = graceEnd ? day(graceEnd.toISOString()) : null;
    const inGrace = graceEnd !== null && now < graceEnd;
    return make(
      "payment-failed",
      { word: "Payment failed", tone: "danger" },
      end
        ? `Your card was declined. Update it by ${end} to keep Beacon Plus.`
        : "Your card was declined.",
      {
        hasAccess: access || inGrace,
        alert: end
          ? `We could not charge your card for ${amount}. We will try again before ${end}. If it still fails, your access ends that day.`
          : `We could not charge your card for ${amount}.`,
        facts: facts(inGrace ? end : throughWords, `${amount}, declined`),
      },
    );
  }

  if (waitingOrder) {
    return make(
      "manual-waiting",
      { word: "Waiting for payment", tone: "warning" },
      `Order ${waitingOrder.number} is waiting for us to confirm your payment.`,
      {
        detail: access && throughWords ? `Your current access runs through ${throughWords}.` : null,
      },
    );
  }

  if (access && throughWords) {
    if (live && !live.cancelAtPeriodEnd && renewsAt) {
      return make(
        "active-renews",
        { word: "Active", tone: "positive" },
        `You have Beacon Plus. It renews ${day(renewsAt)} for ${amount}.`,
      );
    }
    const turnedOff =
      live?.cancelAtPeriodEnd ||
      (!live && (sub?.cancelReason === "customer" || sub?.cancelReason === "admin"));
    if (turnedOff) {
      return make(
        "canceled",
        { word: "Renewal off", tone: "muted" },
        `You have Beacon Plus through ${throughWords}. You will not be charged again.`,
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
      );
    }
    return make(
      "active-once",
      { word: "Active", tone: "positive" },
      `You have Beacon Plus through ${throughWords}. It does not renew.`,
    );
  }

  if (next) {
    return make(
      "starts-later",
      { word: "Paid", tone: "positive" },
      `Your membership starts ${day(next.startsAt)}.`,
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

  // A period revoked by an upgrade was replaced, so it says nothing about the end.
  const ended = periods
    .filter((p) => p.revokedReason !== "upgrade")
    .sort((a, b) => effectiveEnd(b).getTime() - effectiveEnd(a).getTime())[0];
  if (!ended) {
    return make("never", null, "You do not have Beacon Plus yet.", { facts: null });
  }
  if (ended.revokedReason === "refund" || ended.revokedReason === "dispute") {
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

/** The first season start at or after `at`. */
export function seasonStartingFrom(at: Date, settings: MembershipSettings) {
  let year = at.getUTCFullYear() - 1;
  while (seasonWindow(year, settings).startsAt < at) year += 1;
  return seasonWindow(year, settings);
}

type Span = { key: string; start: Date; end: Date; plan: PeriodPlan; line: string; now: boolean };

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

  const past = spans.filter((s) => s.end <= now);
  const shown = spans.filter((s) => s.end > now);
  if (!shown.some((s) => s.now) && past.length > 0) {
    const latest = [...past].sort((a, b) => b.end.getTime() - a.end.getTime())[0];
    past.splice(past.indexOf(latest), 1);
    shown.unshift(latest);
  }

  if (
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
  let covered: Date | null = null;
  for (const span of shown) {
    if (covered && span.start > covered) {
      items.push({
        key: `gap-${span.key}`,
        type: "gap",
        now: covered <= now && now < span.start,
        dates: range(covered, span.start),
        line:
          span.plan === "season"
            ? `No access. Your season pass starts again ${day(span.start.toISOString())}.`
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
}

export interface ChangeInput extends MemberInput {
  offers: Partial<Record<MembershipPlan, PlanOffer | null>>;
  /** List prices. */
  prices: Partial<Record<MembershipPlan, number>>;
  /** False when sales are off or the account may not buy. */
  canSell: boolean;
  hasUnusedBasicCode: boolean;
}

export type ChangeControl =
  | { type: "link"; label: string; href: string }
  | {
      type: "confirm";
      /** null cancels the renewal; a plan moves the renewal to it. */
      plan: MembershipPlan | null;
      label: string;
      title: string;
      text: string;
      confirmLabel: string;
      keepLabel: string;
    };

export interface ChangeRow {
  key: string;
  title: string;
  sentence: string;
  control: ChangeControl | null;
}

const checkoutHref = (plan: MembershipPlan) => `/plus/checkout?plan=${plan}`;

export function memberChanges(input: ChangeInput): ChangeRow[] {
  const { periods, subscription, now, settings, offers, prices, canSell, graceEnd } = input;
  const live = isLiveRenewal(subscription) ? subscription : null;
  const rows: ChangeRow[] = [];
  const access = hasAccess(periods, now);
  const current = activePeriod(periods, now);
  const through = coveredThrough(periods, now);
  const throughWords = through ? lastCoveredDay(through.toISOString()) : null;
  const paidAhead = unrevoked(periods).some((p) => effectiveEnd(p) > now);
  const described = describedPeriod(periods, now);
  const basePlan: PeriodPlan | null = live?.plan ?? (paidAhead ? (described?.plan ?? null) : null);
  if (!basePlan) return rows;

  // A move down changes the renewal at once, so the plan it names is smaller
  // than the one the running window was bought on.
  const scheduled =
    live !== null &&
    live.status === "active" &&
    current !== null &&
    current.plan !== "comp" &&
    (current.subscriptionId === live.id ||
      (current.orderId !== null && current.orderId === live.originOrderId)) &&
    PLAN_RANK[current.plan] > PLAN_RANK[live.plan];

  if (scheduled && live.currentPeriodEnd && !live.cancelAtPeriodEnd) {
    rows.push({
      key: "scheduled",
      title: `Changing to ${PLAN_IN_SENTENCE[live.plan]}`,
      sentence: `Your plan changes on ${day(live.currentPeriodEnd)}. You pay ${formatMoney(live.renewalAmountCents)} that day.`,
      control: null,
    });
  }

  const startWords = (iso: string) => (Date.parse(iso) <= now.getTime() ? "today" : day(iso));
  const payWords = (offer: PlanOffer) =>
    offer.creditCents > 0
      ? `You pay ${formatMoney(offer.amountCents)} after a ${formatMoney(offer.creditCents)} credit for unused time.`
      : `You pay ${formatMoney(offer.amountCents)}.`;

  const sells = canSell && !scheduled && live?.status !== "past_due";

  if (sells && !live) {
    const plan = basePlan === "comp" ? null : basePlan;
    const offer = plan ? offers[plan] : null;
    if (plan && offer) {
      rows.push({
        key: "extend",
        title: "Extend your access",
        sentence: `Add time to the end of what you have. Your new days start ${day(offer.startsAt)}.`,
        control: { type: "link", label: "Add more time", href: checkoutHref(plan) },
      });
      const paidWith = paidWithWord(input);
      if (paidWith === "PayPal" || paidWith === "Venmo") {
        rows.push({
          key: "card",
          title: "Renew by card",
          sentence: "Pay by card and your plan renews on its own until you cancel.",
          control: { type: "link", label: "Set up card renewal", href: checkoutHref(plan) },
        });
      }
    } else if (basePlan === "comp") {
      rows.push({
        key: "extend",
        title: "Extend your access",
        sentence: "Pick a plan to keep Beacon Plus after this.",
        control: { type: "link", label: "See the plans", href: "/plus" },
      });
    }
  }

  if (sells && (basePlan === "monthly" || basePlan === "season") && offers.yearly) {
    const offer = offers.yearly;
    const replaced =
      basePlan === "season" && input.hasUnusedBasicCode
        ? " Your unused Basic Review code is replaced by a Premium Review code."
        : "";
    rows.push({
      key: "yearly",
      title: "Move to yearly",
      sentence: `Starts ${startWords(offer.startsAt)} and runs through ${lastCoveredDay(offer.endsAt)}. ${payWords(offer)} Includes one Premium Review.${replaced}`,
      control: { type: "link", label: "Move to yearly", href: checkoutHref("yearly") },
    });
  }

  if (sells && basePlan === "monthly") {
    const season = seasonAt(now, settings);
    if (!season.inSeason && now >= programStart(settings)) {
      rows.push({
        key: "season-later",
        title: "Move to the season pass",
        sentence: `The next pass starts ${day(seasonWindow(season.year, settings).startsAt.toISOString())}. Come back then to switch without losing any days.`,
        control: null,
      });
    } else if (offers.season) {
      const offer = offers.season;
      rows.push({
        key: "season",
        title: "Move to the season pass",
        sentence: `Starts ${startWords(offer.startsAt)} and runs through ${lastCoveredDay(offer.endsAt)}. ${payWords(offer)}`,
        control: { type: "link", label: "Move to the season pass", href: checkoutHref("season") },
      });
    }
  }

  const renewEnd =
    live?.currentPeriodEnd && Date.parse(live.currentPeriodEnd) > now.getTime()
      ? live.currentPeriodEnd
      : null;

  // Moving down only changes a running card renewal; nothing is charged today.
  if (live && live.status === "active" && !live.cancelAtPeriodEnd && !scheduled && access && renewEnd) {
    const keepLabel = `Keep ${live.plan === "season" ? "the season pass" : live.plan}`;
    const currentName = live.plan === "season" ? "season pass" : "yearly plan";
    if (live.plan === "yearly" && prices.season !== undefined) {
      const window = seasonStartingFrom(new Date(renewEnd), settings);
      const starts = window.startsAt.toISOString();
      const price = formatMoney(prices.season);
      const gap =
        window.startsAt.getTime() > Date.parse(renewEnd)
          ? ` You will not have access from ${day(renewEnd)} through ${lastCoveredDay(starts)}.`
          : "";
      rows.push({
        key: "switch-season",
        title: "Move to the season pass",
        sentence: `Your yearly plan runs through ${lastCoveredDay(renewEnd)}. The season pass then starts ${day(starts)} for ${price}.${gap}`,
        control: {
          type: "confirm",
          plan: "season",
          label: "Switch to the season pass",
          title: "Switch to the season pass?",
          text: `Nothing changes until ${day(starts)}. That day you pay ${price} and the season pass starts.`,
          confirmLabel: "Switch to the season pass",
          keepLabel,
        },
      });
    }
    if (live.plan !== "monthly" && prices.monthly !== undefined) {
      const price = formatMoney(prices.monthly);
      rows.push({
        key: "switch-monthly",
        title: "Move to monthly",
        sentence: `Your ${currentName} runs through ${lastCoveredDay(renewEnd)}. Monthly then starts for ${price} a month.`,
        control: {
          type: "confirm",
          plan: "monthly",
          label: "Switch to monthly",
          title: "Switch to monthly?",
          text: `Nothing changes until ${day(renewEnd)}. That day you pay ${price} and monthly starts.`,
          confirmLabel: "Switch to monthly",
          keepLabel,
        },
      });
    }
  }

  if (live && !live.cancelAtPeriodEnd) {
    const declined = live.status === "past_due";
    const keeps = throughWords ? `You keep Beacon Plus through ${throughWords}.` : null;
    // A declined renewal ends at once when canceled, so grace days go with it.
    const declinedText = `We will stop trying your card. ${
      access && throughWords ? `Your access ends ${throughWords}.` : "Your access ends now."
    }`;
    const charged = renewEnd
      ? `You will not be charged on ${day(renewEnd)}.`
      : "You will not be charged again.";
    rows.push({
      key: "cancel",
      title: "Cancel renewal",
      sentence: declined
        ? graceEnd && !access
          ? "Canceling ends your access now."
          : (keeps ?? "Canceling ends your access now.")
        : (keeps ?? "You will not be charged again."),
      control: {
        type: "confirm",
        plan: null,
        label: "Cancel renewal",
        title: "Cancel renewal?",
        text: declined
          ? declinedText
          : [charged, keeps, "This does not refund your last payment."].filter(Boolean).join(" "),
        confirmLabel: "Cancel renewal",
        keepLabel: "Keep my plan",
      },
    });
  }

  return rows;
}
