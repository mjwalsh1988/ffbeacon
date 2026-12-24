/**
 * The email that says a renewal held for a chargeback is back on. The history entry
 * written when the hold is lifted carries the email's key, so the hourly run can
 * find one that never went out, whether every try failed or the run died before the
 * first. After RETRY_DAYS the admin is told, once.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import type { Database } from "@/lib/database.types";
import { buildAdminRenewalOnEmail } from "@/lib/email/membership-admin-change-emails";
import { SITE } from "@/lib/site";
import { stripeMode } from "@/lib/stripe/client";
import { recordMembershipEvent } from "./events";
import { notifyMembershipAdmin, sendMembershipEmail } from "./notify";
import { scheduledEnd } from "./season-switch";
import type { SubscriptionRow } from "./stripe";

type Client = SupabaseClient<Database>;

export const HOLD_LIFTED = "chargeback_renewal_resumed";
const GAVE_UP = "chargeback_email_unsent";

const DAY_MS = 86_400_000;
const PAGE = 500;
const KEYS = 50;
const RETRY_DAYS = 3;
/** Longer than the retries, so hours without a run do not hide one from the admin. */
const LOOK_BACK_DAYS = 14;
/** A claim this new may still be sending. */
const FRESH_CLAIM_MS = 60 * 60 * 1000;

/** One email for each hold, whichever run sends it. */
export const holdLiftedKey = (row: Pick<SubscriptionRow, "id" | "renewal_held_at">) =>
  `hold-lifted:${row.id}:${Date.parse(row.renewal_held_at as string)}`;

export async function sendHoldLiftedEmail(
  admin: Client,
  row: SubscriptionRow,
  key: string,
): Promise<void> {
  if (!row.current_period_end) return;
  await sendMembershipEmail(admin, {
    userId: row.user_id,
    subscriptionId: row.id,
    template: "admin_renewal_on",
    key,
    email: buildAdminRenewalOnEmail({
      renewsAt: row.current_period_end,
      amountCents: row.renewal_amount_cents,
      stopsAt: scheduledEnd(row),
      afterDispute: true,
    }),
  });
}

export interface UnsentHoldEmail {
  key: string;
  subscriptionId: string;
  /** Every try is used up, so it goes to the admin. */
  expired: boolean;
}

/** The lifted holds whose email never went out, oldest first. */
export async function unsentHoldEmails(admin: Client, now: Date): Promise<UnsentHoldEmail[]> {
  const found: UnsentHoldEmail[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("membership_events")
      .select("id, subscription_id, data, created_at")
      .eq("kind", HOLD_LIFTED)
      .gte("created_at", new Date(now.getTime() - LOOK_BACK_DAYS * DAY_MS).toISOString())
      .order("created_at")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const { key } = (row.data ?? {}) as { key?: string };
      if (!key || !row.subscription_id) continue;
      const expired = Date.parse(row.created_at) <= now.getTime() - RETRY_DAYS * DAY_MS;
      found.push({ key, subscriptionId: row.subscription_id, expired });
    }
    if ((data?.length ?? 0) < PAGE) break;
  }

  const settled = new Set<string>();
  for (let at = 0; at < found.length; at += KEYS) {
    const keys = found.slice(at, at + KEYS).map((email) => email.key);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin
        .from("membership_events")
        .select("id, kind, data, created_at")
        .in("kind", ["email_sent", GAVE_UP])
        .in("data->>key", keys)
        .order("created_at")
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const row of data ?? []) {
        const { key, status } = (row.data ?? {}) as { key?: string; status?: string };
        const sending =
          status === "sending" && Date.parse(row.created_at) > now.getTime() - FRESH_CLAIM_MS;
        if (key && (row.kind === GAVE_UP || status === "sent" || status === "skipped" || sending)) {
          settled.add(key);
        }
      }
      if ((data?.length ?? 0) < PAGE) break;
    }
  }
  return found.filter((email) => !settled.has(email.key));
}

/** Send one again, or tell the admin. False when it is no longer true or not ours. */
export async function resendHoldEmail(admin: Client, email: UnsentHoldEmail): Promise<boolean> {
  const { data: row, error } = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("id", email.subscriptionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row || stripeMode(row.livemode) === "other") return false;
  if (row.status !== "active" || row.cancel_at_period_end || row.renewal_held_at) return false;
  if (!email.expired) {
    await sendHoldLiftedEmail(admin, row, email.key);
    return true;
  }

  // Recorded only once it is sent, so a notice that failed is tried again.
  const told = await notifyMembershipAdmin(await loadCommerceSettings(admin), {
    subject: "A member was not told their renewal is back on",
    lines: [
      "A chargeback closed without a loss and the member's renewal was turned back on, but the email that tells them could not be sent for three days.",
      `Write to them yourself. Their page: ${SITE.url.replace(/\/+$/, "")}/admin/membership/${row.user_id}`,
    ],
  });
  if (!told) throw new Error("The admin could not be told of an unsent email.");
  const noted = await recordMembershipEvent(admin, {
    userId: row.user_id,
    kind: GAVE_UP,
    subscriptionId: row.id,
    title: "The email that renewal is back on could not be sent",
    note: "It was tried for three days. Write to the member yourself.",
    data: { key: email.key },
  });
  if (!noted) throw new Error("The unsent email could not be recorded.");
  return false;
}
