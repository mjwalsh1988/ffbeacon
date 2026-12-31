/**
 * The emails that confirm a change a member made to their renewal: canceled, turned
 * back on, moved to a smaller plan, or kept on the present one. Each change has its
 * own key, which also says what the change was, so the hourly run can build one that
 * failed again (resendChangeEmail). It is built from what is true then, and is dropped
 * when a later change or event has made it untrue.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  buildPlanChangeEmail,
  buildPlanKeptEmail,
  buildRenewalCanceledEmail,
  buildRenewalResumedEmail,
  type MonthlyStillOn,
} from "@/lib/email/membership-change-emails";
import type { BuiltEmail } from "@/lib/email/order-emails";
import { stripeMode } from "@/lib/stripe/client";
import { sendMembershipEmail, type ChangeTemplate, type UnsentEmail } from "./notify";
import { accessOutline, activePeriod, type AccessOutline } from "./periods";
import { scheduledEnd } from "./season-switch";
import { loadPeriods } from "./store";
import type { SubscriptionRow } from "./stripe";
import { PLAN_RANK, type MembershipPeriod, type MembershipPlan } from "./types";
import { loadWaitingRenewal } from "./waiting-renewal";

type Client = SupabaseClient<Database>;

/** Plans as they read in a sentence. */
export const PLAN_WORDS: Record<MembershipPlan, string> = {
  monthly: "monthly",
  season: "the season pass",
  yearly: "yearly",
};

const LIVE = ["pending", "active", "past_due"];

/** The member's access, falling back to the renewal's own date when no period is found. */
export function accessBeside(
  periods: MembershipPeriod[],
  row: SubscriptionRow | null,
  paidThrough: string | null,
  now: Date = new Date(),
): AccessOutline {
  const access = accessOutline(periods, now, paidThrough);
  if (access.endsAt || access.next) return access;
  return { endsAt: row?.current_period_end ?? null, next: null };
}

/** What monthly still charges once the season pass renewal is off, or null when it is off too. */
export function monthlyLeftOn(
  row: SubscriptionRow | null,
  now: Date = new Date(),
): MonthlyStillOn | null {
  if (!row) return null;
  const stopsAt = scheduledEnd(row);
  // A declined card is still being tried, whatever the flag says.
  const declinedNow = row.status === "past_due";
  if (!stopsAt && row.cancel_at_period_end && !declinedNow) return null;
  const next = declinedNow ? null : row.current_period_end;
  const ahead = next !== null && Date.parse(next) > now.getTime();
  return {
    stopsAt,
    charge: ahead ? { renewsAt: next, amountCents: row.renewal_amount_cents } : null,
  };
}

interface Change {
  template: ChangeTemplate;
  /** The cancel's scope, the plan moved to or kept, or "on" for a resume. */
  detail: string;
  /** The renewal, or for the scope "season" the season pass's order. */
  id: string;
}

/** Send one email for one change. A failure is recorded and never undoes the change. */
export async function sendChangeEmail(
  admin: Client,
  who: { userId: string; subscriptionId: string | null },
  { template, detail, id }: Change,
  email: BuiltEmail,
): Promise<void> {
  try {
    const key = `${template}:${detail}:${id}:${Date.now()}`;
    await sendMembershipEmail(admin, { ...who, template, key, email });
  } catch (err) {
    console.error("[membership] email failed", id, err instanceof Error ? err.message : err);
  }
}

/** True when the member or the admin has changed the renewal again since the email. */
async function changedSince(admin: Client, subscriptionId: string, sinceIso: string) {
  const { data, error } = await admin
    .from("membership_events")
    .select("id")
    .eq("subscription_id", subscriptionId)
    .in("kind", ["renewal_turned_off", "renewal_turned_on", "plan_changed"])
    .gt("created_at", sinceIso)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

/** The season pass renewal stopped by itself. Stopping it is for good. */
async function seasonStoppedEmail(
  admin: Client,
  userId: string,
  orderId: string,
  now: Date,
): Promise<BuiltEmail | null> {
  const [order, live] = await Promise.all([
    admin
      .from("orders")
      .select("context, payment_status, livemode")
      .eq("id", orderId)
      .eq("user_id", userId)
      .maybeSingle(),
    admin
      .from("membership_subscriptions")
      .select("*")
      .eq("user_id", userId)
      .in("status", LIVE)
      .maybeSingle(),
  ]);
  if (order.error) throw new Error(order.error.message);
  if (live.error) throw new Error(live.error.message);
  if (!order.data || stripeMode(order.data.livemode) === "other") return null;
  // Refunded since, or not stopped after all.
  if (order.data.payment_status !== "paid") return null;
  if ((order.data.context as { autoRenew?: boolean } | null)?.autoRenew !== false) return null;
  // Another plan was bought since, or monthly is off only until a chargeback closes.
  if (live.data && (live.data.plan !== "monthly" || live.data.renewal_held_at)) return null;
  const access = accessBeside(await loadPeriods(admin, userId), live.data, null, now);
  const monthlyStillOn = monthlyLeftOn(live.data, now);
  return buildRenewalCanceledEmail(
    { scope: "season", access, seasonStillOn: null, monthlyStillOn },
    now,
  );
}

/** The email for a change to a live renewal, or null when it is no longer true. */
async function renewalEmail(
  admin: Client,
  row: SubscriptionRow,
  template: ChangeTemplate,
  detail: string,
  now: Date,
): Promise<BuiltEmail | null> {
  // One that has ended has its own email, a declined one may still be charged, and
  // one held for a chargeback is not as the member left it.
  if (row.status !== "active" || row.renewal_held_at || scheduledEnd(row)) return null;
  if (template === "renewal_canceled") {
    if (!row.cancel_at_period_end || (detail !== "current" && detail !== "both")) return null;
    const periods = await loadPeriods(admin, row.user_id);
    return buildRenewalCanceledEmail(
      {
        scope: detail,
        access: accessBeside(periods, row, null, now),
        seasonStillOn: await loadWaitingRenewal(admin, row.user_id, now),
      },
      now,
    );
  }

  const renews = row.current_period_end;
  if (row.cancel_at_period_end || !renews || Date.parse(renews) <= now.getTime()) return null;
  if (template === "renewal_resumed") {
    return buildRenewalResumedEmail(renews, row.renewal_amount_cents);
  }
  if (row.plan !== detail) return null;
  const plan = row.plan as MembershipPlan;
  const terms = {
    plan: PLAN_WORDS[plan],
    effectiveIso: renews,
    amountCents: row.renewal_amount_cents,
  };
  if (template === "plan_kept") return buildPlanKeptEmail(terms);
  // Once the smaller plan has started, the change is no longer to come.
  const current = activePeriod(await loadPeriods(admin, row.user_id), now);
  if (!current || current.plan === "comp" || PLAN_RANK[current.plan] <= PLAN_RANK[plan]) return null;
  return buildPlanChangeEmail(terms);
}

/** Send one again under its own key. False when it is no longer true or not ours. */
export async function resendChangeEmail(
  admin: Client,
  unsent: UnsentEmail & { template: ChangeTemplate },
  now: Date,
): Promise<boolean> {
  const { key, template, userId, subscriptionId } = unsent;
  const [, detail, id] = key.split(":");
  let email: BuiltEmail | null = null;
  if (template === "renewal_canceled" && detail === "season") {
    email = await seasonStoppedEmail(admin, userId, id, now);
  } else {
    const { data: row, error } = await admin
      .from("membership_subscriptions")
      .select("*")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row || stripeMode(row.livemode) === "other") return false;
    if (await changedSince(admin, id, unsent.firstAt)) return false;
    email = await renewalEmail(admin, row, template, detail, now);
  }
  if (!email) return false;
  await sendMembershipEmail(admin, { userId, subscriptionId, template, key, email });
  return true;
}
