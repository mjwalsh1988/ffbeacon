"use server";

import { after } from "next/server";
import { z } from "zod";
import { scheduledMoveFrom } from "@/components/membership/member-state";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { formatMoney } from "@/lib/commerce/constants";
import { customerEmailFor } from "@/lib/commerce/orders";
import { formatEasternLongDate as day } from "@/lib/datetime";
import {
  accessSentence,
  monthlyStillRenews,
  seasonNotStopped,
  seasonStillRenews,
  buildPlanChangeEmail,
  buildPlanKeptEmail,
  buildRenewalCanceledEmail,
  buildRenewalResumedEmail,
  lastCoveredDay,
  type MonthlyStillOn,
} from "@/lib/email/membership-change-emails";
import type { BuiltEmail } from "@/lib/email/order-emails";
import { sendEmail } from "@/lib/email/send";
import { graceEndsAt } from "@/lib/membership/access";
import { insertMembershipEvent } from "@/lib/membership/events";
import { sendMembershipEmail } from "@/lib/membership/notify";
import { readCardHold, renewalRefusal } from "@/lib/membership/open-chargebacks";
import { accessOutline, type AccessOutline } from "@/lib/membership/periods";
import { scheduledEnd } from "@/lib/membership/season-switch";
import { loadMembershipSettings } from "@/lib/membership/settings";
import { loadPeriods } from "@/lib/membership/store";
import {
  applyNewCard,
  newCardCharges,
  type RenewalPayment,
  cancelRenewal,
  changeRenewalPlan,
  createCardUpdateSession,
  keepRenewalOff,
  restoreRenewalPlan,
  resumeRenewal,
  storedStripeCustomer,
  type SubscriptionRow,
} from "@/lib/membership/stripe";
import { PLAN_RANK, type MembershipPlan } from "@/lib/membership/types";
import {
  CANCEL_SCOPES,
  loadWaitingRenewal,
  stopWaitingRenewal,
  type WaitingRenewal,
} from "@/lib/membership/waiting-renewal";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { SITE } from "@/lib/site";
import { stripeMode } from "@/lib/stripe/client";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/**
 * What a member does with a running renewal: cancel, resume, move to a smaller
 * plan, undo that move and update the card. The subscription is always the
 * signed-in account's own, read by its user id. Nothing from the browser names a
 * row, a customer, a price or a date. A move to a bigger plan is a new order and
 * belongs to the checkout.
 */

/** A season pass renewal beside monthly, after a cancel. */
export interface SeasonRenewalFact {
  /** True while its card charge is still coming. */
  stillOn: boolean;
  /** ISO instant of the charge. */
  renewsAt: string;
  amountCents: number | null;
}

export type ManageMembershipResult =
  | {
      ok: true;
      changed: boolean;
      message: string;
      /** From a new card only: where to confirm or pay a payment that did not go through. */
      payUrl?: string;
      /** From a cancel only, and only when a season pass renewal was waiting. */
      seasonRenewal?: SeasonRenewalFact;
    }
  | { ok: false; code: "signin"; next: string; message: string }
  | { ok: false; code: "checkout"; redirect: string; message: string }
  | { ok: false; code: "refused"; message: string };

type Admin = ReturnType<typeof createAdminClient>;

const planSchema = z.enum(["monthly", "season", "yearly"]);
const cancelSchema = z.object({ scope: z.enum(CANCEL_SCOPES).default("current") }).default({ scope: "current" });

const PLAN_WORDS: Record<MembershipPlan, string> = {
  monthly: "monthly",
  season: "the season pass",
  yearly: "yearly",
};

const FAILED = "That did not go through. Nothing changed. Try again.";
const UNCONFIRMED =
  "We could not confirm that change. Reload this page to see where it stands.";
const NEVER = "You do not have Beacon Plus yet.";
const TOO_MANY = "That is a lot of tries. Give it a minute.";
const SIGN_IN = `/login?next=${encodeURIComponent("/my-beacon/membership")}`;
const PER_MINUTE = 6;

const refused = (message: string): ManageMembershipResult => ({
  ok: false,
  code: "refused",
  message,
});
const done = (message: string, changed = true): ManageMembershipResult => ({
  ok: true,
  changed,
  message,
});

/** What the Stripe functions answer: some a yes or no, some with more to say. */
type StripeAnswer = boolean | { ok: boolean; unconfirmed?: boolean };

const worked = (answer: StripeAnswer): boolean =>
  typeof answer === "boolean" ? answer : answer.ok;

/** A change Stripe accepted, or may have, is never called "nothing changed". */
const notDone = (answer: StripeAnswer, message = FAILED): ManageMembershipResult =>
  refused(typeof answer !== "boolean" && answer.unconfirmed === true ? UNCONFIRMED : message);

function claimSlot() {
  return claimRateLimitSlot({
    bucket: "membership-manage",
    max: PER_MINUTE,
    windowSeconds: 60,
  });
}

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

const CHARGES_NOW = "Saving a new payment method charges your overdue renewal right away.";

const signInFirst: ManageMembershipResult = {
  ok: false,
  code: "signin",
  next: SIGN_IN,
  message: "Sign in to manage your membership.",
};

async function ownSubscription(admin: Admin, userId: string): Promise<SubscriptionRow | null> {
  const { data, error } = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("user_id", userId)
    .in("status", ["pending", "active", "past_due"])
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/** The answer when there is no live renewal to act on. */
async function noRenewal(admin: Admin, userId: string): Promise<ManageMembershipResult> {
  const now = new Date();
  const access = accessOutline(await loadPeriods(admin, userId), now);
  if (!access.endsAt && !access.next) return refused(NEVER);
  const words = accessSentence(access, now);
  const season = await loadWaitingRenewal(admin, userId, now);
  if (season) return refused(`${words} Your season pass renews on ${day(season.renewsAt)}.`);
  const running = access.next !== null || Date.parse(access.endsAt as string) > now.getTime();
  return refused(running ? `${words} It does not renew.` : words);
}

async function declined(admin: Admin, row: SubscriptionRow): Promise<ManageMembershipResult> {
  const periods = await loadPeriods(admin, row.user_id);
  const { graceDays } = await loadMembershipSettings(admin);
  const end = graceEndsAt(
    { id: row.id, originOrderId: row.origin_order_id, pastDueSince: row.past_due_since },
    periods,
    graceDays,
  );
  // Every caller has already refused an account whose card charges are held. A
  // new card is not charged at once for a renewal that is off.
  if (!newCardCharges(row)) return refused("Your payment was declined. Your renewal is off.");
  // With no paid window standing there is nothing for the grace days to extend.
  if (!end || !periods.some((p) => !p.revokedAt)) {
    return refused(joined("Your payment was declined.", CHARGES_NOW));
  }
  return refused(
    joined(
      `Your payment was declined. Update your payment method by ${lastCoveredDay(end.toISOString())} to keep Beacon Plus.`,
      CHARGES_NOW,
    ),
  );
}

/** One email for one change. A failure is recorded and never undoes the change. */
async function tellMember(
  admin: Admin,
  row: { user_id: string; id: string | null },
  template: string,
  key: string,
  email: BuiltEmail,
): Promise<void> {
  try {
    const { subject, html, text } = email;
    const to = await customerEmailFor(admin, row.user_id);
    const sent = to ? await sendEmail({ to, subject, html, text }) : null;
    const status = sent?.ok ? "sent" : sent?.skipped ? "skipped" : "failed";
    await insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: "email_sent",
      subscriptionId: row.id,
      title: `Email ${status}: ${subject}`,
      data: { template, key, status },
    });
  } catch (err) {
    console.error("[membership] email failed", row.id, err instanceof Error ? err.message : err);
  }
}

/** `asked` is true once the change was sent, so it may have been made. */
function logFailure(what: string, err: unknown, asked = false): ManageMembershipResult {
  console.error(`[membership] ${what} failed`, err instanceof Error ? err.message : err);
  return refused(asked ? UNCONFIRMED : FAILED);
}

const seasonFact = (season: WaitingRenewal, stillOn: boolean): SeasonRenewalFact => ({
  stillOn,
  renewsAt: season.renewsAt,
  amountCents: season.amountCents,
});

const joined = (...sentences: string[]) => sentences.filter(Boolean).join(" ");

/** The member's access, falling back to the renewal's own date when no period is found. */
function accessBeside(
  periods: Parameters<typeof accessOutline>[0],
  row: SubscriptionRow | null,
  paidThrough: string | null,
): AccessOutline {
  const access = accessOutline(periods, new Date(), paidThrough);
  if (access.endsAt || access.next) return access;
  return { endsAt: row?.current_period_end ?? null, next: null };
}

/** What monthly still charges once the season pass renewal is off, or null when it is off too. */
function monthlyLeftOn(row: SubscriptionRow | null): MonthlyStillOn | null {
  if (!row) return null;
  const stopsAt = scheduledEnd(row);
  // A declined card is still being tried, whatever the flag says.
  const declinedNow = row.status === "past_due";
  if (!stopsAt && row.cancel_at_period_end && !declinedNow) return null;
  const next = declinedNow ? null : row.current_period_end;
  const ahead = next !== null && Date.parse(next) > Date.now();
  return {
    stopsAt,
    charge: ahead ? { renewsAt: next, amountCents: row.renewal_amount_cents } : null,
  };
}

/** Stop only the season pass renewal that waits for monthly to end. */
async function cancelWaiting(
  admin: Admin,
  userId: string,
  season: WaitingRenewal,
  row: SubscriptionRow | null,
): Promise<ManageMembershipResult> {
  const by = { actor: "customer" as const, actorUserId: userId };
  // Read first: a failed read here must not hide a renewal that was stopped.
  const access = accessBeside(await loadPeriods(admin, userId), row, null);
  const stopped = await stopWaitingRenewal(admin, userId, season.orderId, by);
  if (!worked(stopped)) return notDone(stopped);
  const monthlyStillOn = monthlyLeftOn(row);
  const email = buildRenewalCanceledEmail(
    { scope: "season", access, seasonStillOn: null, monthlyStillOn },
    new Date(),
  );
  after(() =>
    tellMember(admin, { user_id: userId, id: row?.id ?? null }, "renewal_canceled", `season-stopped:${season.orderId}`, email),
  );
  return {
    ok: true,
    changed: true,
    message: joined(
      "Season pass renewal canceled. You keep the season pass you already paid for.",
      monthlyStillOn ? monthlyStillRenews(monthlyStillOn) : "",
      accessSentence(access, new Date()),
    ),
    seasonRenewal: seasonFact(season, false),
  };
}

/**
 * Open to a suspended account, unlike everything else here (owner decision,
 * 2026-12-23): a person can always stop a charge.
 *
 * A member who kept monthly until their season pass has a second renewal to come,
 * the pass's own (waiting-renewal.ts). `scope` says which to stop:
 *
 *   current  The live renewal only (the default). The season pass still renews.
 *   both     The live renewal and the season pass renewal.
 *   season   The season pass renewal only, before or after monthly has stopped.
 */
export async function cancelMembershipRenewalAction(
  raw?: unknown,
): Promise<ManageMembershipResult> {
  const parsed = cancelSchema.safeParse(raw);
  if (!parsed.success) return refused("Check the form and try again.");
  const { scope } = parsed.data;
  let asked = false;
  try {
    const user = await signedIn();
    if (!user) return signInFirst;
    const admin = createAdminClient();
    const row = await ownSubscription(admin, user.id);
    const season = await loadWaitingRenewal(admin, user.id);

    if (season && (scope === "season" || (scope === "both" && !row))) {
      if (!(await claimSlot())) return refused(TOO_MANY);
      return await cancelWaiting(admin, user.id, season, row);
    }
    if (!row) return noRenewal(admin, user.id);
    // The pass's own renewal may have been set up since the page was opened, and
    // is then the live one. Anything else is not what was asked to stop.
    if (scope === "season" && row.plan !== "season") {
      return refused("You have no season pass renewal to cancel.");
    }

    const periods = await loadPeriods(admin, user.id);
    // The last part month of a renewal set to stop is still charged, so that one
    // is not off yet whatever this flag says. Nor is a declined one, whose card is
    // still being tried.
    const alreadyOff =
      row.cancel_at_period_end && !scheduledEnd(row) && row.status !== "past_due";
    // Off for now, by the site: asking to cancel makes it stay off.
    const held = alreadyOff && row.renewal_held_at !== null && row.renewal_held_at !== undefined;
    const stopSeason = season !== null && scope === "both";
    const answer = (access: AccessOutline, changed: boolean, seasonOn: boolean) => {
      const words = accessSentence(access, new Date());
      const message = !season
        ? joined("Renewal canceled.", words)
        : seasonOn
          ? stopSeason
            ? joined("Monthly renewal canceled.", seasonNotStopped(season), "Try again.", words)
            : joined("Monthly renewal canceled.", words, seasonStillRenews(season))
          : joined("Monthly and season pass renewals canceled.", words);
      return {
        ...done(message, changed),
        ...(season ? { seasonRenewal: seasonFact(season, seasonOn) } : {}),
      } as ManageMembershipResult;
    };
    if (alreadyOff && !held && !stopSeason) {
      return answer(accessBeside(periods, row, null), false, season !== null);
    }
    if (!(await claimSlot())) return refused(TOO_MANY);

    const by = { actor: "customer" as const, actorUserId: user.id };
    asked = true;
    if (held && !(await keepRenewalOff(admin, row, by))) return refused(UNCONFIRMED);
    const canceled = alreadyOff
      ? { ok: true as const, atOnce: false, paidThrough: null }
      : await cancelRenewal(admin, row, by);
    if (!canceled.ok) return notDone(canceled);
    // Monthly is off by now, so a failure here is told beside what did stop.
    const seasonOn =
      season !== null &&
      !(stopSeason && (await stopWaitingRenewal(admin, user.id, season.orderId, by)));

    // A renewal charged moments ago can be ahead of our own records.
    const access = accessBeside(periods, row, canceled.paidThrough);
    const email = buildRenewalCanceledEmail(
      { scope: stopSeason ? "both" : "current", access, seasonStillOn: seasonOn ? season : null },
      new Date(),
    );
    if (canceled.atOnce) {
      // Claimed under the key the webhook's "membership ended" email uses, so only
      // one goes out. Sent before answering, to be ahead of that event.
      try {
        await sendMembershipEmail(admin, {
          userId: row.user_id,
          subscriptionId: row.id,
          template: "membership_ended",
          key: `ended:${row.id}`,
          email,
        });
      } catch (err) {
        console.error("[membership] email failed", row.id, err instanceof Error ? err.message : err);
      }
    } else {
      after(() => tellMember(admin, row, "renewal_canceled", `canceled:${row.id}`, email));
    }
    return answer(access, true, seasonOn);
  } catch (err) {
    return logFailure("cancel", err, asked);
  }
}

export async function resumeMembershipRenewalAction(): Promise<ManageMembershipResult> {
  let asked = false;
  try {
    const user = await signedIn();
    if (!user) return signInFirst;
    const suspended = await suspendedRefusal();
    if (suspended) return refused(suspended);
    const admin = createAdminClient();
    const row = await ownSubscription(admin, user.id);
    if (!row) return noRenewal(admin, user.id);
    const hold = await readCardHold(admin, user.id);
    if (hold) return refused(renewalRefusal(hold));
    if (row.status === "past_due") return declined(admin, row);
    // Set to stop for a season pass, and never restarted, even once that pass is
    // refunded. A plan can then be bought again at checkout.
    const stops = scheduledEnd(row);
    if (stops) {
      return refused(
        `Your monthly renewal is set to stop ${day(stops)} and cannot be turned back on. If you no longer have a season pass, you can buy any plan again.`,
      );
    }

    const renews = row.current_period_end;
    if (!renews || Date.parse(renews) <= Date.now()) return refused(FAILED);
    const message = `Renewal is on. Your next payment is ${formatMoney(row.renewal_amount_cents)} on ${day(renews)}.`;
    if (!row.cancel_at_period_end) return done(message, false);
    if (!(await claimSlot())) return refused(TOO_MANY);

    const by = { actor: "customer" as const, actorUserId: user.id };
    asked = true;
    const resumed = await resumeRenewal(admin, row, by);
    if (!resumed.ok) return notDone(resumed, resumed.message);
    const email = buildRenewalResumedEmail(renews, row.renewal_amount_cents);
    after(() => tellMember(admin, row, "renewal_resumed", `resumed:${row.id}`, email));
    return done(message);
  } catch (err) {
    return logFailure("resume", err, asked);
  }
}

export async function changeMembershipPlanAction(raw: unknown): Promise<ManageMembershipResult> {
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) return refused("Check the form and try again.");
  const plan = parsed.data;
  let asked = false;
  try {
    const user = await signedIn();
    if (!user) return signInFirst;
    const suspended = await suspendedRefusal();
    if (suspended) return refused(suspended);
    const admin = createAdminClient();
    const row = await ownSubscription(admin, user.id);
    if (!row) return noRenewal(admin, user.id);

    const hold = await readCardHold(admin, user.id);
    if (hold) return refused(renewalRefusal(hold));
    const current = row.plan as MembershipPlan;
    if (plan === current) return done(`Your plan is already ${PLAN_WORDS[plan]}.`, false);
    if (PLAN_RANK[plan] > PLAN_RANK[current]) {
      return {
        ok: false,
        code: "checkout",
        redirect: `/plus/checkout?plan=${plan}`,
        message: `Move to ${PLAN_WORDS[plan]} at checkout. You see the price before anything is charged.`,
      };
    }
    if (row.status === "past_due") return declined(admin, row);
    if (row.cancel_at_period_end) return refused("Turn renewal back on first, then switch plans.");
    if (!(await claimSlot())) return refused(TOO_MANY);

    const by = { actor: "customer" as const, actorUserId: user.id };
    asked = true;
    const changed = await changeRenewalPlan(admin, row, plan, by);
    if (!changed.ok) return notDone(changed, changed.message);

    // Read back: the date and the amount are what the change just stored.
    const next = await ownSubscription(admin, user.id);
    if (!next?.current_period_end) return done(`Your plan changes to ${PLAN_WORDS[plan]}.`);
    const email = buildPlanChangeEmail({
      plan: PLAN_WORDS[plan],
      effectiveIso: next.current_period_end,
      amountCents: next.renewal_amount_cents,
    });
    after(() => tellMember(admin, next, "plan_change", `plan:${next.id}:${plan}`, email));
    return done(`Your plan changes to ${PLAN_WORDS[plan]} on ${day(next.current_period_end)}.`);
  } catch (err) {
    return logFailure("plan change", err, asked);
  }
}

/** Undo a scheduled move down. The plan restored is the one paid for now. */
export async function keepMembershipPlanAction(): Promise<ManageMembershipResult> {
  let asked = false;
  try {
    const user = await signedIn();
    if (!user) return signInFirst;
    const suspended = await suspendedRefusal();
    if (suspended) return refused(suspended);
    const admin = createAdminClient();
    const row = await ownSubscription(admin, user.id);
    if (!row) return noRenewal(admin, user.id);
    const hold = await readCardHold(admin, user.id);
    if (hold) return refused(renewalRefusal(hold));
    if (row.status === "past_due") return declined(admin, row);

    const period = scheduledMoveFrom(
      await loadPeriods(admin, user.id),
      {
        id: row.id,
        plan: row.plan as MembershipPlan,
        status: row.status as "active" | "pending",
        originOrderId: row.origin_order_id,
        stopsAt: scheduledEnd(row),
      },
      new Date(),
    );
    if (!period) return refused("There is no plan change to undo.");
    if (row.cancel_at_period_end) return refused("Turn renewal back on first, then switch plans.");
    if (!(await claimSlot())) return refused(TOO_MANY);

    const by = { actor: "customer" as const, actorUserId: user.id };
    asked = true;
    const kept = await restoreRenewalPlan(admin, row, period.plan, period.endsAt, by);
    if (!kept.ok) return notDone(kept, kept.message);

    const email = buildPlanKeptEmail({
      plan: PLAN_WORDS[period.plan],
      effectiveIso: kept.chargeAt,
      amountCents: kept.amountCents,
    });
    after(() => tellMember(admin, row, "plan_kept", `kept:${row.id}:${period.plan}`, email));
    return done(
      `You are keeping ${PLAN_WORDS[period.plan]}. Your next payment is ${formatMoney(kept.amountCents)} on ${day(kept.chargeAt)}.`,
    );
  } catch (err) {
    return logFailure("keep plan", err, asked);
  }
}

export type CardUpdateResult =
  | { ok: true; url: string }
  | { ok: false; code: "signin"; next: string; message: string }
  | { ok: false; code: "refused"; message: string };

const NO_CARD_PAGE =
  "We could not open the payment method page. Nothing changed. Try again, or contact us if it keeps happening.";
const NO_RENEWAL_CARD = "There is no automatic renewal on this account.";
const cardRefused = (message: string): CardUpdateResult => ({
  ok: false,
  code: "refused",
  message,
});

/** The signed-in account's own live renewal and Stripe customer, mode checked. */
async function cardTarget(admin: Admin, userId: string) {
  const row = await ownSubscription(admin, userId);
  if (!row?.stripe_subscription_id || stripeMode(row.livemode) === "other") return null;
  const customerId = await storedStripeCustomer(admin, userId);
  return customerId ? { row, customerId } : null;
}

/**
 * Stripe's hosted page for a new card. Refused for a suspended account, which may
 * only cancel (owner decision, 2026-12-23), as is applyMembershipCardAction.
 */
export async function updateMembershipCardAction(): Promise<CardUpdateResult> {
  try {
    const user = await signedIn();
    if (!user) return { ...signInFirst, ok: false, code: "signin", next: SIGN_IN };
    const suspended = await suspendedRefusal();
    if (suspended) return cardRefused(suspended);
    const admin = createAdminClient();
    const target = await cardTarget(admin, user.id);
    if (!target) return cardRefused(NO_RENEWAL_CARD);
    if (!(await claimSlot())) return cardRefused(TOO_MANY);

    const page = `${SITE.url.replace(/\/+$/, "")}/my-beacon/membership`;
    // Stripe also refuses here while its portal has no saved configuration.
    const session = await createCardUpdateSession(target.customerId, page, `${page}?card=updated`);
    return session.ok ? { ok: true, url: session.data.url } : cardRefused(NO_CARD_PAGE);
  } catch (err) {
    console.error("[membership] card page failed", err instanceof Error ? err.message : err);
    return cardRefused(NO_CARD_PAGE);
  }
}

/** What the member hears once the new card is on a declined renewal. */
function declinedCardResult(payment: RenewalPayment, turnedOff: boolean): ManageMembershipResult {
  switch (payment.outcome) {
    case "paid":
      return done(
        "Your new payment method is saved and the payment went through. This page can take a few minutes to show it.",
      );
    case "processing":
      return done(
        "Your new payment method is saved and the payment was sent. Your bank can take a few days to confirm it.",
      );
    case "declined": {
      const words =
        "Your new payment method is saved, but the payment did not go through. Your bank may have declined it, or it may want you to confirm it.";
      return payment.payUrl
        ? { ok: true, changed: true, message: words, payUrl: payment.payUrl }
        : done(words);
    }
    case "held": {
      const words =
        "Your new payment method is saved. We did not charge it, because card payments are on hold for your account.";
      // A lost chargeback does not stop Stripe's own retries of the invoice.
      return done(payment.lost ? `${words} This payment can still be tried again with it.` : words);
    }
    case "unconfirmed":
      return done(
        "Your new payment method is saved. We could not tell whether the payment went through. Check this page again in a few minutes.",
      );
    default:
      return done(
        turnedOff
          ? "Your new payment method is saved. Your renewal is off, so we did not charge it now. This payment can still be tried again with it."
          : "Your new payment method is saved. We will try the payment again with it.",
      );
  }
}

/**
 * Run when the member lands back from Stripe with a new card: the renewal is
 * moved to it, and a declined payment is tried with it at once. Part of updating
 * the card, so refused for a suspended account too.
 */
export async function applyMembershipCardAction(): Promise<ManageMembershipResult> {
  const notMoved =
    "Your payment method was saved, but your renewal still uses the old one. Choose Update your payment method to try again.";
  try {
    const user = await signedIn();
    if (!user) return signInFirst;
    const suspended = await suspendedRefusal();
    if (suspended) return refused(suspended);
    const admin = createAdminClient();
    const target = await cardTarget(admin, user.id);
    if (!target) return refused(NO_RENEWAL_CARD);
    if (!(await claimSlot())) return refused(TOO_MANY);

    const applied = await applyNewCard(admin, target.row, target.customerId);
    if (applied.card === "failed") return refused(notMoved);
    if (applied.card === "none") return done("Your payment method has not changed.", false);
    if (target.row.status === "past_due") {
      return declinedCardResult(applied.payment, !newCardCharges(target.row));
    }
    return done(
      target.row.renewal_held_at
        ? "Your new payment method is saved. It is used if your renewal turns back on."
        : "Your new payment method is saved. Your next payment will use it.",
    );
  } catch (err) {
    console.error("[membership] card change failed", err instanceof Error ? err.message : err);
    return refused(notMoved);
  }
}
