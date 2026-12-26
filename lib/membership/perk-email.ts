/**
 * The second chance for the email that carries an included review code.
 *
 * The call that makes a code emails it once. When that call dies first, nothing
 * else would send it. Every attempt leaves an E14 "email_sent" event on the
 * order, so a code with no such event was never sent. The hourly housekeeping
 * calls resendMissedPerkCodeEmails.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { couponHasExpired } from "@/lib/commerce/coupon-expiry";
import { countCouponRedemptions } from "@/lib/commerce/coupons";
import { sendPerkCodeEmail } from "@/lib/commerce/orders";
import type { Database } from "@/lib/database.types";

type Client = SupabaseClient<Database>;

const PAGE = 100;
const DAY_MS = 86_400_000;
const LOOK_BACK_DAYS = 30;
/** A code this fresh is still being emailed by the request that made it. */
const SETTLE_MS = 10 * 60 * 1000;
const MAX_FAILED = 5;

export interface MissedPerkEmailOptions {
  now?: Date;
  /** The most emails to send in this run. */
  cap?: number;
  outOfTime?: () => boolean;
}

/** The orders, of these, whose code email went out or has failed too often. */
async function settledOrders(admin: Client, orderIds: string[]): Promise<Set<string>> {
  const settled = new Set<string>();
  const failed = new Map<string, number>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("order_events")
      .select("order_id, data")
      .in("order_id", orderIds)
      .eq("kind", "email_sent")
      .eq("data->>template", "E14")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const event of data ?? []) {
      const count = (failed.get(event.order_id) ?? 0) + 1;
      if ((event.data as { status?: string } | null)?.status !== "failed" || count >= MAX_FAILED) {
        settled.add(event.order_id);
      }
      failed.set(event.order_id, count);
    }
    if ((data?.length ?? 0) < PAGE) return settled;
  }
}

/** Email each unused code that never reached its owner. Returns how many it sent for. */
export async function resendMissedPerkCodeEmails(
  admin: Client,
  options: MissedPerkEmailOptions = {},
): Promise<number> {
  const { now = new Date(), cap = 20, outOfTime = () => false } = options;
  let tried = 0;
  for (let from = 0; !outOfTime(); from += PAGE) {
    const { data, error } = await admin
      .from("coupons")
      .select("id, code, product_id, expires_at, source_order_id")
      .not("source_order_id", "is", null)
      .eq("is_active", true)
      .gte("created_at", new Date(now.getTime() - LOOK_BACK_DAYS * DAY_MS).toISOString())
      .lte("created_at", new Date(now.getTime() - SETTLE_MS).toISOString())
      .order("created_at")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const codes = data ?? [];
    if (codes.length === 0) return tried;

    const settled = await settledOrders(
      admin,
      codes.map((c) => c.source_order_id as string),
    );
    for (const coupon of codes) {
      const orderId = coupon.source_order_id as string;
      if (settled.has(orderId)) continue;
      if (couponHasExpired(coupon.expires_at, now)) continue;
      if (tried >= cap || outOfTime()) return tried;
      // Found and used on the membership page already.
      if ((await countCouponRedemptions(admin, coupon.id)) > 0) continue;
      let reviewName = "Team review";
      if (coupon.product_id) {
        const product = await admin
          .from("products")
          .select("name")
          .eq("id", coupon.product_id)
          .maybeSingle();
        if (product.error) throw new Error(product.error.message);
        reviewName = product.data?.name ?? reviewName;
      }
      tried += 1;
      await sendPerkCodeEmail(admin, orderId, {
        code: coupon.code,
        expiresAt: coupon.expires_at,
        reviewName,
      });
    }
    if (codes.length < PAGE) return tried;
  }
  return tried;
}
