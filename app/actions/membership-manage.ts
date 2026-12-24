"use server";

import { after } from "next/server";
import { z } from "zod";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { formatMoney } from "@/lib/commerce/constants";
import { customerEmailFor } from "@/lib/commerce/orders";
import { formatEasternLongDate as day } from "@/lib/datetime";
import {
  accessSentence,
  buildPlanChangeEmail,
  buildRenewalCanceledEmail,
  buildRenewalResumedEmail,
  lastCoveredDay,
} from "@/lib/email/membership-change-emails";
import type { BuiltEmail } from "@/lib/email/order-emails";
import { sendEmail } from "@/lib/email/send";
import { graceEndsAt } from "@/lib/membership/access";
import { insertMembershipEvent } from "@/lib/membership/events";
import { sendMembershipEmail } from "@/lib/membership/notify";
import { loadMembershipSettings } from "@/lib/membership/settings";
import { loadPeriods } from "@/lib/membership/store";
import {
  cancelRenewal,
  changeRenewalPlan,
  resumeSubscription,
  type SubscriptionRow,
} from "@/lib/membership/stripe";
import { PLAN_RANK, type MembershipPlan } from "@/lib/membership/types";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/**
 * What a member does with a running renewal: cancel, resume and move to a
 * smaller plan. The subscription is always the signed-in account's own, read by
 * its user id. Nothing from the browser names a row, a price or a date. A move
 * to a bigger plan is a new order and belongs to the checkout.
 */

export type ManageMembershipResult =
  | { ok: true; changed: boolean; message: string }
  | { ok: false; code: "signin"; next: string; message: string }
  | { ok: false; code: "checkout"; redirect: string; message: string }
  | { ok: false; code: "refused"; message: string };

type Admin = ReturnType<typeof createAdminClient>;

const planSchema = z.enum(["monthly", "season", "yearly"]);

const PLAN_WORDS: Record<MembershipPlan, string> = {
  monthly: "monthly",
  season: "the season pass",
  yearly: "yearly",
};

const FAILED = "That did not go through. Nothing changed. Try again.";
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

/** The end of the latest paid window that has not been revoked, or null. */
async function accessEnd(admin: Admin, userId: string): Promise<string | null> {
  const periods = await loadPeriods(admin, userId);
  return periods.find((p) => !p.revokedAt)?.endsAt ?? null;
}

/** The answer when there is no live renewal to act on. */
async function noRenewal(admin: Admin, userId: string): Promise<ManageMembershipResult> {
  const end = await accessEnd(admin, userId);
  if (!end) return refused(NEVER);
  return refused(
    Date.parse(end) > Date.now()
      ? `You have Beacon Plus through ${lastCoveredDay(end)}. It does not renew.`
      : `Your membership ended ${lastCoveredDay(end)}.`,
  );
}

async function declined(admin: Admin, row: SubscriptionRow): Promise<ManageMembershipResult> {
  const periods = await loadPeriods(admin, row.user_id);
  const { graceDays } = await loadMembershipSettings(admin);
  const end = graceEndsAt(
    { id: row.id, originOrderId: row.origin_order_id, pastDueSince: row.past_due_since },
    periods,
    graceDays,
  );
  // With no paid window standing there is nothing for the grace days to extend.
  if (!end || !periods.some((p) => !p.revokedAt)) return refused("Your card was declined.");
  return refused(
    `Your card was declined. Update it by ${lastCoveredDay(end.toISOString())} to keep Beacon Plus.`,
  );
}

/** One email for one change. A failure is recorded and never undoes the change. */
async function tellMember(
  admin: Admin,
  row: SubscriptionRow,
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

function logFailure(what: string, err: unknown): ManageMembershipResult {
  console.error(`[membership] ${what} failed`, err instanceof Error ? err.message : err);
  return refused(FAILED);
}

/**
 * Open to a suspended account, unlike everything else here (owner decision,
 * 2026-12-23): a person can always stop a charge.
 */
export async function cancelMembershipRenewalAction(): Promise<ManageMembershipResult> {
  try {
    const user = await signedIn();
    if (!user) return signInFirst;
    const admin = createAdminClient();
    const row = await ownSubscription(admin, user.id);
    if (!row) return noRenewal(admin, user.id);

    const known = (await accessEnd(admin, user.id)) ?? row.current_period_end;
    const message = (end: string | null) =>
      `Renewal canceled. ${accessSentence(end, new Date())}`;
    if (row.cancel_at_period_end) return done(message(known), false);
    if (!(await claimSlot())) return refused(TOO_MANY);

    const by = { actor: "customer" as const, actorUserId: user.id };
    const canceled = await cancelRenewal(admin, row, by);
    if (!canceled.ok) return refused(FAILED);

    // A renewal charged moments ago can be ahead of our own records.
    const end = canceled.paidThrough ?? known;
    const email = buildRenewalCanceledEmail(end, new Date());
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
    return done(message(end));
  } catch (err) {
    return logFailure("cancel", err);
  }
}

export async function resumeMembershipRenewalAction(): Promise<ManageMembershipResult> {
  try {
    const user = await signedIn();
    if (!user) return signInFirst;
    const suspended = await suspendedRefusal();
    if (suspended) return refused(suspended);
    const admin = createAdminClient();
    const row = await ownSubscription(admin, user.id);
    if (!row) return noRenewal(admin, user.id);
    if (row.status === "past_due") return declined(admin, row);

    const renews = row.current_period_end;
    if (!renews || Date.parse(renews) <= Date.now()) return refused(FAILED);
    const message = `Renewal is on. Your next payment is ${formatMoney(row.renewal_amount_cents)} on ${day(renews)}.`;
    if (!row.cancel_at_period_end) return done(message, false);
    if (!(await claimSlot())) return refused(TOO_MANY);

    const by = { actor: "customer" as const, actorUserId: user.id };
    if (!(await resumeSubscription(admin, row, by))) return refused(FAILED);
    const email = buildRenewalResumedEmail(renews, row.renewal_amount_cents);
    after(() => tellMember(admin, row, "renewal_resumed", `resumed:${row.id}`, email));
    return done(message);
  } catch (err) {
    return logFailure("resume", err);
  }
}

export async function changeMembershipPlanAction(raw: unknown): Promise<ManageMembershipResult> {
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) return refused("Check the form and try again.");
  const plan = parsed.data;
  try {
    const user = await signedIn();
    if (!user) return signInFirst;
    const suspended = await suspendedRefusal();
    if (suspended) return refused(suspended);
    const admin = createAdminClient();
    const row = await ownSubscription(admin, user.id);
    if (!row) return noRenewal(admin, user.id);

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
    const changed = await changeRenewalPlan(admin, row, plan, by);
    if (!changed.ok) return refused(changed.message ?? FAILED);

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
    return logFailure("plan change", err);
  }
}
