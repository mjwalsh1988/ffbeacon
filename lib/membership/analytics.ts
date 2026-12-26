/**
 * Beacon Plus figures for the admin, pure over rows.
 *
 *   - Test mode (livemode false) is left out of every figure (liveData).
 *   - A month is a calendar month in America/New_York.
 *   - Money is cents. Money received is amount less refunds, placed in the month
 *     the payment landed (the same rule as lib/commerce/figures.ts).
 *   - A payment is an order that took money. A membership a code made free is no
 *     payment, but its account is a member, on a line of its own.
 *   - A null means there is nothing to work a figure out from. The page says so
 *     in words and never draws it as zero.
 */

import { couponHasExpired } from "@/lib/commerce/coupon-expiry";
import { easternParts } from "@/lib/relays/eastern-time";
import { graceEndsAt } from "./access";
import { monthlyChargesBefore } from "./monthly-charges";
import { accessTimeline, activePeriod, effectiveEnd } from "./periods";
import { scheduledEnd } from "./season-switch";
import {
  PLAN_RANK,
  type MembershipContext,
  type MembershipPeriod,
  type MembershipPlan,
  type PeriodPlan,
} from "./types";

const DAY_MS = 86_400_000;
export const UPCOMING_DAYS = 30;
export const REBUY_DAYS = 30;
/** A charge or cancellation this close to the period end happened at it. */
const SAME_DATE_MS = 36 * 3_600_000;

export interface AnalyticsOrder {
  id: string;
  user_id: string | null;
  amount_cents: number;
  refunded_cents: number;
  payment_method: string;
  payment_status: string;
  paid_at: string | null;
  refunded_at: string | null;
  livemode: boolean | null;
  stripe_invoice_id: string | null;
  context: Partial<MembershipContext>;
}

export interface AnalyticsSubscription {
  id: string;
  user_id: string;
  plan: string;
  status: string;
  cancel_at_period_end: boolean;
  /** Set while the site holds the renewal for an open chargeback. */
  renewal_held_at?: string | null;
  current_period_end: string | null;
  renewal_amount_cents: number;
  livemode: boolean | null;
  origin_order_id: string | null;
  past_due_since: string | null;
  canceled_at: string | null;
  cancel_reason: string | null;
  /** The stop date and billing anchor of monthly kept until a season. */
  metadata?: unknown;
}

export interface AnalyticsEvent {
  id: string;
  kind: string;
  actor: string;
  user_id: string | null;
  subscription_id: string | null;
  order_id: string | null;
  data: unknown;
  created_at: string;
}

export interface AnalyticsCode {
  id: string;
  source_order_id: string;
  is_active: boolean;
  expires_at: string | null;
  used: boolean;
}

export interface AnalyticsData {
  orders: AnalyticsOrder[];
  subscriptions: AnalyticsSubscription[];
  periods: MembershipPeriod[];
  events: AnalyticsEvent[];
  codes: AnalyticsCode[];
}

/** The ids of the test mode orders and renewals. */
export function testIds(data: Pick<AnalyticsData, "orders" | "subscriptions">) {
  return {
    orders: new Set(data.orders.filter((o) => o.livemode === false).map((o) => o.id)),
    subscriptions: new Set(
      data.subscriptions.filter((s) => s.livemode === false).map((s) => s.id),
    ),
  };
}

export function liveData(data: AnalyticsData): AnalyticsData {
  const test = testIds(data);
  const isTest = (orderId: string | null, subscriptionId: string | null) =>
    (orderId !== null && test.orders.has(orderId)) ||
    (subscriptionId !== null && test.subscriptions.has(subscriptionId));
  return {
    orders: data.orders.filter((o) => !test.orders.has(o.id)),
    subscriptions: data.subscriptions.filter((s) => !test.subscriptions.has(s.id)),
    periods: data.periods.filter((p) => !isTest(p.orderId, p.subscriptionId)),
    events: data.events.filter((e) => !isTest(e.order_id, e.subscription_id)),
    codes: data.codes.filter((c) => !test.orders.has(c.source_order_id)),
  };
}

/* ------------------------------- Months --------------------------------- */

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2027-02", the Eastern month an instant falls in. */
export function monthKey(at: string | Date): string {
  const parts = easternParts(at);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}`;
}

/** The month access that ends at `iso` was last in. An end at midnight is the day before's. */
const endMonth = (iso: string) => monthKey(new Date(Date.parse(iso) - 1));

export function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/** The current month and the ones before it, newest first. */
export function recentMonths(now: Date, count = 12): string[] {
  const { year, month } = easternParts(now);
  return Array.from({ length: count }, (_, back) => {
    const index = year * 12 + (month - 1) - back;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
  });
}

/* --------------------------------- Now ---------------------------------- */

const isRunning = (s: AnalyticsSubscription) => s.status === "active" || s.status === "past_due";
/** Charged again at its next date. Monthly kept until a season still is, for a while. */
const willRenew = (s: AnalyticsSubscription) => isRunning(s) && !s.cancel_at_period_end;
/** Stripe reports a stop at a season start as a date, not as "at the period end". */
const isSetToStop = (s: AnalyticsSubscription) =>
  s.cancel_at_period_end || scheduledEnd(s) !== null;

const isHeld = (s: AnalyticsSubscription) => !!s.renewal_held_at && s.cancel_at_period_end;

/**
 * The one rule for what recurring revenue counts: a running card renewal with no
 * stop date. Monthly kept until a season is left out, and so is a season pass
 * renewal that is still waiting to be set up, because no renewal exists yet.
 */
export function countsAsRecurring(s: AnalyticsSubscription): boolean {
  return isRunning(s) && !isSetToStop(s);
}

function byUser<T>(rows: T[], userOf: (row: T) => string | null): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const user = userOf(row);
    if (!user) continue;
    const list = map.get(user);
    if (list) list.push(row);
    else map.set(user, [row]);
  }
  return map;
}

export interface NowFigures {
  members: number;
  byPlan: Record<PeriodPlan, number>;
  /** These six add up to members. */
  renewing: number;
  setToCancel: number;
  held: number;
  oneTime: number;
  freeByCode: number;
  granted: number;
  renewalsSetToCancel: number;
  /** Stopped by the site for an open chargeback; not in renewalsSetToCancel. */
  renewalsHeld: number;
  cardsDeclined: number;
}

export function nowFigures(data: AnalyticsData, now: Date, graceDays: number): NowFigures {
  const figures: NowFigures = {
    members: 0,
    byPlan: { monthly: 0, season: 0, yearly: 0, comp: 0 },
    renewing: 0,
    setToCancel: 0,
    held: 0,
    oneTime: 0,
    freeByCode: 0,
    granted: 0,
    renewalsSetToCancel: data.subscriptions.filter(
      (s) => isRunning(s) && isSetToStop(s) && !isHeld(s),
    ).length,
    renewalsHeld: data.subscriptions.filter((s) => isRunning(s) && isHeld(s)).length,
    cardsDeclined: data.subscriptions.filter((s) => s.status === "past_due").length,
  };
  const freeOrders = new Set(data.orders.filter(isFreeByCode).map((o) => o.id));
  const subs = byUser(data.subscriptions.filter(isRunning), (s) => s.user_id);
  for (const [userId, periods] of byUser(data.periods, (p) => p.userId)) {
    const sub = subs.get(userId)?.[0];
    const active = activePeriod(periods, now);
    let plan: PeriodPlan | null = active?.plan ?? null;
    // A declined card keeps access for the grace days, as the site itself does.
    if (!plan && sub?.status === "past_due" && periods.some((p) => !p.revokedAt)) {
      const end = graceEndsAt(
        { id: sub.id, originOrderId: sub.origin_order_id, pastDueSince: sub.past_due_since },
        periods,
        graceDays,
      );
      if (end && now < end) plan = sub.plan as MembershipPlan;
    }
    if (!plan) continue;
    figures.members += 1;
    figures.byPlan[plan] += 1;
    if (plan === "comp") figures.granted += 1;
    else if (!sub && active?.orderId && freeOrders.has(active.orderId)) figures.freeByCode += 1;
    else if (!sub) figures.oneTime += 1;
    else if (isHeld(sub)) figures.held += 1;
    else if (isSetToStop(sub)) figures.setToCancel += 1;
    else figures.renewing += 1;
  }
  return figures;
}

/* --------------------------- Recurring revenue -------------------------- */

export const PAID_PLANS: MembershipPlan[] = ["monthly", "season", "yearly"];

/** Months one renewal payment covers. A season pass bills once a year. */
const BILLING_MONTHS: Record<MembershipPlan, number> = { monthly: 1, season: 12, yearly: 12 };

export interface RecurringFigures {
  byPlan: Record<MembershipPlan, { count: number; renewalCents: number; monthlyCents: number }>;
  count: number;
  /** Null with no renewal that counts. */
  monthlyCents: number | null;
  yearlyCents: number | null;
  /** The part of the monthly figure whose card is currently declined. */
  declinedMonthlyCents: number;
}

export function recurringFigures(subscriptions: AnalyticsSubscription[]): RecurringFigures {
  const live = subscriptions.filter(countsAsRecurring);
  const sum = (rows: AnalyticsSubscription[]) =>
    rows.reduce((total, s) => total + s.renewal_amount_cents, 0);
  const monthly = (rows: AnalyticsSubscription[]) =>
    rows.reduce(
      (total, s) => total + s.renewal_amount_cents / BILLING_MONTHS[s.plan as MembershipPlan],
      0,
    );
  const byPlan = {} as RecurringFigures["byPlan"];
  let yearly = 0;
  for (const plan of PAID_PLANS) {
    const rows = live.filter((s) => s.plan === plan);
    byPlan[plan] = {
      count: rows.length,
      renewalCents: sum(rows),
      monthlyCents: Math.round(monthly(rows)),
    };
    yearly += sum(rows) * (12 / BILLING_MONTHS[plan]);
  }
  return {
    byPlan,
    count: live.length,
    monthlyCents: live.length ? Math.round(monthly(live)) : null,
    yearlyCents: live.length ? yearly : null,
    declinedMonthlyCents: Math.round(monthly(live.filter((s) => s.status === "past_due"))),
  };
}

/* ------------------------------- Money in ------------------------------- */

export type PaymentKind = "purchase" | "renewal" | "upgrade";
export type MethodKey = "card" | "paypal" | "venmo" | "other";

export interface MoneyRow {
  payments: number;
  netCents: number;
  refundedCents: number;
  byKind: Record<PaymentKind, number>;
  byPlan: Record<MembershipPlan, number>;
  byMethod: Record<MethodKey, number>;
  couponCents: number;
  creditCents: number;
}

const emptyMoney = (): MoneyRow => ({
  payments: 0,
  netCents: 0,
  refundedCents: 0,
  byKind: { purchase: 0, renewal: 0, upgrade: 0 },
  byPlan: { monthly: 0, season: 0, yearly: 0 },
  byMethod: { card: 0, paypal: 0, venmo: 0, other: 0 },
  couponCents: 0,
  creditCents: 0,
});

export function isPaidOrder(order: AnalyticsOrder): boolean {
  return (
    order.paid_at !== null &&
    (order.payment_status === "paid" || order.payment_status === "refunded")
  );
}

/** A paid order that took money. One a code or credit brought to nothing did not. */
export function isPayment(order: AnalyticsOrder): boolean {
  return isPaidOrder(order) && order.amount_cents > 0;
}

/** The membership itself cost nothing; a review bought with it may still have. */
export function isFreeByCode(order: AnalyticsOrder): boolean {
  return isPaidOrder(order) && order.context.freeByCoupon === true;
}

export function paymentKind(order: AnalyticsOrder): PaymentKind {
  if (order.context.renewal) return "renewal";
  if (order.context.upgradeFromPlan || order.context.replacesPeriodIds?.length) return "upgrade";
  return "purchase";
}

function methodKey(method: string): MethodKey {
  if (method === "stripe") return "card";
  if (method === "paypal" || method === "venmo") return method;
  return "other";
}

function addPayment(row: MoneyRow, order: AnalyticsOrder): void {
  const net = order.amount_cents - order.refunded_cents;
  if (isPayment(order)) row.payments += 1;
  row.netCents += net;
  row.refundedCents += order.refunded_cents;
  row.byKind[paymentKind(order)] += net;
  if (order.context.plan) row.byPlan[order.context.plan] += net;
  row.byMethod[methodKey(order.payment_method)] += net;
  row.couponCents += order.context.couponDiscountCents ?? 0;
  row.creditCents += order.context.creditCents ?? 0;
}

export function moneyFigures(orders: AnalyticsOrder[], now: Date) {
  const months = recentMonths(now).map((month) => ({ month, ...emptyMoney() }));
  const index = new Map(months.map((row) => [row.month, row]));
  const allTime = emptyMoney();
  for (const order of orders.filter(isPaidOrder)) {
    addPayment(allTime, order);
    const row = index.get(monthKey(order.paid_at as string));
    if (row) addPayment(row, order);
  }
  return { months, allTime };
}

/* ------------------------------- Movement ------------------------------- */

export type CancelSource = "customer" | "admin" | "payment_failed" | "refund";

export interface Cancellation {
  at: string;
  by: CancelSource;
}

const CANCEL_SOURCES: readonly string[] = ["customer", "admin", "payment_failed", "refund"];

const field = (data: unknown, key: string): unknown =>
  data && typeof data === "object" ? (data as Record<string, unknown>)[key] : undefined;

const oldestFirst = (events: AnalyticsEvent[]) =>
  [...events].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id),
  );

/**
 * One entry each time a renewal was called off. Turning it off, the immediate
 * cancel and Stripe's "ended" notice describe the same cancellation, so only the
 * first counts until the renewal is turned back on. An upgrade or a plan change
 * ends a renewal without anyone leaving, so neither counts.
 */
export function cancellations(events: AnalyticsEvent[]): Cancellation[] {
  const off = new Set<string>();
  const found: Cancellation[] = [];
  for (const event of oldestFirst(events)) {
    const key = event.subscription_id ?? event.id;
    if (event.kind === "renewal_turned_on") {
      off.delete(key);
      continue;
    }
    let by: unknown = null;
    if (event.kind === "renewal_turned_off") by = event.actor === "admin" ? "admin" : "customer";
    else if (event.kind === "subscription_canceled" || event.kind === "subscription_ended") {
      by = field(event.data, "reason");
    }
    if (typeof by !== "string" || !CANCEL_SOURCES.includes(by) || off.has(key)) continue;
    off.add(key);
    found.push({ at: event.created_at, by: by as CancelSource });
  }
  return found;
}

/**
 * Whether a season pass that ended goes on next season: one is already held, or
 * its card renewal is on. The months between seasons are not a member leaving.
 */
function seasonGoesOn(
  rows: MembershipPeriod[],
  end: number,
  renewing: Set<string>,
  now: Date,
): boolean {
  const last = rows.find((p) => p.plan === "season" && effectiveEnd(p).getTime() === end);
  if (!last || last.revokedAt || last.seasonYear === null) return false;
  const following = last.seasonYear + 1;
  if (rows.some((p) => p.plan === "season" && p.seasonYear === following && !p.revokedAt)) {
    return true;
  }
  // The renewal is due within the year, so one that is older did not come.
  return renewing.has(last.userId) && now.getTime() < end + 366 * DAY_MS;
}

/**
 * When paid access stopped and did not start again within the grace days. A run
 * made only of admin grants is not counted, nor is the end of a season for a
 * member whose next season is held or on its way.
 */
export function accessEndings(
  periods: MembershipPeriod[],
  now: Date,
  graceDays: number,
  subscriptions: AnalyticsSubscription[] = [],
): string[] {
  const renewing = new Set(
    subscriptions.filter((s) => willRenew(s) && s.plan === "season").map((s) => s.user_id),
  );
  const gap = graceDays * DAY_MS;
  const ends: string[] = [];
  for (const rows of byUser(periods, (p) => p.userId).values()) {
    const runs: Array<{ start: number; end: number; paid: boolean }> = [];
    const windows = rows
      .map((p) => ({
        start: Date.parse(p.startsAt),
        end: effectiveEnd(p).getTime(),
        paid: p.plan !== "comp",
      }))
      .filter((w) => w.end > w.start)
      .sort((a, b) => a.start - b.start);
    for (const window of windows) {
      const last = runs[runs.length - 1];
      if (last && window.start <= last.end + gap) {
        last.end = Math.max(last.end, window.end);
        last.paid ||= window.paid;
      } else runs.push({ ...window });
    }
    for (const run of runs) {
      if (!run.paid || run.end + gap > now.getTime()) continue;
      if (!seasonGoesOn(rows, run.end, renewing, now)) ends.push(new Date(run.end).toISOString());
    }
  }
  return ends;
}

export interface MovementRow {
  month: string;
  /** Accounts making their first payment. */
  newMembers: number;
  /** Accounts whose first membership a code made free, with nothing to pay. */
  joinedFree: number;
  renewalsPaid: number;
  renewalsFailed: number;
  cancels: Record<CancelSource, number>;
  turnedBackOn: number;
  ended: number;
  upgrades: number;
  downgrades: number;
  refunds: number;
  refundedCents: number;
}

export function movementFigures(
  data: AnalyticsData,
  now: Date,
  graceDays: number,
): MovementRow[] {
  const rows: MovementRow[] = recentMonths(now).map((month) => ({
    month,
    newMembers: 0,
    joinedFree: 0,
    renewalsPaid: 0,
    renewalsFailed: 0,
    cancels: { customer: 0, admin: 0, payment_failed: 0, refund: 0 },
    turnedBackOn: 0,
    ended: 0,
    upgrades: 0,
    downgrades: 0,
    refunds: 0,
    refundedCents: 0,
  }));
  const index = new Map(rows.map((row) => [row.month, row]));
  const at = (iso: string) => index.get(monthKey(iso));

  const paid = data.orders.filter(isPaidOrder);
  for (const order of paid) {
    const row = at(order.paid_at as string);
    if (row && paymentKind(order) === "renewal" && isPayment(order)) row.renewalsPaid += 1;
    if (row && paymentKind(order) === "upgrade") row.upgrades += 1;
  }
  for (const orders of byUser(paid, (o) => o.user_id).values()) {
    const [first, ...later] = orders.sort(
      (a, b) => Date.parse(a.paid_at as string) - Date.parse(b.paid_at as string),
    );
    const joined = at(first.paid_at as string);
    if (joined && isFreeByCode(first) && !isPayment(first)) joined.joinedFree += 1;
    const payment = [first, ...later].find(isPayment);
    const row = payment && at(payment.paid_at as string);
    if (row) row.newMembers += 1;
  }
  for (const order of data.orders) {
    if (!order.refunded_at || order.refunded_cents <= 0) continue;
    const row = at(order.refunded_at);
    if (!row) continue;
    row.refunds += 1;
    row.refundedCents += order.refunded_cents;
  }
  // A move down that was undone never took effect, so the pair counts as nothing.
  const lastMove = new Map<string, AnalyticsEvent>();
  const undone = new Set<string>();
  for (const event of oldestFirst(data.events)) {
    if (event.kind !== "plan_changed" || !event.subscription_id) continue;
    const moved = lastMove.get(event.subscription_id);
    if (field(event.data, "undo") !== true) lastMove.set(event.subscription_id, event);
    else if (moved) undone.add(moved.id);
  }
  for (const event of data.events) {
    const row = at(event.created_at);
    if (!row) continue;
    if (event.kind === "payment_failed") row.renewalsFailed += 1;
    if (event.kind === "renewal_turned_on") row.turnedBackOn += 1;
    if (event.kind === "plan_changed" && !undone.has(event.id)) {
      const from = PLAN_RANK[field(event.data, "from") as MembershipPlan];
      const to = PLAN_RANK[field(event.data, "to") as MembershipPlan];
      if (to < from) row.downgrades += 1;
    }
  }
  for (const cancel of cancellations(data.events)) {
    const row = at(cancel.at);
    if (row) row.cancels[cancel.by] += 1;
  }
  for (const end of accessEndings(data.periods, now, graceDays, data.subscriptions)) {
    const row = index.get(endMonth(end));
    if (row) row.ended += 1;
  }
  return rows;
}

/* --------------------------------- Churn -------------------------------- */

export interface CardChurnRow {
  month: string;
  renewed: number;
  declined: number;
  turnedOff: number;
  /** Declined and still being retried; not in the share. */
  retrying: number;
  /** Renewed over renewed, declined and turned off; null when none came due. */
  share: number | null;
}

export function cardChurn(data: AnalyticsData, now: Date): CardChurnRow[] {
  const rows: CardChurnRow[] = recentMonths(now).map((month) => ({
    month,
    renewed: 0,
    declined: 0,
    turnedOff: 0,
    retrying: 0,
    share: null,
  }));
  const index = new Map(rows.map((row) => [row.month, row]));
  const count = (iso: string, key: "renewed" | "declined" | "turnedOff" | "retrying") => {
    const row = index.get(monthKey(iso));
    if (row) row[key] += 1;
  };

  // A recovered renewal came due when its card was first declined.
  const firstDecline = new Map<string, string>();
  for (const event of oldestFirst(data.events)) {
    const invoice = field(event.data, "invoiceId");
    if (event.kind === "payment_failed" && typeof invoice === "string") {
      if (!firstDecline.has(invoice)) firstDecline.set(invoice, event.created_at);
    }
  }
  for (const order of data.orders.filter(isPaidOrder)) {
    if (paymentKind(order) !== "renewal") continue;
    const declinedAt = order.stripe_invoice_id
      ? firstDecline.get(order.stripe_invoice_id)
      : undefined;
    count(declinedAt ?? (order.paid_at as string), "renewed");
  }
  for (const sub of data.subscriptions) {
    if (sub.status === "past_due" && sub.past_due_since) count(sub.past_due_since, "retrying");
    if (sub.status !== "canceled") continue;
    const calledOff = sub.cancel_reason === "customer" || sub.cancel_reason === "admin";
    // A paid renewal clears past_due_since, so one still set is a renewal that came
    // due and was never paid, whoever then called it off.
    if (sub.cancel_reason === "payment_failed" || (calledOff && sub.past_due_since)) {
      const due = sub.past_due_since ?? sub.canceled_at;
      if (due) count(due, "declined");
    } else if (calledOff) {
      // Only a renewal that ran to its charge date came due. One canceled at once
      // ended before it.
      const due = sub.current_period_end;
      if (due && sub.canceled_at && Date.parse(sub.canceled_at) >= Date.parse(due) - SAME_DATE_MS) {
        count(due, "turnedOff");
      }
    }
  }
  for (const row of rows) {
    const due = row.renewed + row.declined + row.turnedOff;
    row.share = due ? row.renewed / due : null;
  }
  return rows;
}

export interface OneTimeChurnRow {
  month: string;
  /** One-time purchases whose access ended and whose 30 days are up. */
  ended: number;
  boughtAgain: number;
  /** Ended, but the 30 days are still running. */
  waiting: number;
  share: number | null;
}

export function oneTimeChurn(data: AnalyticsData, now: Date): OneTimeChurnRow[] {
  const rows: OneTimeChurnRow[] = recentMonths(now).map((month) => ({
    month,
    ended: 0,
    boughtAgain: 0,
    waiting: 0,
    share: null,
  }));
  const index = new Map(rows.map((row) => [row.month, row]));
  // Someone who used a free code paid nothing, so there is nothing to buy again.
  const paid = data.orders.filter((o) => isPayment(o) && !isFreeByCode(o));
  const orders = new Map(paid.map((o) => [o.id, o]));
  const purchases = byUser(paid, (o) => o.user_id);

  for (const period of data.periods) {
    if (period.revokedAt || !period.orderId) continue;
    const order = orders.get(period.orderId);
    // The last month of monthly kept until a season is a renewal, not a purchase.
    if (!order || order.context.autoRenew !== false || order.context.renewal) continue;
    const end = Date.parse(period.endsAt);
    if (end > now.getTime()) continue;
    const row = index.get(endMonth(period.endsAt));
    if (!row) continue;
    const deadline = end + REBUY_DAYS * DAY_MS;
    const again = (purchases.get(period.userId) ?? []).some((o) => {
      const at = Date.parse(o.paid_at as string);
      return o.id !== order.id && at > Date.parse(order.paid_at as string) && at <= deadline;
    });
    if (!again && deadline > now.getTime()) {
      row.waiting += 1;
      continue;
    }
    row.ended += 1;
    if (again) row.boughtAgain += 1;
  }
  // A month is only measured once every purchase that ended in it has had its 30
  // days; an early share would count the quick buyers and nobody else.
  for (const row of rows) row.share = row.ended && !row.waiting ? row.boughtAgain / row.ended : null;
  return rows;
}

/* ------------------------------- Coming up ------------------------------ */

export interface UpcomingRenewal {
  userId: string;
  plan: MembershipPlan;
  dueAt: string;
  amountCents: number;
}

export interface UpcomingEnd {
  userId: string;
  plan: PeriodPlan;
  endsAt: string;
  why: "turned-off" | "held" | "one-time" | "granted";
}

/** What the next charge takes: less than usual for the last days before a season. Null when none is left. */
function nextChargeCents(sub: AnalyticsSubscription): number | null {
  const stopsAt = scheduledEnd(sub);
  if (!stopsAt || !sub.current_period_end) return sub.renewal_amount_cents;
  const anchor = field(sub.metadata, "trial_end");
  const { charges } = monthlyChargesBefore({
    nextChargeAt: new Date(sub.current_period_end),
    anchor: typeof anchor === "number" ? new Date(anchor * 1000) : null,
    seasonStartsAt: new Date(stopsAt),
    amountCents: sub.renewal_amount_cents,
  });
  return charges[0]?.amountCents ?? null;
}

export function upcoming(data: AnalyticsData, now: Date) {
  const horizon = now.getTime() + UPCOMING_DAYS * DAY_MS;
  const inWindow = (iso: string) => Date.parse(iso) > now.getTime() && Date.parse(iso) <= horizon;

  const renewals: UpcomingRenewal[] = data.subscriptions
    .filter(
      (s) =>
        s.status === "active" &&
        !s.cancel_at_period_end &&
        s.current_period_end !== null &&
        inWindow(s.current_period_end),
    )
    .flatMap((s) => {
      const amountCents = nextChargeCents(s);
      if (amountCents === null) return [];
      return [
        {
          userId: s.user_id,
          plan: s.plan as MembershipPlan,
          dueAt: s.current_period_end as string,
          amountCents,
        },
      ];
    })
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));

  const renewing = new Set(data.subscriptions.filter(willRenew).map((s) => s.user_id));
  const turningOff = new Set(
    data.subscriptions.filter((s) => isRunning(s) && s.cancel_at_period_end).map((s) => s.user_id),
  );
  const held = new Set(
    data.subscriptions.filter((s) => isRunning(s) && isHeld(s)).map((s) => s.user_id),
  );
  const why = (userId: string, plan: PeriodPlan): UpcomingEnd["why"] => {
    if (plan === "comp") return "granted";
    if (held.has(userId)) return "held";
    return turningOff.has(userId) ? "turned-off" : "one-time";
  };
  const endings: UpcomingEnd[] = [];
  for (const [userId, periods] of byUser(data.periods, (p) => p.userId)) {
    if (renewing.has(userId)) continue;
    const run = accessTimeline(periods, now)[0];
    if (!run || run.startsAt > now || run.endsAt.getTime() > horizon) continue;
    const last = periods.find(
      (p) => !p.revokedAt && Date.parse(p.endsAt) === run.endsAt.getTime(),
    ) as MembershipPeriod;
    endings.push({
      userId,
      plan: last.plan,
      endsAt: last.endsAt,
      why: why(userId, last.plan),
    });
  }
  endings.sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt));

  return {
    renewals,
    expectedCents: renewals.length ? renewals.reduce((n, r) => n + r.amountCents, 0) : null,
    endings,
  };
}

/* ---------------------------- Included reviews -------------------------- */

export type ReviewTier = "basic" | "premium" | "unknown";

export interface ReviewRow {
  tier: ReviewTier;
  issued: number;
  used: number;
  unused: number;
  expired: number;
  switchedOff: number;
}

export function reviewFigures(data: AnalyticsData, now: Date): ReviewRow[] {
  const rows = (["basic", "premium", "unknown"] as const).map((tier) => ({
    tier,
    issued: 0,
    used: 0,
    unused: 0,
    expired: 0,
    switchedOff: 0,
  }));
  const contexts = new Map(data.orders.map((o) => [o.id, o.context]));
  for (const code of data.codes) {
    const context = contexts.get(code.source_order_id);
    const tier = context?.includedReview ?? context?.reviewAddOnKind ?? "unknown";
    const row = rows.find((r) => r.tier === tier) as ReviewRow;
    row.issued += 1;
    if (code.used) row.used += 1;
    else if (!code.is_active) row.switchedOff += 1;
    else if (couponHasExpired(code.expires_at, now)) row.expired += 1;
    else row.unused += 1;
  }
  return rows.filter((row) => row.tier !== "unknown" || row.issued > 0);
}
