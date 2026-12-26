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
import {
  alertOncePerOrder,
  CODE_NOT_ISSUED_KIND,
  codeNotIssuedNotice,
  findAlert,
} from "./admin-alerts";
import type { MembershipSettings } from "./default-settings";
import { insertMembershipEvent } from "./events";
import { programStart } from "./features";
import { addMonthsEastern } from "./periods";
import { generatePerkCode, perkProductSlug } from "./perks";
import type { MembershipContext } from "./types";

type Client = SupabaseClient<Database>;

const ATTEMPTS = 5;

/** On an order whose code was not made while its payment was charged back. */
export const CODE_WAITING_KIND = "code_waiting_dispute";

export interface IssuedPerkCode {
  code: string;
  expiresAt: string | null;
  reviewName: string;
  /** True only when this call made the code, so its email is sent once. */
  created: boolean;
  /** Set when the earlier codes this one replaces could not be switched off. */
  swapError?: string;
  /** A replaced code is on an order not yet paid, so canceling it would free the code. */
  swapWaiting?: true;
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

/**
 * When an included review code stops working. Counted from the day the code is
 * made, so one made late does not lose time (owner decision, 2026-12-26), or from
 * the day the program opens when that is later, so a membership bought ahead of
 * the opening does not lose code time to the wait (owner decision, 2026-12-24).
 */
export function perkCodeExpiry(madeAt: Date, settings: MembershipSettings): Date {
  const opens = programStart(settings);
  const from = opens.getTime() > madeAt.getTime() ? opens : madeAt;
  return addMonthsEastern(from, settings.perks.validMonths);
}

/** Say once on the order why its code was not made. Never fails the code step. */
async function noteCodeWaiting(admin: Client, orderId: string, userId: string): Promise<void> {
  try {
    if (await findAlert(admin, CODE_WAITING_KIND, { order_id: orderId })) return;
    await insertMembershipEvent(admin, {
      userId,
      kind: CODE_WAITING_KIND,
      orderId,
      title: "Included review code waits: the payment has an open chargeback",
    });
  } catch (err) {
    console.error(
      "[membership] waiting review code not noted",
      orderId,
      err instanceof Error ? err.message : err,
    );
  }
}

/**
 * Null when the order includes no review, or the review is not on sale. Every
 * path that returns a code also swaps out the codes it replaces, so a swap that
 * failed is finished by the next run.
 */
export async function issuePerkCodeForOrder(
  admin: Client,
  order: Order,
  settings: MembershipSettings,
  now: Date = new Date(),
): Promise<IssuedPerkCode | null> {
  const context = order.context;
  const userId = order.user_id;
  if (!isMembershipContext(context) || !context.includedReview) return null;
  if (!userId || !order.paid_at) return null;

  const issued = async (code: IssuedPerkCode): Promise<IssuedPerkCode> => {
    if (context.includedReview !== "premium" || context.replacesPeriodIds.length === 0) return code;
    try {
      const waiting = await replaceEarlierCodes(
        admin,
        order.id,
        userId,
        context.replacesPeriodIds,
      );
      return waiting ? { ...code, swapWaiting: true } : code;
    } catch (err) {
      // The new code exists either way, so a failure here must not lose it.
      return { ...code, swapError: err instanceof Error ? err.message : String(err) };
    }
  };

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
    return issued({
      code: already.code,
      expiresAt: already.expires_at,
      reviewName: product?.name ?? "Team review",
      created: false,
    });
  }
  // The bank is taking the money back, or has. A dispute that is won leaves it owed.
  if (order.dispute_status === "open") {
    await noteCodeWaiting(admin, order.id, userId);
    return null;
  }
  if (order.dispute_status === "lost") return null;
  if (await creditedToUpgrade(admin, order.id, userId, context)) return null;
  if (!product) {
    // Once per order, with an email to the admin. It never fails the code step.
    try {
      await alertOncePerOrder(
        admin,
        {
          userId,
          kind: CODE_NOT_ISSUED_KIND,
          orderId: order.id,
          title: "Included review code NOT issued: the product is missing or off",
          note: `Order ${order.order_number} is owed a code for ${slug}.`,
          data: { slug },
        },
        codeNotIssuedNotice(order.order_number, slug),
      );
    } catch (err) {
      console.error(
        "[membership] missing review code not reported",
        order.id,
        err instanceof Error ? err.message : err,
      );
    }
    return null;
  }

  const expiresAt = perkCodeExpiry(now, settings).toISOString();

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
      return issued({ code, expiresAt, reviewName: product.name, created: true });
    }
    if (error.code !== "23505") throw new Error(error.message);
    // Either another run issued this order's code, or the code itself collided.
    const raced = await existingCode(admin, order.id);
    if (raced) {
      return issued({
        code: raced.code,
        expiresAt: raced.expires_at,
        reviewName: product.name,
        created: false,
      });
    }
  }
  throw new Error("No unused review code was found.");
}

/**
 * An upgrade to a bigger review swaps out the unused codes of what it replaced. A
 * review that was bought as an add-on stays: the upgrade gave no credit for it.
 */
async function replaceEarlierCodes(
  admin: Client,
  orderId: string,
  userId: string,
  periodIds: string[],
): Promise<boolean> {
  const { data, error } = await admin
    .from("membership_periods")
    .select("order_id")
    .in("id", periodIds)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const orderIds = (data ?? []).flatMap((p) => (p.order_id ? [p.order_id] : []));
  if (orderIds.length === 0) return false;
  const orders = await admin.from("orders").select("id, context").in("id", orderIds);
  if (orders.error) throw new Error(orders.error.message);
  const bought = new Set(
    (orders.data ?? []).flatMap((o) => {
      const context = o.context as unknown as Partial<MembershipContext> | null;
      return (context?.reviewAddOnCents ?? 0) > 0 ? [o.id] : [];
    }),
  );
  const included = orderIds.filter((id) => !bought.has(id));
  const replaced = await deactivateUnusedPerkCodes(admin, included);
  if (replaced.length > 0) {
    await insertMembershipEvent(admin, {
      userId,
      kind: "codes_replaced",
      orderId,
      title: "Unused review codes replaced by the upgrade",
      data: { codes: replaced },
    });
  }
  return heldByUnpaid(admin, included);
}

/** True when a code these orders issued is still on and only unpaid orders hold it. */
async function heldByUnpaid(admin: Client, orderIds: string[]): Promise<boolean> {
  if (orderIds.length === 0) return false;
  const { data, error } = await admin
    .from("coupons")
    .select("id")
    .in("source_order_id", orderIds)
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  for (const coupon of data ?? []) {
    const holders = await admin
      .from("orders")
      .select("payment_status")
      .eq("coupon_id", coupon.id)
      .in("payment_status", [...REDEEMING_STATUSES]);
    if (holders.error) throw new Error(holders.error.message);
    const statuses = (holders.data ?? []).map((o) => o.payment_status);
    if (
      statuses.length > 0 &&
      statuses.every((s) => s === "unpaid" || s === "awaiting_confirmation")
    ) {
      return true;
    }
  }
  return false;
}

/**
 * True when this order's pass was credited to an upgrade with a bigger review,
 * even one that left it running: the upgrade's code stands for this one. A review
 * bought as an add-on is not replaced.
 */
async function creditedToUpgrade(
  admin: Client,
  orderId: string,
  userId: string,
  context: MembershipContext,
): Promise<boolean> {
  if ((context.reviewAddOnCents ?? 0) > 0) return false;
  const period = await admin
    .from("membership_periods")
    .select("id")
    .eq("order_id", orderId)
    .maybeSingle();
  if (period.error) throw new Error(period.error.message);
  if (!period.data) return false;
  const { data, error } = await admin
    .from("orders")
    .select("id, context")
    .eq("user_id", userId)
    .eq("payment_status", "paid")
    .eq("context->>kind", "membership")
    .eq("context->>includedReview", "premium");
  if (error) throw new Error(error.message);
  const periodId = period.data.id;
  return (data ?? []).some(
    (o) =>
      o.id !== orderId &&
      (o.context as unknown as MembershipContext).replacesPeriodIds?.includes(periodId),
  );
}

/** Turn the codes these orders issued on or off, leaving any an order holds. */
async function switchUnusedPerkCodes(
  admin: Client,
  orderIds: string[],
  active: boolean,
): Promise<string[]> {
  if (orderIds.length === 0) return [];
  const { data, error } = await admin
    .from("coupons")
    .select("id, code")
    .in("source_order_id", orderIds)
    .eq("is_active", !active);
  if (error) throw new Error(error.message);
  const switched: string[] = [];
  for (const coupon of data ?? []) {
    if ((await countCouponRedemptions(admin, coupon.id)) > 0) continue;
    const { error: writeError } = await admin
      .from("coupons")
      .update({ is_active: active })
      .eq("id", coupon.id);
    if (writeError) throw new Error(writeError.message);
    switched.push(coupon.code);
  }
  return switched;
}

/** Switch off the codes these orders issued that nothing has redeemed. */
export function deactivateUnusedPerkCodes(admin: Client, orderIds: string[]): Promise<string[]> {
  return switchUnusedPerkCodes(admin, orderIds, false);
}

/** Switch those codes back on, when the upgrade that replaced them is undone. */
export function reactivateUnusedPerkCodes(admin: Client, orderIds: string[]): Promise<string[]> {
  return switchUnusedPerkCodes(admin, orderIds, true);
}

/**
 * Switch off every code an order issued, for a membership taken back. One that an
 * order already holds goes too: that order keeps its price, but canceling it must
 * not free the code for another.
 */
export async function deactivatePerkCodes(admin: Client, orderId: string): Promise<void> {
  const { error } = await admin
    .from("coupons")
    .update({ is_active: false })
    .eq("source_order_id", orderId);
  if (error) throw new Error(error.message);
}

/**
 * The included reviews these membership orders gave that have been used, by
 * membership order id. Used means a review order that is not canceled, expired or
 * fully refunded holds the code. The value is what the code took off that order,
 * or null when the order records none.
 */
export async function loadUsedReviews(
  admin: Client,
  orderIds: string[],
): Promise<Map<string, number | null>> {
  const used = new Map<string, number | null>();
  // At most one code per membership order, and one use per code.
  for (let from = 0; from < orderIds.length; from += 100) {
    const { data: coupons, error } = await admin
      .from("coupons")
      .select("id, source_order_id")
      .in("source_order_id", orderIds.slice(from, from + 100));
    if (error) throw new Error(error.message);
    if (!coupons || coupons.length === 0) continue;
    const { data: orders, error: ordersError } = await admin
      .from("orders")
      .select("coupon_id, discount_cents")
      .in(
        "coupon_id",
        coupons.map((c) => c.id),
      )
      .in(
        "payment_status",
        REDEEMING_STATUSES.filter((status) => status !== "refunded"),
      )
      // The admin can cancel the work on an order that cost nothing.
      .neq("fulfillment_status", "cancelled");
    if (ordersError) throw new Error(ordersError.message);
    for (const { id, source_order_id: orderId } of coupons) {
      const redeemed = (orders ?? []).find((o) => o.coupon_id === id);
      if (orderId && redeemed) used.set(orderId, redeemed.discount_cents || null);
    }
  }
  return used;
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
