/**
 * The membership audit trail and analytics feed. Service role only, so anything
 * here is for the admin. A failed write is logged and never stops the caller;
 * recordMembershipEvent also says whether it worked.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";

type Client = SupabaseClient<Database>;

export interface MembershipEventInput {
  userId: string | null;
  kind: string;
  title: string;
  actor?: "system" | "admin" | "customer";
  actorUserId?: string | null;
  subscriptionId?: string | null;
  periodId?: string | null;
  orderId?: string | null;
  note?: string | null;
  data?: Record<string, unknown> | null;
}

/**
 * Marks a failed cancel as a lost chargeback's. It is stored with the reason
 * "refund", and unlike a refund's it is dropped once the renewal is kept on again.
 */
export const LOST_CHARGEBACK = "chargeback_lost";

/** A card the member added was tried for an overdue renewal. data.outcome says how it went. */
export const PAID_WITH_NEW_CARD = "renewal_paid_new_card";

/** What the member or the admin does that takes back an earlier stop. */
export const KEPT_ON_KINDS = ["renewal_turned_on", PAID_WITH_NEW_CARD];

/**
 * When the choice behind one of KEPT_ON_KINDS was made, in ms. For a new card that is
 * when it was added: a card added before a stop, and only charged after it, is no
 * change of mind.
 */
export function keptOnAt(event: { created_at: string; data?: unknown }): number {
  const { cardAddedAt } = (event.data ?? {}) as { cardAddedAt?: unknown };
  return Date.parse(typeof cardAddedAt === "string" ? cardAddedAt : event.created_at);
}

/**
 * A new card that was refused. The member can still pay on Stripe's own page, so it
 * counts as keeping the renewal on only once the renewal is paid.
 */
export const cardRefused = (event: { data?: unknown }): boolean =>
  (event.data as { outcome?: unknown } | null | undefined)?.outcome === "declined";

/** Whether a renewal was kept on by such a choice after `since`. Throws on a failed read. */
export async function keptOnSince(
  admin: Client,
  subscriptionId: string,
  since: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from("membership_events")
    .select("created_at, data")
    .in("kind", KEPT_ON_KINDS)
    .eq("subscription_id", subscriptionId)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).some((event) => !cardRefused(event) && keptOnAt(event) > Date.parse(since));
}

/** Write one event. False when it could not be saved. */
export async function recordMembershipEvent(
  admin: Client,
  event: MembershipEventInput,
): Promise<boolean> {
  try {
    const { error } = await admin.from("membership_events").insert({
      user_id: event.userId,
      kind: event.kind,
      actor: event.actor ?? "system",
      actor_user_id: event.actorUserId ?? null,
      subscription_id: event.subscriptionId ?? null,
      period_id: event.periodId ?? null,
      order_id: event.orderId ?? null,
      title: event.title.slice(0, 160),
      note: event.note ? event.note.slice(0, 2000) : null,
      data: (event.data ?? null) as Json,
    });
    if (!error) return true;
    console.error("[membership] event write failed", event.kind, error.message);
  } catch (err) {
    console.error("[membership] event write failed", event.kind, err);
  }
  return false;
}

export async function insertMembershipEvent(
  admin: Client,
  event: MembershipEventInput,
): Promise<void> {
  await recordMembershipEvent(admin, event);
}
