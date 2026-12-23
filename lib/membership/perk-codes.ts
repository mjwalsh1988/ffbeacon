/**
 * The free team review a paid membership includes, as a coupon: 100 percent off
 * one review product, one use, locked to the buyer. One per membership payment
 * (a unique index on source_order_id).
 */

import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { countCouponRedemptions, REDEEMING_STATUSES } from "@/lib/commerce/coupons";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import type { MembershipSettings } from "./default-settings";
import { insertMembershipEvent } from "./events";
import { addMonthsEastern } from "./periods";
import { generatePerkCode, perkProductSlug } from "./perks";

type Client = SupabaseClient<Database>;

const ATTEMPTS = 5;

export interface IssuedPerkCode {
  code: string;
  expiresAt: string | null;
  reviewName: string;
}

async function existingCode(admin: Client, orderId: string) {
  const { data, error } = await admin
    .from("coupons")
    .select("code, expires_at")
    .eq("source_order_id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/** Null when the order includes no review, or the review is not on sale. */
export async function issuePerkCodeForOrder(
  admin: Client,
  order: Order,
  settings: MembershipSettings,
): Promise<IssuedPerkCode | null> {
  const context = order.context;
  const userId = order.user_id;
  if (!isMembershipContext(context) || !context.includedReview) return null;
  if (!userId || !order.paid_at) return null;

  const slug = perkProductSlug(context.includedReview, settings);
  const { data: product, error: productError } = await admin
    .from("products")
    .select("id, name")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();
  if (productError) throw new Error(productError.message);

  const already = await existingCode(admin, order.id);
  if (already) {
    return {
      code: already.code,
      expiresAt: already.expires_at,
      reviewName: product?.name ?? "Team review",
    };
  }
  if (!product) {
    await insertMembershipEvent(admin, {
      userId,
      kind: "code_not_issued",
      orderId: order.id,
      title: "Included review code NOT issued: the product is missing or off",
      note: `Order ${order.order_number} is owed a code for ${slug}.`,
    });
    return null;
  }

  const expiresAt = addMonthsEastern(
    new Date(order.paid_at),
    settings.perks.validMonths,
  ).toISOString();

  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const code = generatePerkCode(randomBytes(16));
    const { error } = await admin.from("coupons").insert({
      code,
      kind: "percent",
      percent_off: 100,
      amount_off_cents: null,
      product_id: product.id,
      product_family: null,
      max_redemptions: 1,
      max_redemptions_per_user: 1,
      locked_user_id: userId,
      expires_at: expiresAt,
      applies_to: "first",
      source_order_id: order.id,
      is_active: true,
      note: `Included review for order ${order.order_number}`,
    });
    if (!error) {
      await insertMembershipEvent(admin, {
        userId,
        kind: "code_issued",
        orderId: order.id,
        title: `Included review code issued: ${product.name}`,
      });
      if (context.includedReview === "premium" && context.replacesPeriodIds.length > 0) {
        // The new code exists either way, so a failure here must not lose it.
        try {
          await replaceEarlierCodes(admin, order.id, userId, context.replacesPeriodIds);
        } catch (err) {
          console.error("[membership] code swap failed", order.id, err);
        }
      }
      return { code, expiresAt, reviewName: product.name };
    }
    if (error.code !== "23505") throw new Error(error.message);
    // Either another run issued this order's code, or the code itself collided.
    const raced = await existingCode(admin, order.id);
    if (raced) return { code: raced.code, expiresAt: raced.expires_at, reviewName: product.name };
  }
  throw new Error("No unused review code was found.");
}

/** An upgrade to a bigger review swaps out the unused codes of what it replaced. */
async function replaceEarlierCodes(
  admin: Client,
  orderId: string,
  userId: string,
  periodIds: string[],
): Promise<void> {
  const { data, error } = await admin
    .from("membership_periods")
    .select("order_id")
    .in("id", periodIds)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const orderIds = (data ?? []).flatMap((p) => (p.order_id ? [p.order_id] : []));
  const replaced = await deactivateUnusedPerkCodes(admin, orderIds);
  if (replaced.length > 0) {
    await insertMembershipEvent(admin, {
      userId,
      kind: "codes_replaced",
      orderId,
      title: "Unused review codes replaced by the upgrade",
      data: { codes: replaced },
    });
  }
}

/** Switch off the codes these orders issued that nothing has redeemed. */
export async function deactivateUnusedPerkCodes(
  admin: Client,
  orderIds: string[],
): Promise<string[]> {
  if (orderIds.length === 0) return [];
  const { data, error } = await admin
    .from("coupons")
    .select("id, code")
    .in("source_order_id", orderIds)
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  const off: string[] = [];
  for (const coupon of data ?? []) {
    if ((await countCouponRedemptions(admin, coupon.id)) > 0) continue;
    const { error: writeError } = await admin
      .from("coupons")
      .update({ is_active: false })
      .eq("id", coupon.id);
    if (writeError) throw new Error(writeError.message);
    off.push(coupon.code);
  }
  return off;
}

export interface PerkCodeListItem {
  couponId: string;
  code: string;
  productName: string;
  expiresAt: string | null;
  state: "available" | "used" | "expired" | "replaced";
  usedOnOrderNumber: string | null;
  sourceOrderId: string;
}

/** One account's included review codes, newest first. Admin client. */
export async function listPerkCodes(
  admin: Client,
  userId: string,
  now: Date = new Date(),
): Promise<PerkCodeListItem[]> {
  // At most one code per membership payment, so a capped read is plenty.
  const { data, error } = await admin
    .from("coupons")
    .select("id, code, product_id, expires_at, is_active, source_order_id")
    .eq("locked_user_id", userId)
    .not("source_order_id", "is", null)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  const coupons = data ?? [];
  if (coupons.length === 0) return [];

  const [products, orders] = await Promise.all([
    admin
      .from("products")
      .select("id, name")
      .in(
        "id",
        coupons.flatMap((c) => (c.product_id ? [c.product_id] : [])),
      ),
    admin
      .from("orders")
      .select("coupon_id, order_number")
      .in(
        "coupon_id",
        coupons.map((c) => c.id),
      )
      .in("payment_status", [...REDEEMING_STATUSES]),
  ]);
  if (products.error) throw new Error(products.error.message);
  if (orders.error) throw new Error(orders.error.message);

  return coupons.map((coupon) => {
    const used = (orders.data ?? []).find((o) => o.coupon_id === coupon.id);
    const expired = coupon.expires_at !== null && new Date(coupon.expires_at) < now;
    return {
      couponId: coupon.id,
      code: coupon.code,
      productName:
        (products.data ?? []).find((p) => p.id === coupon.product_id)?.name ?? "Team review",
      expiresAt: coupon.expires_at,
      state: used ? "used" : !coupon.is_active ? "replaced" : expired ? "expired" : "available",
      usedOnOrderNumber: used?.order_number ?? null,
      sourceOrderId: coupon.source_order_id as string,
    };
  });
}
