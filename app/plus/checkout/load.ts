/**
 * What the checkout page may show this account: a refusal in words, or a server
 * quote for each plan it can buy. It reads only; the order is priced again when
 * it is placed.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CheckoutFormProps } from "@/components/membership/checkout-form";
import type { CheckoutMethod } from "@/components/membership/checkout-copy";
import { manualMethodWords } from "@/lib/commerce/manual-methods";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import type { Database } from "@/lib/database.types";
import {
  draftFromFacts,
  loadMembershipFacts,
  membershipPreview,
  PLAN_NOT_SOLD,
} from "@/lib/membership/checkout";
import { cardPurchaseRefusal, readCardHold } from "@/lib/membership/open-chargebacks";
import { loadMembershipSettingsStrict } from "@/lib/membership/settings";
import { PLAN_RANK, type MembershipPlan } from "@/lib/membership/types";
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
      loadCommerceSettings(admin, { forSale: true }),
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
      // A renewal order is written after its card was charged: nothing to finish.
      .is("stripe_invoice_id", null)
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

    // Read once: the three plans are priced from the same rows.
    const facts = await loadMembershipFacts(admin, args.userId, settings);
    const drafts = PLANS.map((plan) => ({
      plan,
      drafted: draftFromFacts(facts, { plan, reviewAddOn: null, coupon: null, settings, now }),
    }));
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

    // A member moving up is shown only the moves up. The season pass is one even
    // before its season starts: the form asks what happens to monthly until then.
    const current = quotes[args.plan]!;
    if (current.kind === "upgrade" && current.upgradeFromPlan) {
      const held = PLAN_RANK[current.upgradeFromPlan];
      for (const plan of PLANS) if (PLAN_RANK[plan] <= held) delete quotes[plan];
    }

    const methods: CheckoutMethod[] = [];
    let cardHeld: string | null = null;
    if (commerce.payments.stripe && stripeConfigured()) {
      // A failed read throws, and the page then says so instead of offering card.
      const hold = await readCardHold(admin, args.userId);
      if (hold) {
        cardHeld = cardPurchaseRefusal(hold, manualMethodWords(commerce.payments));
      } else {
        methods.push("stripe");
      }
    }
    if (commerce.payments.paypal) methods.push("paypal");
    if (commerce.payments.venmo) methods.push("venmo");

    return {
      ok: true,
      quotes,
      initialPlan: args.plan,
      reviewPrices: facts.reviewPrices,
      methods,
      cardHeld,
      couponsEnabled: commerce.coupons.enabled,
      manualActivationHours: settings.manualActivationHours,
    };
  } catch (err) {
    console.error("[membership] checkout load failed", err instanceof Error ? err.message : err);
    return refusal(READ_FAILED);
  }
}
