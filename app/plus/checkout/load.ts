/**
 * What the checkout page may show this account: a refusal in words, or a server
 * quote for each plan it can buy. It reads only; the order is priced again when
 * it is placed.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CheckoutFormProps } from "@/components/membership/checkout-form";
import type { CheckoutMethod } from "@/components/membership/checkout-copy";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import type { Database } from "@/lib/database.types";
import { formatEasternLongDate } from "@/lib/datetime";
import { draftMembership, membershipPreview, PLAN_NOT_SOLD } from "@/lib/membership/checkout";
import { readReviewPrices } from "@/lib/membership/review-prices";
import { seasonAt, seasonWindow } from "@/lib/membership/seasons";
import { loadMembershipSettingsStrict } from "@/lib/membership/settings";
import type { MembershipPlan } from "@/lib/membership/types";
import { stripeConfigured } from "@/lib/stripe/client";

export const PLANS: MembershipPlan[] = ["monthly", "season", "yearly"];

const NOT_ON_SALE = "Beacon Plus is not on sale right now.";
const READ_FAILED = "We could not check your membership. Try again in a moment.";
const OPEN_ORDER = "You have an order waiting for payment. Finish it or cancel it before you start another.";

export type CheckoutState =
  | {
      ok: false;
      message: string;
      link: { href: string; label: string } | null;
      /** Plans that can still be bought when the one asked for cannot. */
      others: MembershipPlan[];
    }
  | ({ ok: true } & Omit<CheckoutFormProps, "startManual">);

function refusal(
  message: string,
  link: { href: string; label: string } | null = null,
  others: MembershipPlan[] = [],
): CheckoutState {
  return { ok: false, message, link, others };
}

export async function loadCheckout(
  admin: SupabaseClient<Database>,
  args: { userId: string; plan: MembershipPlan; isAdmin: boolean; now?: Date },
): Promise<CheckoutState> {
  const now = args.now ?? new Date();
  try {
    const [commerce, settings] = await Promise.all([
      loadCommerceSettings(admin),
      loadMembershipSettingsStrict(admin),
    ]);
    // The owner tests with sales off.
    if (!settings.sales.enabled && !args.isAdmin) return refusal(NOT_ON_SALE);

    const open = await admin
      .from("orders")
      .select("id")
      .eq("user_id", args.userId)
      .eq("context->>kind", "membership")
      .in("payment_status", ["unpaid", "awaiting_confirmation"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (open.error) return refusal(READ_FAILED);
    if (open.data) {
      return refusal(OPEN_ORDER, {
        href: `/my-beacon/orders/${open.data.id}`,
        label: "Open that order",
      });
    }

    const drafts = await Promise.all(
      PLANS.map(async (plan) => ({
        plan,
        drafted: await draftMembership(admin, {
          userId: args.userId,
          plan,
          reviewAddOn: null,
          coupon: null,
          settings,
          now,
        }),
      })),
    );
    const quotes: CheckoutFormProps["quotes"] = {};
    for (const { plan, drafted } of drafts) {
      if (drafted.ok) quotes[plan] = membershipPreview(drafted.draft, { plan, coupon: null, settings });
    }

    const asked = drafts.find((d) => d.plan === args.plan)!.drafted;
    if (!asked.ok) {
      return refusal(
        asked.message,
        asked.message === PLAN_NOT_SOLD ? null : { href: "/my-beacon/membership", label: "Open Membership" },
        PLANS.filter((plan) => quotes[plan]),
      );
    }

    // A member moving up is shown only the moves up.
    let seasonNote: CheckoutFormProps["seasonNote"] = null;
    const current = quotes[args.plan]!;
    if (current.kind === "upgrade") {
      const season = seasonAt(now, settings);
      if (current.upgradeFromPlan === "monthly" && !season.inSeason && quotes.season?.kind !== "upgrade") {
        const starts = formatEasternLongDate(seasonWindow(season.year, settings).startsAt.toISOString());
        seasonNote = {
          title: "Move to the season pass",
          text: `The next pass starts ${starts}. Come back then to switch without losing any days.`,
        };
      }
      for (const plan of PLANS) if (quotes[plan] && quotes[plan]!.kind !== "upgrade") delete quotes[plan];
    }

    const methods: CheckoutMethod[] = [];
    if (commerce.payments.stripe && stripeConfigured()) methods.push("stripe");
    if (commerce.payments.paypal) methods.push("paypal");
    if (commerce.payments.venmo) methods.push("venmo");

    return {
      ok: true,
      quotes,
      initialPlan: args.plan,
      reviewPrices: await readReviewPrices(admin, settings),
      methods,
      couponsEnabled: commerce.coupons.enabled,
      seasonNote,
    };
  } catch (err) {
    console.error("[membership] checkout load failed", err instanceof Error ? err.message : err);
    return refusal(READ_FAILED);
  }
}
