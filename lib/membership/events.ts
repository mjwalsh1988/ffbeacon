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
