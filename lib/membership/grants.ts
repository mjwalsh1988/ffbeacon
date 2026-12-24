/**
 * Giving and taking away access for an order.
 *
 * One period per order (a unique index), so running a grant twice is safe. The
 * window is worked out here by the rule the quote used (replacementWindow): the
 * periods an upgrade replaces count as already ended, which is what lets the new
 * one start now, except one that would lose access before the new window opens.
 * That one keeps running, and the order it was credited to is noted for the
 * admin. The database function
 * grant_membership_period then ends those and writes the new period in one
 * transaction, and refuses when the account's periods changed since they were
 * read. The order's context records the window that was really granted, which the
 * receipt, the order page and the renewal read.
 *
 * A season pass paid for after its season ended, or for a season the account
 * already holds, is given the next free season.
 *
 * A monthly renewal never adds time to a season pass the account holds. Stripe is
 * set to stop monthly at the season start, so this is only a backstop: a billed
 * month that reaches the pass ends where the pass starts, one that has nothing left
 * before it gives no access, and the admin is told either way.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { formatMoney } from "@/lib/commerce/constants";
import { membershipSummary } from "@/lib/commerce/describe";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import type { MembershipSettings } from "./default-settings";
import { replacementWindow } from "./eligibility";
import { insertMembershipEvent } from "./events";
import { seasonStopFor } from "./monthly-charges";
import { deactivatePerkCodes, reactivateUnusedPerkCodes } from "./perk-codes";
import { endThroughNextCharge, heldSeasonYears } from "./periods";
import { seasonForPayment, seasonWindow } from "./seasons";
import { loadMembershipSettingsStrict } from "./settings";
import {
  loadCreditedPeriods,
  loadDisputedCredit,
  loadPeriodBasis,
  loadUsedIncludedReviews,
  toPeriod,
} from "./store";
import { cancelRenewalForOrder } from "./stripe";
import type { MembershipContext, MembershipPeriod } from "./types";

type Client = SupabaseClient<Database>;
type PeriodRow = Database["public"]["Tables"]["membership_periods"]["Row"];
type GrantArgs = Database["public"]["Functions"]["grant_membership_period"]["Args"];

/** A renewal order's context. The name is kept for the tests that import it. */
export type RenewalContext = MembershipContext;

type GrantResult =
  | { status: "existing" | "granted"; period: PeriodRow }
  | { status: "stale" }
  | { status: "not_paid" }
  | { status: "season_held"; pass: MembershipPeriod }
  | { status: "credit_disputed"; orderIds: string[] }
  | { status: "credit_lost"; orderIds: string[] }
  | { status: "replaced_elsewhere"; periodIds: string[] };

const STALE_RETRIES = 3;

/** On the order whose time was credited to another order and still runs. */
export const CREDIT_KEPT_KIND = "credit_for_kept_access";

/** On an upgrade whose full credit was paid out beside a review used since. */
export const REVIEW_USED_LATE_KIND = "review_used_after_pricing";

/** On a paid upgrade that waits, because a payment it was credited for is charged back. */
export const CREDIT_DISPUTED_KIND = "credit_disputed";

/** On a monthly renewal charged for time a held season pass covers: nothing was given. */
const INSIDE_SEASON_KIND = "monthly_inside_season";
const OVERLAP_KIND = "monthly_overlaps_season";

/** The order was credited for time that has ended, or for money the bank took back. */
export class CreditConflictError extends Error {}

/**
 * The order was credited for a payment with an open chargeback. Nothing is given
 * until that closes: the hourly run then grants it, or finds the money gone and
 * reports the conflict above.
 */
export class CreditDisputedError extends CreditConflictError {}

/** A monthly renewal was billed for time a held season pass already covers. */
export class SeasonHeldError extends Error {}

/** The order was refunded after it was read, so there is nothing to give. */
export class OrderNotPaidError extends Error {}

/** Whether an event of this kind is on record, by column or `data->>key`. */
async function eventExists(
  admin: Client,
  kind: string,
  match: Record<string, string>,
): Promise<boolean> {
  let query = admin.from("membership_events").select("id").eq("kind", kind);
  for (const [column, value] of Object.entries(match)) query = query.eq(column, value);
  const { data, error } = await query.limit(1);
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

async function periodForOrder(admin: Client, orderId: string): Promise<MembershipPeriod | null> {
  const { data, error } = await admin
    .from("membership_periods")
    .select("*")
    .eq("order_id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toPeriod(data) : null;
}

/**
 * The instant access is worked out from: the payment, or when later the
 * confirmation of one confirmed by hand, or the end of a wait. Both are stored on
 * the order, so a retry uses the same instant.
 */
function accessInstant(context: MembershipContext, paidAtIso: string): Date {
  const instants = [paidAtIso, context.accessFrom, context.waitedUntil];
  return new Date(Math.max(...instants.flatMap((iso) => (iso ? [Date.parse(iso)] : []))));
}

/** Set when the period is for a later season than the one ordered. */
function seasonMove(
  context: MembershipContext,
  period: MembershipPeriod,
  settings: MembershipSettings,
  at: Date,
): Pick<MembershipContext, "movedFromSeasonYear" | "movedReason"> | null {
  const ordered = context.seasonYear;
  if (ordered === null || period.seasonYear === null || period.seasonYear === ordered) return null;
  const ended = seasonWindow(ordered, settings).endsAt <= at;
  return {
    movedFromSeasonYear: context.movedFromSeasonYear ?? ordered,
    movedReason: context.movedReason ?? (ended ? "ended" : "held"),
  };
}

/** The order's context as the period makes it true. */
function grantedContext(
  context: MembershipContext,
  period: MembershipPeriod,
  settings: MembershipSettings,
  at: Date,
): MembershipContext {
  const { seasonYear } = period;
  const quoted = context.seasonStop ?? null;
  // Paid later than it was quoted, so what is left to bill can be different. One
  // that starts once the season has is after the pass, not before it: a month on
  // its own, because its buyer agreed to no charge after the season start.
  const seasonStop =
    quoted && Date.parse(period.startsAt) < Date.parse(quoted.seasonStartsAt)
      ? seasonStopFor({
          monthEndsAt: period.endsAt,
          seasonStartsAt: quoted.seasonStartsAt,
          renewalCents: context.autoRenew ? context.renewalCents : null,
        })
      : null;
  const autoRenew = context.autoRenew && (!quoted || !!seasonStop?.charges.length);
  return {
    ...context,
    ...(quoted
      ? { seasonStop, autoRenew, renewalCents: autoRenew ? context.renewalCents : null }
      : {}),
    ...(context.insideSeasonPass ? { insideSeasonPass: false } : {}),
    ...(context.accessWaiting ? { accessWaiting: false } : {}),
    seasonYear: seasonYear ?? context.seasonYear,
    windowStartsAt: period.startsAt,
    windowEndsAt: period.endsAt,
    // A season renews on the next season's first day, the other plans at the end.
    renewsAt: !autoRenew
      ? null
      : context.plan === "season" && seasonYear !== null
        ? seasonWindow(seasonYear + 1, settings).startsAt.toISOString()
        : period.endsAt,
    summary: membershipSummary(context.plan, period.startsAt, period.endsAt),
    ...seasonMove(context, period, settings, at),
  };
}

/** Throws, because the renewal date is read from the context. */
async function writeContext(
  admin: Client,
  orderId: string,
  context: MembershipContext,
): Promise<void> {
  const { error } = await admin
    .from("orders")
    .update({ context: context as unknown as JsonColumn })
    .eq("id", orderId);
  if (error) throw new Error(`The granted dates were not saved on the order: ${error.message}`);
}

const sameInstant = (a: string | null, b: string) => a !== null && Date.parse(a) === Date.parse(b);

/** Put the granted dates on an order whose period was written but not its dates. */
async function repairContext(
  admin: Client,
  orderId: string,
  context: MembershipContext,
  period: MembershipPeriod,
  settings: MembershipSettings,
  at: Date,
): Promise<void> {
  if (
    !context.accessWaiting &&
    sameInstant(context.windowStartsAt, period.startsAt) &&
    sameInstant(context.windowEndsAt, period.endsAt)
  ) {
    return;
  }
  await writeContext(admin, orderId, grantedContext(context, period, settings, at));
}

/** The time an order was credited for and did not end. */
async function creditedAndKept(
  admin: Client,
  orderId: string,
  context: MembershipContext,
): Promise<MembershipPeriod[]> {
  if (context.replacesPeriodIds.length === 0) return [];
  const { data, error } = await admin
    .from("membership_periods")
    .select("*")
    .in("id", context.replacesPeriodIds);
  if (error) throw new Error(error.message);
  return (data ?? []).filter((row) => row.replaced_by_order_id !== orderId).map(toPeriod);
}

/**
 * The events of a grant. They are written after the database step, so a run that
 * died in between left some out: `repairing` writes only the ones not on record.
 */
async function recordGrant(
  admin: Client,
  args: {
    order: Order;
    context: MembershipContext;
    granted: MembershipContext;
    period: MembershipPeriod;
    kept: MembershipPeriod[];
    repairing: boolean;
  },
): Promise<void> {
  const { order, context, granted, period, kept, repairing } = args;
  const recorded = async (kind: string, match: Record<string, string>) =>
    repairing && (await eventExists(admin, kind, match));

  if (!(await recorded("period_granted", { order_id: order.id }))) {
    await insertMembershipEvent(admin, {
      userId: order.user_id,
      kind: "period_granted",
      orderId: order.id,
      periodId: period.id,
      subscriptionId: order.subscription_id,
      title: `${granted.summary} granted`,
      data: {
        plan: context.plan,
        renewal: context.renewal,
        replaced: context.replacesPeriodIds.filter((id) => !kept.some((p) => p.id === id)),
        amountCents: order.amount_cents,
      },
    });
  }
  // An order credited time that then kept running, because its own window starts
  // later. The admin sees it on the order that bought that time, where a refund
  // would pay the customer for it twice.
  const { creditCents } = context;
  for (const old of creditCents > 0 ? kept : []) {
    const match = { period_id: old.id, "data->>creditedOrderId": order.id };
    if (await recorded(CREDIT_KEPT_KIND, match)) continue;
    await insertMembershipEvent(admin, {
      userId: order.user_id,
      kind: CREDIT_KEPT_KIND,
      orderId: old.orderId,
      periodId: old.id,
      title: `Order ${order.order_number} was credited for this time, and it stayed on`,
      note: `That order used ${formatMoney(creditCents)} of credit. A full refund here would pay it back a second time.`,
      data: { creditedOrderId: order.id, creditCents },
    });
  }
  if (
    granted.seasonYear !== context.seasonYear &&
    !(await recorded("payment_applied_late", { order_id: order.id }))
  ) {
    await insertMembershipEvent(admin, {
      userId: order.user_id,
      kind: "payment_applied_late",
      orderId: order.id,
      periodId: period.id,
      title:
        granted.movedReason === "held"
          ? `The ${context.seasonYear} season was already held, applied to ${granted.seasonYear}`
          : `Paid after the ${context.seasonYear} season ended, applied to ${granted.seasonYear}`,
      data: {
        reason: granted.movedReason,
        fromSeasonYear: context.seasonYear,
        toSeasonYear: granted.seasonYear,
        startsAt: period.startsAt,
        endsAt: period.endsAt,
      },
    });
  }
}

/**
 * Say on the order that its access has not been given, for its receipt and its page.
 * A wait that starts again takes back the moment the last one ended.
 */
async function markAccessWaiting(
  admin: Client,
  orderId: string,
  context: MembershipContext,
): Promise<void> {
  if (context.accessWaiting && !context.waitedUntil) return;
  const waiting: MembershipContext = { ...context, accessWaiting: true };
  delete waiting.waitedUntil;
  await writeContext(admin, orderId, waiting);
}

/**
 * The customer paid and got nothing, and only the admin can settle it. Recorded
 * and reported once per order, however often the grant is tried again. `why` is
 * what became of the credited time: it ended, or the bank took its money back.
 */
async function reportCreditConflict(
  admin: Client,
  order: Order,
  context: MembershipContext,
  why: { periodIds: string[] } | { lostOrderIds: string[] },
): Promise<void> {
  const { creditCents } = context;
  const lost = "lostOrderIds" in why;
  try {
    await markAccessWaiting(admin, order.id, context);
    if (await eventExists(admin, "credit_conflict", { order_id: order.id })) return;
    await insertMembershipEvent(admin, {
      userId: order.user_id,
      kind: "credit_conflict",
      orderId: order.id,
      title: lost
        ? "Not granted: this order was credited for a payment that lost a chargeback"
        : "Not granted: this order was credited for time that had already ended elsewhere",
      note: `The order used ${formatMoney(creditCents)} of upgrade credit.`,
      data: { ...why, creditCents },
    });
    // Loaded here: the notice module imports the order module, which imports this one.
    const { notifyMembershipAdmin } = await import("./notify");
    await notifyMembershipAdmin(null, {
      subject: "A paid Beacon Plus order gave no access",
      lines: [
        `Order ${order.order_number} is paid, but no access was given. It used ${formatMoney(creditCents)} of credit for an earlier membership ${lost ? "payment that has since lost a chargeback" : "that something else had already ended"}.`,
        "Open the order in admin. Refund it, or give the member access from their page under Membership.",
      ],
    });
  } catch (err) {
    console.error(
      "[membership] credit conflict not reported",
      order.id,
      err instanceof Error ? err.message : err,
    );
  }
}

/** Recorded and reported once per order, as the credit conflict is. */
async function reportCreditDisputed(
  admin: Client,
  order: Order,
  context: MembershipContext,
  orderIds: string[],
): Promise<void> {
  const { creditCents } = context;
  try {
    await markAccessWaiting(admin, order.id, context);
    if (await eventExists(admin, CREDIT_DISPUTED_KIND, { order_id: order.id })) return;
    await insertMembershipEvent(admin, {
      userId: order.user_id,
      kind: CREDIT_DISPUTED_KIND,
      orderId: order.id,
      title: "Access is waiting: a payment this order was credited for has an open chargeback",
      note: `The order used ${formatMoney(creditCents)} of upgrade credit.`,
      data: { orderIds, creditCents },
    });
    const { notifyMembershipAdmin } = await import("./notify");
    await notifyMembershipAdmin(null, {
      subject: "A paid Beacon Plus order is waiting on a chargeback",
      lines: [
        `Order ${order.order_number} is paid, but no access was given yet. It used ${formatMoney(creditCents)} of credit for an earlier membership payment that has an open chargeback.`,
        "If the chargeback closes without a loss, the hourly check gives the access, starting then. If you do not want to wait, refund the order, or give the member a short bridge from their page under Membership.",
      ],
    });
  } catch (err) {
    console.error(
      "[membership] disputed credit not reported",
      order.id,
      err instanceof Error ? err.message : err,
    );
  }
}

/**
 * The held season pass a monthly renewal billed at `at` runs into. A pass that had
 * ended by then does not count: monthly bought after it goes on as usual.
 */
function passInTheWay(
  periods: MembershipPeriod[],
  at: Date,
  endsAt: Date,
): MembershipPeriod | null {
  return (
    periods
      .filter(
        (p) =>
          p.plan === "season" &&
          !p.revokedAt &&
          Date.parse(p.endsAt) > at.getTime() &&
          Date.parse(p.startsAt) < endsAt.getTime(),
      )
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0] ?? null
  );
}

/** The event for a full billed month cut short by a season pass. */
async function reportOverlap(
  admin: Client,
  order: Order,
  periodId: string,
  passStartsAt: string,
): Promise<void> {
  await insertMembershipEvent(admin, {
    userId: order.user_id,
    kind: OVERLAP_KIND,
    orderId: order.id,
    periodId,
    subscriptionId: order.subscription_id,
    title: "A monthly charge runs into a season pass, so its access ends where the pass starts",
    note: "Check that the monthly renewal is off, and whether part of this charge should be refunded.",
    data: { passStartsAt, amountCents: order.amount_cents },
  });
}

/** Write that event when the run that cut the month died before it could. */
async function repairOverlap(
  admin: Client,
  order: Order,
  context: MembershipContext,
  period: MembershipPeriod,
): Promise<void> {
  if (!context.renewal || context.plan !== "monthly" || !order.user_id) return;
  const ends = Date.parse(period.endsAt);
  // Billed only up to the pass, as planned.
  if ([context.accessUntil, context.paidThrough].some((end) => end && Date.parse(end) === ends)) {
    return;
  }
  const { periods } = await loadPeriodBasis(admin, order.user_id);
  const pass = periods.find(
    (p) => p.plan === "season" && !p.revokedAt && Date.parse(p.startsAt) === ends,
  );
  if (!pass || (await eventExists(admin, OVERLAP_KIND, { order_id: order.id }))) return;
  await reportOverlap(admin, order, period.id, pass.startsAt);
}

/** The event of a monthly charge inside a held season, or null when none is written. */
async function insideSeasonEvent(admin: Client, orderId: string) {
  const { data, error } = await admin
    .from("membership_events")
    .select("id, data")
    .eq("kind", INSIDE_SEASON_KIND)
    .eq("order_id", orderId)
    .limit(1);
  if (error) throw new Error(error.message);
  const row = data?.[0];
  return row ? { id: row.id, data: (row.data ?? {}) as Record<string, unknown> } : null;
}

/**
 * Nothing was given for a monthly charge inside a held season. The order says so,
 * for its receipt; the event is written once; and the admin is emailed once, which
 * the event records, so an email that did not go out is tried by the next hourly run.
 */
async function reportSeasonHeld(
  admin: Client,
  order: Order,
  pass: MembershipPeriod,
): Promise<void> {
  const kind = INSIDE_SEASON_KIND;
  try {
    if (isMembershipContext(order.context) && !order.context.insideSeasonPass) {
      await writeContext(admin, order.id, { ...order.context, insideSeasonPass: true });
    }
    let event = await insideSeasonEvent(admin, order.id);
    if (event?.data.adminEmailed === true) return;
    if (!event) {
      await insertMembershipEvent(admin, {
        userId: order.user_id,
        kind,
        orderId: order.id,
        periodId: pass.id,
        subscriptionId: order.subscription_id,
        title: "Not granted: monthly was charged for time a season pass already covers",
        note: `The card was charged ${formatMoney(order.amount_cents)}.`,
        data: { passStartsAt: pass.startsAt, passEndsAt: pass.endsAt, amountCents: order.amount_cents },
      });
      event = await insideSeasonEvent(admin, order.id);
      // Not saved, so nothing could stop a second email. The next run starts again.
      if (!event) return;
    }
    const { notifyMembershipAdmin } = await import("./notify");
    const sent = await notifyMembershipAdmin(null, {
      subject: "Monthly was charged during a season pass",
      lines: [
        `Order ${order.order_number} is a monthly renewal of ${formatMoney(order.amount_cents)}, charged for time the member's season pass already covers. The payment is recorded and no extra access was given.`,
        "Turn the monthly renewal off from the member's page under Membership if it is still running, and refund the order if nothing was owed.",
      ],
    });
    if (!sent) return;
    const { error } = await admin
      .from("membership_events")
      .update({ data: { ...event.data, adminEmailed: true } as Json })
      .eq("id", event.id);
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error(
      "[membership] monthly inside a season not reported",
      order.id,
      err instanceof Error ? err.message : err,
    );
  }
}

/**
 * A review code is refused while an upgrade waits to be paid, so this is only a
 * backstop: the review was used after the order was priced, and its value never
 * came off the credit. Noted for the admin; nothing is charged or refunded.
 */
async function noteReviewUsedLate(
  admin: Client,
  order: Order,
  context: MembershipContext,
): Promise<void> {
  // With no credit, or nothing left to pay, the review made no difference.
  if (context.replacesPeriodIds.length === 0 || !context.creditCents || !order.amount_cents) return;
  try {
    const { data, error } = await admin
      .from("membership_periods")
      .select("*")
      .in("id", context.replacesPeriodIds);
    if (error) throw new Error(error.message);
    const used = await loadUsedIncludedReviews(admin, (data ?? []).map(toPeriod));
    const countedCents = context.usedReviewCents ?? 0;
    const usedCents = [...used.values()].reduce<number>((sum, cents) => sum + (cents ?? 0), 0);
    // One review can count for less than its value, when the credit ran out first.
    const missed = countedCents === 0 ? used.size > 0 : used.size > 1 && usedCents > countedCents;
    if (!missed) return;
    if (await eventExists(admin, REVIEW_USED_LATE_KIND, { order_id: order.id })) return;
    const worth = usedCents > 0 ? `, worth ${formatMoney(usedCents - countedCents)},` : "";
    await insertMembershipEvent(admin, {
      userId: order.user_id,
      kind: REVIEW_USED_LATE_KIND,
      orderId: order.id,
      title: "The included review was used after this order was priced",
      note: `The order used ${formatMoney(context.creditCents)} of credit. The review${worth} did not come off it. Nothing was charged or refunded for this.`,
      data: { creditCents: context.creditCents, countedCents, usedCents },
    });
  } catch (err) {
    console.error(
      "[membership] included review not checked at the grant",
      order.id,
      err instanceof Error ? err.message : err,
    );
  }
}

export async function grantPeriodForOrder(admin: Client, order: Order): Promise<MembershipPeriod> {
  const stored = order.context;
  const userId = order.user_id;
  const paidAtIso = order.paid_at;
  if (!isMembershipContext(stored) || order.payment_status !== "paid" || !paidAtIso) {
    throw new Error("Only a paid membership order can be granted.");
  }
  let context: MembershipContext = stored;
  if (!userId) throw new Error("The order has no account.");

  let at = accessInstant(context, paidAtIso);
  const existing = await periodForOrder(admin, order.id);
  if (existing?.revokedAt) return existing;
  const settings = await loadMembershipSettingsStrict(admin);
  if (existing) {
    await recordGrant(admin, {
      order,
      context,
      granted: grantedContext(context, existing, settings, at),
      period: existing,
      kept: await creditedAndKept(admin, order.id, context),
      repairing: true,
    });
    await noteReviewUsedLate(admin, order, context);
    await repairOverlap(admin, order, context, existing);
    // Last, because the moved season is only known while the order still names the old one.
    await repairContext(admin, order.id, context, existing, settings, at);
    return existing;
  }
  let kept: MembershipPeriod[] = [];
  /** Where a held season pass cut a billed month short that was not billed that way. */
  let cutAt = null as string | null;

  const attempt = async (): Promise<GrantResult> => {
    const basis = await loadPeriodBasis(admin, userId);
    const { periods } = basis;
    const credited = periods.filter((p) => context.replacesPeriodIds.includes(p.id));
    if (credited.length > 0) {
      // The database refuses a period something else ended. One that another order
      // was credited for and left running is only visible on that order.
      const elsewhere = await loadCreditedPeriods(admin, periods);
      const periodIds = credited
        .filter((p) => (elsewhere.get(p.id) ?? order.id) !== order.id)
        .map((p) => p.id);
      if (periodIds.length > 0) return { status: "replaced_elsewhere", periodIds };
      // Priced before the chargeback opened, so the credit is still in its price.
      if (context.creditCents > 0) {
        const { open, lost } = await loadDisputedCredit(admin, periods, context);
        // Waiting would not help one that is lost already.
        if (lost.length > 0) return { status: "credit_lost", orderIds: lost };
        if (open.length > 0) return { status: "credit_disputed", orderIds: open };
      }
    }
    if (context.accessWaiting && !context.waitedUntil) {
      // The wait is over. Saved before the grant, so a retry starts it here too.
      const next = { ...context, waitedUntil: new Date().toISOString() };
      await writeContext(admin, order.id, next);
      context = next;
      at = accessInstant(context, paidAtIso);
    }
    const seasonYear =
      context.plan === "season" && context.seasonYear !== null
        ? seasonForPayment(context.seasonYear, at, heldSeasonYears(periods, at), settings)
        : context.seasonYear;
    const { window, endedIds } = replacementWindow({
      plan: context.plan,
      periods,
      candidateIds: context.replacesPeriodIds,
      at,
      settings,
      seasonYear,
    });
    window.endsAt = endThroughNextCharge(window.endsAt, context.paidThrough);
    // The last month before a season pass is paid for only up to its start.
    const until = context.accessUntil ? new Date(context.accessUntil) : null;
    if (until && until > window.startsAt && until < window.endsAt) window.endsAt = until;
    cutAt = null;
    const pass =
      context.renewal && context.plan === "monthly"
        ? passInTheWay(periods, at, window.endsAt)
        : null;
    if (pass) {
      const passStarts = new Date(pass.startsAt);
      if (passStarts <= window.startsAt) return { status: "season_held", pass };
      window.endsAt = passStarts;
      cutAt = pass.startsAt;
    }
    kept = credited.filter((p) => !p.revokedAt && !endedIds.includes(p.id));
    // One that is already ended is passed too, so the database refuses the grant.
    const replaces = credited.filter((p) => !kept.includes(p)).map((p) => p.id);
    const args = {
      p_order_id: order.id,
      p_user_id: userId,
      p_plan: context.plan,
      p_starts_at: window.startsAt.toISOString(),
      p_ends_at: window.endsAt.toISOString(),
      p_season_year: window.seasonYear,
      p_subscription_id: order.subscription_id,
      p_replaces: replaces,
      p_revoked_at: at.toISOString(),
      p_basis_count: basis.count,
      p_basis_updated_at: basis.updatedAt,
    };
    // The generated types do not say which arguments may be null.
    const { data, error } = await admin.rpc(
      "grant_membership_period",
      args as unknown as GrantArgs,
    );
    if (error) throw new Error(error.message);
    if (!data) throw new Error("The period was not written.");
    return data as unknown as GrantResult;
  };

  let result = await attempt();
  for (let retry = 0; result.status === "stale" && retry < STALE_RETRIES; retry += 1) {
    result = await attempt();
  }
  if (result.status === "stale") {
    throw new Error("The account's periods kept changing during the grant.");
  }

  if (result.status === "not_paid") {
    throw new OrderNotPaidError("The order was no longer paid when its access was due.");
  }
  if (result.status === "season_held") {
    await reportSeasonHeld(admin, order, result.pass);
    throw new SeasonHeldError(
      "Monthly was charged for time the member's season pass already covers, so no access was added.",
    );
  }
  if (result.status === "credit_disputed") {
    await reportCreditDisputed(admin, order, context, result.orderIds);
    throw new CreditDisputedError(
      "This order was credited for a payment with an open chargeback, so its access waits until that closes.",
    );
  }
  if (result.status === "credit_lost") {
    await reportCreditConflict(admin, order, context, { lostOrderIds: result.orderIds });
    throw new CreditConflictError(
      "This order was credited for a payment that has since lost a chargeback.",
    );
  }
  if (result.status === "replaced_elsewhere") {
    await reportCreditConflict(admin, order, context, { periodIds: result.periodIds });
    throw new CreditConflictError(
      "The membership this order was credited for was already ended by something else.",
    );
  }

  const period = toPeriod(result.period);
  if (result.status === "existing") {
    // Another run wrote it just now and is writing its events.
    if (!period.revokedAt) await repairContext(admin, order.id, context, period, settings, at);
    return period;
  }

  const granted = grantedContext(context, period, settings, at);
  await recordGrant(admin, { order, context, granted, period, kept, repairing: false });
  await noteReviewUsedLate(admin, order, context);
  if (cutAt) {
    await reportOverlap(admin, order, period.id, cutAt);
  }
  await writeContext(admin, order.id, granted);
  return period;
}

async function orderWasRefunded(admin: Client, orderId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("orders")
    .select("payment_status")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.payment_status === "refunded";
}

/**
 * Give back what an undone upgrade ended: each period that still has time left,
 * and its unused included review code. A period whose own order was refunded too
 * stays ended, and what THAT order had replaced is looked at in its place.
 */
async function restoreReplacedPeriods(
  admin: Client,
  orderId: string,
  atIso: string,
): Promise<void> {
  const { data, error } = await admin
    .from("membership_periods")
    .select("id, user_id, order_id, ends_at")
    .eq("replaced_by_order_id", orderId)
    .eq("revoked_reason", "upgrade");
  if (error) throw new Error(error.message);

  for (const period of data ?? []) {
    if (period.order_id && (await orderWasRefunded(admin, period.order_id))) {
      await restoreReplacedPeriods(admin, period.order_id, atIso);
      continue;
    }
    if (Date.parse(period.ends_at) <= Date.parse(atIso)) continue;
    // First, because a retry finds this period only until it is given back.
    if (period.order_id) await reactivateUnusedPerkCodes(admin, [period.order_id]);
    const cleared = await admin
      .from("membership_periods")
      .update({ revoked_at: null, revoked_reason: null, replaced_by_order_id: null })
      .eq("id", period.id);
    if (cleared.error) throw new Error(cleared.error.message);
    await insertMembershipEvent(admin, {
      userId: period.user_id,
      kind: "period_restored",
      orderId,
      periodId: period.id,
      title: "Earlier access restored: the upgrade that replaced it was refunded",
      note: "Its renewal was canceled by the upgrade and does not come back.",
    });
  }
}

/** The refunded time had already been credited to an upgrade: tell the admin. */
async function noteRefundAfterUpgrade(
  admin: Client,
  orderId: string,
  period: { id: string; user_id: string; replaced_by_order_id: string | null },
  reason: "refund" | "dispute",
): Promise<void> {
  // A refund that is run again is noted once.
  if (await eventExists(admin, "refund_after_upgrade", { order_id: orderId })) return;
  let creditCents: number | null = null;
  let upgradeOrderNumber: string | null = null;
  if (period.replaced_by_order_id) {
    const { data, error } = await admin
      .from("orders")
      .select("order_number, context")
      .eq("id", period.replaced_by_order_id)
      .maybeSingle();
    if (error) console.error("[membership] upgrade order read failed", orderId, error.message);
    const context = data?.context as unknown as Partial<MembershipContext> | null | undefined;
    creditCents = context?.creditCents ?? null;
    upgradeOrderNumber = data?.order_number ?? null;
  }
  const credit = creditCents === null ? "an unknown amount" : formatMoney(creditCents);
  await insertMembershipEvent(admin, {
    userId: period.user_id,
    kind: "refund_after_upgrade",
    orderId,
    periodId: period.id,
    title: `${reason === "refund" ? "Refunded" : "Charged back"} after an upgrade had credited it`,
    note: `The upgrade order ${upgradeOrderNumber ?? "(not found)"} used ${credit} of credit, and its access is still on.`,
    data: { creditCents, upgradeOrderId: period.replaced_by_order_id, reason },
  });
}

async function endPeriod(
  admin: Client,
  orderId: string,
  reason: "refund" | "dispute",
  atIso: string,
): Promise<void> {
  // The customer can read this row, so a chargeback is stored as a refund there
  // and named only in the event.
  const { data, error } = await admin
    .from("membership_periods")
    .update({ revoked_at: atIso, revoked_reason: "refund" })
    .eq("order_id", orderId)
    .is("revoked_at", null)
    .select("id, user_id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data) {
    await insertMembershipEvent(admin, {
      userId: data.user_id,
      kind: "period_revoked",
      orderId,
      periodId: data.id,
      title: reason === "refund" ? "Access ended by a refund" : "Access ended by a chargeback",
      data: { reason },
    });
  } else {
    const earlier = await admin
      .from("membership_periods")
      .select("id, user_id, revoked_reason, replaced_by_order_id")
      .eq("order_id", orderId)
      .maybeSingle();
    if (earlier.error) throw new Error(earlier.error.message);
    if (earlier.data?.revoked_reason === "upgrade") {
      // What this order replaced was credited onward too, so nothing comes back.
      await noteRefundAfterUpgrade(admin, orderId, earlier.data, reason);
      return;
    }
  }
  await restoreReplacedPeriods(admin, orderId, atIso);
}

/** The account of an order, or null when it cannot be read. */
async function accountOf(admin: Client, orderId: string): Promise<string | null> {
  try {
    const { data } = await admin.from("orders").select("user_id").eq("id", orderId).maybeSingle();
    return data?.user_id ?? null;
  } catch {
    return null;
  }
}

/**
 * A full refund or a lost chargeback: the access stops, its included review code
 * stops with it, and what an upgrade had replaced comes back. Never throws, so a
 * refund is never undone by it. A failed step is recorded as "revoke_failed" on
 * the order and the account, with what a retry needs in its data, and the answer
 * is false. Safe to run again.
 */
export async function revokePeriodForOrder(
  admin: Client,
  orderId: string,
  reason: "refund" | "dispute",
  atIso: string,
): Promise<boolean> {
  let done = true;
  const step = async (what: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[membership] revoke failed", orderId, what, message);
      done = false;
      await insertMembershipEvent(admin, {
        userId: await accountOf(admin, orderId),
        kind: "revoke_failed",
        orderId,
        title: `After a refund, the ${what} step failed. Check this membership by hand.`,
        note: message,
        data: { step: what, reason, atIso },
      });
    }
  };
  await step("access", () => endPeriod(admin, orderId, reason, atIso));
  await step("review code", () => deactivatePerkCodes(admin, orderId));
  // Records its own failure, which the hourly run retries.
  await cancelRenewalForOrder(admin, orderId);
  return done;
}
