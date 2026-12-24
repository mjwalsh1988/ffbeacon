/**
 * Whether an unpaid membership order may still be paid as it stands.
 *
 * An order still inside its payment window holds its price, so it is quoted as of
 * the moment it was priced (an upgrade's credit shrinks by the second). An
 * expired one, or one past the most a card order may last (order-age.ts), is a
 * new purchase, quoted now, with its code checked again, and
 * the caller writes the new quote over the order when it reopens it: the season,
 * the credit, the replaced periods or the included review may all have moved
 * while the total stayed the same.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { getIsAdmin } from "@/lib/admin-auth";
import { resolveCoupon } from "@/lib/commerce/coupons";
import type { Coupon, Order } from "@/lib/commerce/types";
import { draftMembership, membershipContext } from "./checkout";
import { consentSentence } from "./consent";
import { isPastCardDeadline, orderQuotedAt } from "./order-age";
import { loadMembershipSettingsStrict } from "./settings";
import type { MonthlySwitch } from "./season-switch";
import type { MembershipContext } from "./types";

type Client = SupabaseClient<Database>;

const AGAIN = "Start again from the Beacon Plus page.";

/** What an expired order is rewritten with, in the update that reopens it. */
export interface MembershipRewrite {
  context: MembershipContext;
  listCents: number;
  discountCents: number;
}

export type MembershipReopenCheck =
  | { ok: false; message: string }
  | {
      ok: true;
      /** Null for an order still inside its payment window. */
      rewrite: MembershipRewrite | null;
      /** What monthly still charges now, for wording the kept choice again. */
      monthly?: MonthlySwitch;
    };

const refuse = (message: string): MembershipReopenCheck => ({ ok: false, message });

export async function checkMembershipReopen(
  admin: Client,
  order: Order,
  context: MembershipContext,
  userId: string,
  now: Date = new Date(),
): Promise<MembershipReopenCheck> {
  // Strict: a payment is never reopened on the code defaults after a failed read.
  const settings = await loadMembershipSettingsStrict(admin).catch(() => null);
  if (!settings) return refuse("We could not check your membership. Try again in a moment.");
  if (!settings.sales.enabled && !(await getIsAdmin())) {
    return refuse("Beacon Plus is not on sale right now.");
  }
  const expired = order.payment_status === "expired" || isPastCardDeadline(order, now);

  let coupon: Coupon | null = null;
  if (order.coupon_id) {
    const { data, error } = await admin
      .from("coupons")
      .select("*")
      .eq("id", order.coupon_id)
      .maybeSingle();
    if (error || !data || !data.is_active) return refuse(`That code is not valid. ${AGAIN}`);
    coupon = data as Coupon;
    // An expired order released its use of the code, so the limits apply again.
    if (expired) {
      const resolved = await resolveCoupon(
        admin,
        coupon.code,
        {
          id: order.product_id as string,
          family: order.product_snapshot.family,
          price_cents: order.list_price_cents,
        },
        userId,
        now,
      );
      if (!resolved.ok) return refuse(`${resolved.message} ${AGAIN}`);
    }
  }

  const drafted = await draftMembership(admin, {
    userId,
    plan: context.plan,
    // An older order holds only the price of the Basic add-back.
    reviewAddOn: context.reviewAddOnKind ?? (context.reviewAddOnCents > 0 ? "basic" : null),
    coupon,
    settings,
    now: expired ? now : orderQuotedAt(order),
  });
  if (!drafted.ok) return refuse(`${drafted.message} ${AGAIN}`);
  const { quote, product } = drafted.draft;
  if (quote.amountCents !== order.amount_cents || product.id !== order.product_id) {
    return refuse(`The price of this order has changed. ${AGAIN}`);
  }
  const { monthlySwitch } = drafted.draft.purchase;
  if (!expired) return { ok: true, rewrite: null, monthly: monthlySwitch ?? undefined };

  // What happens to a monthly renewal was chosen for these dates, not for others.
  const chosen = context.monthlyEnding ?? null;
  if (
    monthlySwitch &&
    (chosen?.subscriptionId !== monthlySwitch.subscriptionId ||
      (chosen.stopsAt !== null && chosen.stopsAt !== monthlySwitch.stopsAt))
  ) {
    return refuse(`Your monthly renewal has changed since this order. ${AGAIN}`);
  }
  // Nor is an agreement to one renewal date an agreement to a later one.
  // Built once and the sentence read from it: whether an order renews is decided
  // against the clock, so two builds could disagree.
  const rebuilt = membershipContext(drafted.draft, {
    plan: context.plan,
    autoRenew: context.autoRenew,
    coupon,
    settings,
    monthlyChoice: chosen?.choice ?? null,
    renewalConsent: context.renewalConsent ?? null,
  });
  if (context.autoRenew) {
    const terms = consentSentence(context.plan, {
      amountCents: quote.amountCents,
      renewsAt: rebuilt.renewsAt,
      renewalCents: rebuilt.renewalCents,
      seasonStop: rebuilt.seasonStop ?? null,
    });
    // Also when nothing renews any more: the buyer agreed to a renewal, and an
    // order that quietly became one payment is not what they were shown.
    const agreed = context.renewalConsent?.sentence ?? null;
    if (terms !== agreed && (terms !== null || agreed !== null)) {
      return refuse(`The renewal terms have changed since this order. ${AGAIN}`);
    }
  }
  return {
    ok: true,
    monthly: monthlySwitch ?? undefined,
    rewrite: {
      context: {
        ...rebuilt,
        quotedAt: now.toISOString(),
      },
      listCents: quote.orderListPriceCents,
      discountCents: quote.orderDiscountCents,
    },
  };
}
