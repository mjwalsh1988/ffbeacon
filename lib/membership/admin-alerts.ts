/**
 * Alerts to the admin that are owed until an email goes out. The event is written
 * with `adminEmailed: false` and set to true once the email was sent. Only an
 * explicit false is owed: an event written before this has no value and was
 * reported at the time.
 *
 * The two upgrade credit alerts are tried again when the hourly run visits their
 * order (grants.ts). The other kinds are tried again by the "admin alerts" step in
 * maintenance.ts, which builds the text from what the event holds.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CommerceSettings } from "@/lib/commerce/default-settings";
import type { Database, Json } from "@/lib/database.types";
import { formatMoney } from "@/lib/commerce/constants";
import { insertMembershipEvent, type MembershipEventInput } from "./events";

type Client = SupabaseClient<Database>;

export interface AlertNotice {
  subject: string;
  lines: string[];
}

export interface AlertEvent {
  id: string;
  data: Record<string, unknown>;
}

export const CODE_NOT_ISSUED_KIND = "code_not_issued";
export const LEFT_RENEWAL_KIND = "smaller_renewal_left";
export const UNRECOGNIZED_KIND = "renewal_unrecognized";

export const isOwed = (data: Record<string, unknown>): boolean => data.adminEmailed === false;

/** The event of this kind that matches, by column or `data->>key`. Throws on a failed read. */
export async function findAlert(
  admin: Client,
  kind: string,
  match: Record<string, string>,
): Promise<AlertEvent | null> {
  let query = admin.from("membership_events").select("id, data").eq("kind", kind);
  for (const [column, value] of Object.entries(match)) query = query.eq(column, value);
  const { data, error } = await query.limit(1);
  if (error) throw new Error(error.message);
  const row = data?.[0];
  return row ? { id: row.id, data: (row.data ?? {}) as Record<string, unknown> } : null;
}

/**
 * Write an event's data back with a new `adminEmailed`. Throws when it cannot be
 * saved. An account deletion may have taken `userId` off since the event was
 * read, so the write only matches while it is still there, and otherwise starts
 * again from the data as it is now. With `onlyOwed` it matches only while the
 * event is still owed, and answers null when another run has settled it.
 */
export async function markAlert(
  admin: Client,
  event: AlertEvent,
  adminEmailed: boolean | null,
  onlyOwed = false,
): Promise<AlertEvent | null> {
  const data = { ...event.data, adminEmailed };
  let query = admin
    .from("membership_events")
    .update({ data: data as Json })
    .eq("id", event.id);
  const { userId } = event.data;
  if (typeof userId === "string") query = query.eq("data->>userId", userId);
  if (onlyOwed) query = query.eq("data->>adminEmailed", "false");
  const written = await query.select("id");
  if (written.error) throw new Error(`The alert was not marked: ${written.error.message}`);
  if (written.data?.length) return { id: event.id, data };
  if (typeof userId !== "string") return onlyOwed ? null : { id: event.id, data };
  const fresh = await admin
    .from("membership_events")
    .select("data")
    .eq("id", event.id)
    .maybeSingle();
  if (fresh.error) throw new Error(`The alert was not marked: ${fresh.error.message}`);
  const now = (fresh.data?.data ?? {}) as Record<string, unknown>;
  // Gone, or still matching the id it was read with: another run settled it.
  if (!fresh.data || now.userId === userId) return null;
  return markAlert(admin, { id: event.id, data: now }, adminEmailed, onlyOwed);
}

/**
 * Send one owed alert. True when the email went out. The event is claimed by a
 * write first: nothing is sent when that fails, so a database that takes no writes
 * cannot have the same email sent every hour, nor when another run has sent it.
 */
export async function sendAlert(
  admin: Client,
  event: AlertEvent,
  notice: AlertNotice,
  settings: CommerceSettings | null = null,
): Promise<boolean> {
  const claimed = await markAlert(admin, event, false, true);
  if (!claimed) return false;
  // Loaded here: the notice module imports the order module, which imports the callers.
  const { notifyMembershipAdmin } = await import("./notify");
  const sent = await notifyMembershipAdmin(settings, notice);
  if (sent) await markAlert(admin, claimed, true);
  return sent;
}

/**
 * Write an order's alert event once, and email it until one attempt succeeds.
 * False when the event could not be saved, so nothing was sent: a caller that
 * will not be run again sends the email itself. A failed send or mark is logged
 * and leaves the alert owed.
 */
export async function alertOncePerOrder(
  admin: Client,
  event: MembershipEventInput & { orderId: string },
  notice: AlertNotice,
): Promise<boolean> {
  const match = { order_id: event.orderId };
  let found = await findAlert(admin, event.kind, match);
  if (!found) {
    await insertMembershipEvent(admin, {
      ...event,
      data: { ...event.data, adminEmailed: false },
    });
    found = await findAlert(admin, event.kind, match);
  }
  if (!found) return false;
  if (!isOwed(found.data)) return true;
  try {
    await sendAlert(admin, found, notice);
  } catch (err) {
    console.error(
      "[membership] alert not finished",
      found.id,
      err instanceof Error ? err.message : err,
    );
  }
  return true;
}

export function codeNotIssuedNotice(orderNumber: string, slug: string): AlertNotice {
  return {
    subject: "A paid member is owed a review code",
    lines: [
      `Order ${orderNumber} is paid and includes a free team review, but no code was made. The review product "${slug}" is missing or switched off.`,
      "Switch that product back on. The hourly check then makes the code and emails it to the member, however long ago they paid. The code's time is counted from the day it is made.",
      "Do not create one by hand, or the member would have two.",
      "If the order page says this order gave no access, settle that first: the code is made only for an order that gave access.",
    ],
  };
}

export function leftRenewalNotice(orderNumber: string): AlertNotice {
  return {
    subject: "A season pass was paid for while monthly still renews",
    lines: [
      `Order ${orderNumber} is a season pass that starts later. Its member started a monthly renewal after placing that order, and was not asked what should happen to it.`,
      "Monthly keeps charging the card until it is turned off. Ask the member what they want, then turn the monthly renewal off from their page under Membership if it should stop.",
    ],
  };
}

export function unrecognizedRenewalNotice(data: Record<string, unknown>): AlertNotice {
  const account = typeof data.userId === "string" ? data.userId : "not named";
  return {
    subject: "A renewal was charged with no membership on record",
    lines: [
      `Stripe charged ${formatMoney(Number(data.paidCents) || 0)} for a Beacon Plus renewal, and this site has no subscription that matches it. No access was given.`,
      `Stripe subscription: ${data.stripeSubscriptionId}. Invoice: ${data.invoiceId}. Account: ${account}.`,
      "Open the subscription in Stripe. Cancel it if it should not be running, and refund the payment if nothing was owed.",
    ],
  };
}
