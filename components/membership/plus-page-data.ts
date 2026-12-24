import "server-only";

/** The reads behind /plus. A failed read never offers more than is certain. */

import { loadMembershipProducts } from "@/lib/commerce/products";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import { accessTimeline } from "@/lib/membership/periods";
import { buildPlusPage, lastDay, type PlusPageInput, type PlusPageModel } from "@/lib/membership/plus-page";
import { readReviewPrices } from "@/lib/membership/review-prices";
import { loadMembershipSettings } from "@/lib/membership/settings";
import { loadPeriods } from "@/lib/membership/store";
import { stripeConfigured } from "@/lib/stripe/client";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const warn = (what: string, err: unknown) =>
  console.error(`[membership] /plus ${what} read failed`, err instanceof Error ? err.message : err);

/** The reader's paid access still to run, including a window not yet started. */
async function loadMember(now: Date): Promise<PlusPageInput["member"]> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const current = accessTimeline(await loadPeriods(supabase, user.id), now)[0];
    return current ? { through: lastDay(current.endsAt) } : null;
  } catch (err) {
    warn("member", err);
    return null;
  }
}

export async function loadPlusPage(now: Date = new Date()): Promise<PlusPageModel> {
  const admin = createAdminClient();
  const settings = await loadMembershipSettings(admin);
  const [products, reviewPrices, commerce, member] = await Promise.all([
    loadMembershipProducts(admin),
    readReviewPrices(admin, settings).catch((err) => {
      warn("review price", err);
      return { basic: null, premium: null };
    }),
    loadCommerceSettings(admin),
    loadMember(now),
  ]);
  const plans: PlusPageInput["plans"] = {};
  for (const product of Object.values(products)) {
    if (product.membership_plan) {
      plans[product.membership_plan] = { priceCents: product.price_cents, badge: product.badge };
    }
  }
  return buildPlusPage({
    now,
    settings,
    plans,
    reviewPrices,
    payments: {
      card: commerce.payments.stripe && stripeConfigured(),
      paypal: commerce.payments.paypal,
      venmo: commerce.payments.venmo,
    },
    member,
  });
}
