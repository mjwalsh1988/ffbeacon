/**
 * Whether an account has a chargeback open on a membership payment, and what is
 * said while it has. The first payment and every renewal payment are orders with
 * their own payment intent, so the order is where a chargeback is recorded and
 * this is the one read of it. A customer may not read those columns, so it needs
 * the service role client. An order of the other Stripe mode never counts.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { stripeMode } from "@/lib/stripe/client";

type Client = SupabaseClient<Database>;

/** The member's words. They opened it with their bank, so nothing is said about why. */
export const RENEWAL_HELD =
  "Renewal is stopped while a payment dispute with your bank is open.";
/** For a member whose season pass has a renewal of its own, which is not stopped. */
export const MONTHLY_RENEWAL_HELD =
  "Your monthly renewal is stopped while a payment dispute with your bank is open.";
export const RENEWAL_HELD_NO_CHANGE = `${RENEWAL_HELD} You can change your renewal once it is closed.`;

/** "You can pay with PayPal or Venmo now.", or nothing when neither is switched on. */
export const payOtherWay = (words: string) => (words ? ` You can pay with ${words} now.` : "");

/** `words` names the switched on methods that charge no card (manual-words.ts). */
export const cardPurchaseHeld = (words: string) =>
  `You cannot start a plan that renews by card while a payment dispute with your bank is open. Card payment opens again once it is closed.${payOtherWay(words)}`;

export const RENEWAL_HELD_ADMIN =
  "This account has a chargeback open on a membership payment, so its renewal stays off until the chargeback closes.";

/** The membership orders with an open chargeback, oldest first. Throws on a failed read. */
export async function openChargebackOrders(admin: Client, userId: string): Promise<string[]> {
  const { data, error } = await admin
    .from("orders")
    .select("id, livemode")
    .eq("user_id", userId)
    .eq("context->>kind", "membership")
    .eq("dispute_status", "open")
    .order("disputed_at")
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).filter((o) => stripeMode(o.livemode) !== "other").map((o) => o.id);
}

export async function hasOpenChargeback(admin: Client, userId: string): Promise<boolean> {
  return (await openChargebackOrders(admin, userId)).length > 0;
}
