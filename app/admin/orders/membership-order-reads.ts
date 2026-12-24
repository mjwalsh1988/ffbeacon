/**
 * Service-role reads the admin order page and its actions share for a membership
 * order. Callers have already passed requireAdmin. Every read throws on failure,
 * so a failed read is never mistaken for "nothing there".
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { CREDIT_KEPT_KIND } from "@/lib/membership/grants";
import type { MembershipContext } from "@/lib/membership/types";

type Client = SupabaseClient<Database>;

export const LATE_PAYMENT_EMAIL_KIND = "late_payment_email";

export interface CreditAlreadyGiven {
  /** Null when the upgrade order could not be found. */
  creditCents: number | null;
  upgradeOrderNumber: string | null;
}

/** Null unless an upgrade ended this order's access and credited its unused time. */
export async function loadCreditAlreadyGiven(
  admin: Client,
  orderId: string,
): Promise<CreditAlreadyGiven | null> {
  const period = await admin
    .from("membership_periods")
    .select("revoked_reason, replaced_by_order_id")
    .eq("order_id", orderId)
    .maybeSingle();
  if (period.error) throw new Error(period.error.message);
  if (period.data?.revoked_reason !== "upgrade") return null;

  const upgradeId = period.data.replaced_by_order_id;
  if (!upgradeId) return { creditCents: null, upgradeOrderNumber: null };
  const upgrade = await admin
    .from("orders")
    .select("order_number, context")
    .eq("id", upgradeId)
    .maybeSingle();
  if (upgrade.error) throw new Error(upgrade.error.message);
  const context = upgrade.data?.context as unknown as Partial<MembershipContext> | null | undefined;
  return {
    creditCents: context?.creditCents ?? null,
    upgradeOrderNumber: upgrade.data?.order_number ?? null,
  };
}

export interface MembershipNotice {
  id: string;
  kind: string;
  title: string;
  note: string | null;
  created_at: string;
}

/** The events the admin order page shows: warnings, and the late payment email. */
export async function loadMembershipNotices(
  admin: Client,
  orderId: string,
): Promise<MembershipNotice[]> {
  const { data, error } = await admin
    .from("membership_events")
    .select("id, kind, title, note, created_at")
    .eq("order_id", orderId)
    .in("kind", [
      "refund_after_upgrade",
      "credit_conflict",
      CREDIT_KEPT_KIND,
      LATE_PAYMENT_EMAIL_KIND,
    ])
    .order("created_at")
    .order("id")
    .limit(50);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Which of this account's review codes an upgrade swapped for a newer one. */
export async function loadReplacedCodes(admin: Client, userId: string): Promise<Set<string>> {
  const { data, error } = await admin
    .from("membership_events")
    .select("data")
    .eq("user_id", userId)
    .eq("kind", "codes_replaced")
    .order("created_at")
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  return new Set(
    (data ?? []).flatMap((row) => (row.data as { codes?: string[] } | null)?.codes ?? []),
  );
}
