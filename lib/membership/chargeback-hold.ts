import "server-only";

/**
 * An open chargeback stops the account's card renewal until it closes (owner
 * decision, 2026-12-23). Access already paid for is not touched here.
 *
 * TWO FACTS DECIDE EVERYTHING, so a missed or repeated event does no harm: the
 * account's open chargebacks (open-chargebacks.ts), and renewal_held_at on the
 * renewal, set only while the site is the one that stopped it. A member or an
 * admin who asks for the renewal to stop clears that mark, and then nothing here
 * turns it back on. Whatever else ends the renewal clears it too, and its reason stands:
 * an upgrade in the same second as the chargeback is not put down to the chargeback.
 *
 *   open, renewal on         mark it, and set it to stop at the period end
 *   none open, marked        turn it back on and email the member, or record that
 *                            it had already ended. For an account whose card payments
 *                            an earlier loss turned off, only take the mark off
 *   lost                     take the mark off; every renewal stays off, one still
 *                            to be set up included
 *
 * settleChargebackHolds is run by the webhook and again by the hourly run, which
 * also catches a renewal set up while a chargeback was open, a Stripe call that
 * failed, and one whose answer never came. The mark is written before Stripe is
 * asked, so a failed stop is known to be owed.
 *
 * A renewal whose charge has already started, or was declined, cannot be left to
 * the period end without the card being tried again. It is ended at once, as when
 * a member cancels it, and does not come back. Monthly in its last short month
 * before a season reads as set to stop while that month's charge is still a draft,
 * so its invoices are looked at as well.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { stripeMode } from "@/lib/stripe/client";
import { insertMembershipEvent, LOST_CHARGEBACK } from "./events";
import { HOLD_LIFTED, holdLiftedKey, sendHoldLiftedEmail } from "./hold-emails";
import { openChargebackOrders, readCardBlock } from "./open-chargebacks";
import { scheduledEnd } from "./season-switch";
import {
  cancelRenewal,
  hasUnsettledInvoice,
  noteCancelFailed,
  resumeHeldRenewal,
  type SubscriptionRow,
} from "./stripe";
import { loadWaitingRenewal, stopWaitingRenewal } from "./waiting-renewal";

type Client = SupabaseClient<Database>;
type FollowUp = () => Promise<void>;

/** The history entries, all for the admin only. */
export const HOLD_EVENTS = {
  stopped: "chargeback_renewal_stopped",
  resumed: HOLD_LIFTED,
  over: "chargeback_renewal_over",
  lost: "chargeback_renewal_stays_off",
} as const;

/** A renewal this close to its date may already be charged or ended at Stripe. */
const MARGIN_MS = 60_000;

/** The account's renewals of this Stripe mode that run, or that the site holds. */
async function renewalsOf(admin: Client, userId: string): Promise<SubscriptionRow[]> {
  const { data, error } = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).filter(
    (row) =>
      stripeMode(row.livemode) !== "other" && (row.status !== "canceled" || row.renewal_held_at),
  );
}

/** One still being set up is left to the next hourly run: its charge is far off. */
const runs = (row: SubscriptionRow) => row.status === "active" || row.status === "past_due";

/** True when Stripe may still charge this renewal as it stands. */
const mayCharge = (row: SubscriptionRow) =>
  runs(row) && (!row.cancel_at_period_end || row.status === "past_due");

/** True when monthly set to stop for a season still has its last charge to come. */
async function lastChargeWaits(row: SubscriptionRow): Promise<boolean> {
  if (row.status !== "active" || !row.cancel_at_period_end || row.renewal_held_at) return false;
  if (!scheduledEnd(row) || !row.stripe_subscription_id) return false;
  return hasUnsettledInvoice(row.stripe_subscription_id);
}

/** Take the mark off. False when somebody else has. */
async function clearHold(admin: Client, row: SubscriptionRow): Promise<boolean> {
  const { data, error } = await admin
    .from("membership_subscriptions")
    .update({ renewal_held_at: null })
    .eq("id", row.id)
    .eq("renewal_held_at", row.renewal_held_at as string)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data !== null;
}

/** Mark the renewal as held. Null when it was changed since it was read. */
async function markHeld(admin: Client, row: SubscriptionRow): Promise<SubscriptionRow | null> {
  const { data, error } = await admin
    .from("membership_subscriptions")
    // The request date is what says our stop went through, so it starts empty.
    .update({ renewal_held_at: new Date().toISOString(), cancel_requested_at: null })
    .eq("id", row.id)
    .eq("status", row.status)
    .eq("cancel_at_period_end", row.cancel_at_period_end)
    .is("renewal_held_at", null)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function stopRenewal(admin: Client, row: SubscriptionRow, orderId: string): Promise<void> {
  const held = row.renewal_held_at ? row : await markHeld(admin, row);
  if (!held) return;
  const stopped = await cancelRenewal(admin, held, { actor: "system" }, true);
  if (!stopped.ok) {
    throw new Error("Stripe did not confirm the stop of a renewal with an open chargeback.");
  }
  if (stopped.elsewhere) return;
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: HOLD_EVENTS.stopped,
    subscriptionId: row.id,
    orderId,
    title: stopped.atOnce
      ? "Renewal ended because a chargeback is open"
      : "Renewal stopped while a chargeback is open",
    note: stopped.atOnce
      ? "Its card charge had started or been declined, so it could not wait for the end of the paid period. It does not come back if the chargeback is won. The member can buy again then."
      : "Access already paid for stays on. The renewal is turned back on if the chargeback closes without a loss.",
  });
}

async function turnBackOn(admin: Client, row: SubscriptionRow): Promise<FollowUp | null> {
  // Asked even when our row says it is on: the answer to our stop may be what was
  // lost, and Stripe would then still have it set to stop.
  const result = await resumeHeldRenewal(admin, row);
  if (result === "failed") {
    throw new Error("Stripe did not confirm turning a held renewal back on.");
  }
  if (result === "changed") return null;
  // One that opened while Stripe was asked found the renewal held already and left
  // it alone, so it is held again here and the member is told nothing. The mark is
  // already gone, so no later run comes back here: when this read fails the renewal is
  // taken to be on, as it is, and one that did open is held by the hourly run.
  const [opened] = await openChargebackOrders(admin, row.user_id).catch((err) => {
    console.error("[membership] chargebacks not read again", row.id, err);
    return [] as string[];
  });
  if (opened) {
    const now = (await renewalsOf(admin, row.user_id)).find((r) => r.id === row.id);
    if (now && mayCharge(now)) await stopRenewal(admin, now, opened);
    return null;
  }
  // As far as anyone could see it was never off, so there is nothing to tell.
  if (!row.cancel_at_period_end && !row.cancel_requested_at) return null;
  const key = holdLiftedKey(row);
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: HOLD_EVENTS.resumed,
    subscriptionId: row.id,
    title: "Renewal turned back on: the chargeback closed without a loss",
    // The hourly run looks for an email under this key (hold-emails.ts).
    data: { key },
  });
  return () => sendHoldLiftedEmail(admin, row, key);
}

/**
 * Stop a renewal for good: at Stripe when it may still charge, and with the mark off,
 * so nothing turns it back on.
 */
async function keepOff(
  admin: Client,
  row: SubscriptionRow,
  orderId: string | null,
  title: string,
): Promise<void> {
  const starting = row.status === "pending";
  // An invoice list that cannot be read is no reason to let the charge go out.
  const stops = starting || mayCharge(row) || (await lastChargeWaits(row).catch(() => true));
  if (!stops && !row.renewal_held_at) return;
  if (stops) {
    const stopped = await cancelRenewal(admin, row, { actor: "system" }, true);
    if (stopped.ok && stopped.elsewhere) {
      // Ended by another path. A mark left on it would be read by the next
      // hourly run as a hold that ended before the chargeback was settled.
      const cleared = await admin
        .from("membership_subscriptions")
        .update({ renewal_held_at: null })
        .eq("id", row.id)
        .not("renewal_held_at", "is", null);
      if (cleared.error) throw new Error(cleared.error.message);
      return;
    }
    if (!stopped.ok) {
      await noteCancelFailed(admin, {
        userId: row.user_id,
        subscriptionId: row.id,
        orderId,
        reason: "refund",
        cause: LOST_CHARGEBACK,
      });
    }
  }
  const lifted = await admin
    .from("membership_subscriptions")
    .update({ renewal_held_at: null })
    .eq("id", row.id);
  if (lifted.error) throw new Error(lifted.error.message);
  // Read when the period ends, so it is not put down to the member. One written by
  // another path since the row was read stands.
  const { error } = await admin
    .from("membership_subscriptions")
    .update({ cancel_reason: "admin" })
    .eq("id", row.id)
    .is("cancel_reason", null);
  if (error) throw new Error(error.message);
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: HOLD_EVENTS.lost,
    subscriptionId: row.id,
    orderId,
    title,
  });
}

async function liftHold(admin: Client, row: SubscriptionRow): Promise<FollowUp | null> {
  if (row.status === "canceled") {
    if (!(await clearHold(admin, row))) return null;
    await insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: HOLD_EVENTS.over,
      subscriptionId: row.id,
      title: "The renewal ended before the chargeback was settled",
      note: "Nothing was restarted. The member can buy a plan again.",
    });
    return null;
  }
  // Another path is ending it (an upgrade, a refund, a plan change) and its
  // cancel at Stripe has not finished. A won dispute does not bring it back.
  if (row.cancel_reason && row.cancel_reason !== "admin") {
    await clearHold(admin, row);
    return null;
  }
  const end = row.current_period_end ? Date.parse(row.current_period_end) : null;
  // It is ending right now. The next run finds it canceled.
  if (row.cancel_at_period_end && (end === null || end <= Date.now() + MARGIN_MS)) return null;
  if ((await readCardBlock(admin, row.user_id)).blocked) {
    await keepOff(
      admin,
      row,
      null,
      "The chargeback closed, but card payments are off for this member, so the renewal stays off",
    );
    return null;
  }
  return turnBackOn(admin, row);
}

/**
 * Bring an account's renewals in line with its open chargebacks. Safe to run at
 * any time and any number of times. The emails are handed back for the caller to
 * send. Throws after trying every renewal when one could not be settled; the
 * hourly run then tries again.
 */
export async function settleChargebackHolds(admin: Client, userId: string): Promise<FollowUp[]> {
  const [open, rows] = await Promise.all([
    openChargebackOrders(admin, userId),
    renewalsOf(admin, userId),
  ]);
  const followUps: FollowUp[] = [];
  const failures: string[] = [];
  for (const row of rows) {
    try {
      if (open.length > 0) {
        // Marked with no request date: the stop, or our record of it, is owed.
        const owed = runs(row) && row.renewal_held_at && !row.cancel_requested_at;
        if (mayCharge(row) || owed || (await lastChargeWaits(row))) {
          await stopRenewal(admin, row, open[0]);
        }
      } else if (row.renewal_held_at) {
        const email = await liftHold(admin, row);
        if (email) followUps.push(email);
      }
    } catch (err) {
      failures.push(`${row.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (failures.length > 0) {
    // An email already earned is sent before the failure is reported.
    for (const send of followUps) await send();
    throw new Error(failures.join("; "));
  }
  return followUps;
}

/**
 * A chargeback was lost: whatever is held stays off for good, and what still runs
 * or is still to be set up is stopped, a season pass renewal waiting for monthly
 * included. What else the member paid for stays, and they can buy again. Called
 * before the result is written on the order, so that no run between the two can take
 * "no longer open" for "won". A failed write throws, and Stripe then sends the event
 * again; a failed Stripe call is left to the hourly cancel retry.
 */
export async function endChargebackHolds(
  admin: Client,
  userId: string,
  orderId: string,
): Promise<void> {
  for (const row of await renewalsOf(admin, userId)) {
    await keepOff(admin, row, orderId, "The chargeback was lost, so the renewal stays off");
  }
  const waiting = await loadWaitingRenewal(admin, userId);
  if (!waiting) return;
  if (!(await stopWaitingRenewal(admin, userId, waiting.orderId, { actor: "system" }))) {
    throw new Error("The season pass renewal of a lost chargeback could not be stopped.");
  }
}

/** Every account with an open membership chargeback or a held renewal. */
export async function accountsWithHolds(admin: Client): Promise<string[]> {
  const PAGE = 500;
  const users = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("orders")
      .select("user_id")
      .eq("context->>kind", "membership")
      .eq("dispute_status", "open")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const { user_id } of data ?? []) if (user_id) users.add(user_id);
    if ((data?.length ?? 0) < PAGE) break;
  }
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("membership_subscriptions")
      .select("user_id")
      .not("renewal_held_at", "is", null)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const { user_id } of data ?? []) users.add(user_id);
    if ((data?.length ?? 0) < PAGE) break;
  }
  return [...users];
}
