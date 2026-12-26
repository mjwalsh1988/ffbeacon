/**
 * Whether an account has a chargeback open on a membership payment, or has lost
 * one, and what is said when it has. The first payment and every renewal payment
 * are orders with their own payment intent, so the order is where a chargeback is
 * recorded and this is the one read of it. A customer may not read those columns,
 * so it needs the service role client. An order of the other Stripe mode never
 * counts.
 *
 * A LOST ONE TURNS CARD PAYMENTS OFF for the account until an admin allows them
 * (owner decision, 2026-12-24): no plan by card, no renewal turned back on, no plan
 * change. There is no column for it. It follows from the lost chargebacks and the
 * latest of the admin's two events in membership_events, which only the service
 * role can read or write. An event keeps the Stripe mode it was made in, and one of
 * the other mode never counts. Allowing names the chargebacks it covers, so one lost
 * later turns card payments off again. A failed read throws, so nothing is
 * allowed on a guess.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { SELLER_EMAIL } from "@/lib/commerce/constants";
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
  `You cannot start a plan that renews by card or bank while a payment dispute with your bank is open. Card and bank payments open again once it is closed.${payOtherWay(words)}`;

export const RENEWAL_HELD_ADMIN =
  "This account has a chargeback open on a membership payment, so its renewal stays off until the chargeback closes.";

export const ASK_US = `To ask about it, reply to your order email or write to ${SELLER_EMAIL}.`;

/** The member's words once card payments are off. They blame nobody. */
export const CARD_OFF = `Beacon Plus card and bank purchases and renewals are off on this account. ${ASK_US}`;
/**
 * The same beside a renewal that still runs, which the block does not end. `stays` is
 * false for one that will not go on by itself: declined, or set to stop for a season.
 */
export const cardOffRenewalOn = (stays: boolean) =>
  `New card and bank payments for Beacon Plus are off on this account, and so are plan changes by card or bank. ${stays ? "Your current renewal stays on until you cancel it. " : ""}${ASK_US}`;

export const CARD_OFF_ADMIN =
  "This account lost a chargeback on a membership payment, so card payments are off. Allow card payments on the member's page first.";

/** The history entries that hold the admin's choice. Read as state, so never renamed. */
export const CARD_BLOCK_EVENTS = {
  lifted: "card_block_lifted",
  restored: "card_block_restored",
} as const;

async function membershipDisputes(admin: Client, userId: string, status: "open" | "lost") {
  const { data, error } = await admin
    .from("orders")
    .select("id, livemode, dispute_id")
    .eq("user_id", userId)
    .eq("context->>kind", "membership")
    .eq("dispute_status", status)
    .order("disputed_at")
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).filter((o) => stripeMode(o.livemode) !== "other");
}

/** The membership orders with an open chargeback, oldest first. Throws on a failed read. */
export async function openChargebackOrders(admin: Client, userId: string): Promise<string[]> {
  return (await membershipDisputes(admin, userId, "open")).map((o) => o.id);
}

export async function hasOpenChargeback(admin: Client, userId: string): Promise<boolean> {
  return (await openChargebackOrders(admin, userId)).length > 0;
}

export interface CardBlock {
  /** Every lost membership chargeback, by its Stripe id. */
  lost: string[];
  blocked: boolean;
}

/** Whether a lost chargeback keeps card payments off now. Throws on a failed read. */
export async function readCardBlock(admin: Client, userId: string): Promise<CardBlock> {
  const lost = (await membershipDisputes(admin, userId, "lost")).map((o) => o.dispute_id ?? o.id);
  if (lost.length === 0) return { lost, blocked: false };
  const { data, error } = await admin
    .from("membership_events")
    .select("kind, data")
    .eq("user_id", userId)
    .in("kind", Object.values(CARD_BLOCK_EVENTS))
    .order("created_at", { ascending: false })
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  const latest = (data ?? []).find(
    (e) => stripeMode((e.data as { livemode?: boolean | null } | null)?.livemode) !== "other",
  );
  const covered =
    latest?.kind === CARD_BLOCK_EVENTS.lifted
      ? ((latest.data as { disputes?: string[] } | null)?.disputes ?? [])
      : [];
  return { lost, blocked: lost.some((id) => !covered.includes(id)) };
}

/** Why this account may start no card charge now: a lost chargeback, an open one, or null. */
export type CardHold = "lost" | "open" | null;

/** Lost comes first: its words stay true once an open one has closed. */
export async function readCardHold(admin: Client, userId: string): Promise<CardHold> {
  const [open, { blocked }] = await Promise.all([
    hasOpenChargeback(admin, userId),
    readCardBlock(admin, userId),
  ]);
  return blocked ? "lost" : open ? "open" : null;
}

/** `words` names the switched on methods that charge no card (manual-words.ts). */
export const cardPurchaseRefusal = (hold: "lost" | "open", words: string) =>
  hold === "lost" ? `${CARD_OFF}${payOtherWay(words)}` : cardPurchaseHeld(words);

export const renewalRefusal = (hold: "lost" | "open") =>
  hold === "lost" ? CARD_OFF : RENEWAL_HELD_NO_CHANGE;

export const renewalRefusalAdmin = (hold: "lost" | "open") =>
  hold === "lost" ? CARD_OFF_ADMIN : RENEWAL_HELD_ADMIN;
