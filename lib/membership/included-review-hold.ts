/**
 * An included review's code waits while a Beacon Plus order that was priced on it
 * being unused can still be paid. That order credits the pass in full, so using
 * the code first would give the member the review and its value.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Coupon } from "@/lib/commerce/types";
import type { Database } from "@/lib/database.types";
import { includesFreeReview } from "./perks";
import type { MembershipContext } from "./types";

export const FINISH_MEMBERSHIP_FIRST = "Finish or cancel your Beacon Plus order first.";
export const MEMBERSHIP_NOT_CHECKED =
  "We could not check your Beacon Plus orders, so your code was not used. Try again in a moment.";

type StoredContext = Partial<MembershipContext> | null;

async function isHeld(
  admin: SupabaseClient<Database>,
  sourceOrderId: string,
  userId: string,
): Promise<boolean> {
  const open = await admin
    .from("orders")
    .select("context")
    .eq("user_id", userId)
    .eq("context->>kind", "membership")
    .in("payment_status", ["unpaid", "awaiting_confirmation"])
    // At most one can be open besides a renewal being recorded.
    .limit(50);
  if (open.error) throw new Error(open.error.message);
  const replaced = (open.data ?? []).flatMap(
    (o) => (o.context as unknown as StoredContext)?.replacesPeriodIds ?? [],
  );
  if (replaced.length === 0) return false;

  const [period, source] = await Promise.all([
    admin.from("membership_periods").select("id").eq("order_id", sourceOrderId).maybeSingle(),
    admin.from("orders").select("context").eq("id", sourceOrderId).maybeSingle(),
  ]);
  if (period.error) throw new Error(period.error.message);
  if (source.error) throw new Error(source.error.message);
  if (!period.data || !replaced.includes(period.data.id)) return false;
  // A review that was bought was never part of the credit, so it can be used.
  return includesFreeReview(source.data?.context as unknown as StoredContext);
}

/** Why this code cannot be used on a review now, or null. A failed read is a refusal. */
export async function includedReviewRefusal(
  admin: SupabaseClient<Database>,
  coupon: Pick<Coupon, "source_order_id">,
  userId: string,
): Promise<string | null> {
  if (!coupon.source_order_id) return null;
  try {
    return (await isHeld(admin, coupon.source_order_id, userId)) ? FINISH_MEMBERSHIP_FIRST : null;
  } catch (err) {
    console.error("[orders] included review check failed", err instanceof Error ? err.message : err);
    return MEMBERSHIP_NOT_CHECKED;
  }
}
