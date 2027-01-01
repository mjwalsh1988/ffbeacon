import "server-only";

/** The reads behind /plus. A failed read never offers more than is certain. */

import { loadMembershipProducts } from "@/lib/commerce/products";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import { graceEndsAt } from "@/lib/membership/access";
import { readCardHold } from "@/lib/membership/open-chargebacks";
import { accessTimeline, coverageEnd } from "@/lib/membership/periods";
import {
  buildPlusPage,
  lastDay,
  type PlusAccount,
  type PlusPageInput,
  type PlusPageModel,
} from "@/lib/membership/plus-page";
import { readReviewPrices } from "@/lib/membership/review-prices";
import { loadRenewalUnderway } from "@/lib/membership/renewing";
import { loadMembershipSettings } from "@/lib/membership/settings";
import { loadLiveSubscription, loadPeriodPayments, loadPeriods } from "@/lib/membership/store";
import type { MembershipSettings } from "@/lib/membership/default-settings";
import type { MembershipPeriod } from "@/lib/membership/types";
import { formatEasternLongDate } from "@/lib/datetime";
import { isMockDraftEnabled } from "@/lib/mock-draft/settings-store";
import { stripeConfigured } from "@/lib/stripe/client";
import { createAdminClient, createClient } from "@/lib/supabase/server";

type SessionClient = Awaited<ReturnType<typeof createClient>>;

const warn = (what: string, err: unknown) =>
  console.error(`[membership] /plus ${what} read failed`, err instanceof Error ? err.message : err);

/**
 * The reader's unbroken access: what is running now, else a renewal whose payment
 * is not recorded yet, else the grace days of a declined renewal, else the next
 * window not yet started, with the day it starts.
 */
async function loadMember(
  supabase: SessionClient,
  userId: string,
  periods: MembershipPeriod[],
  now: Date,
  settings: MembershipSettings,
): Promise<PlusPageInput["member"]> {
  try {
    const running = coverageEnd(periods, now);
    if (running) return { through: lastDay(running) };
    if (await loadRenewalUnderway(supabase, userId, periods, async () => settings, now)) {
      return { through: null };
    }

    const { data, error } = await supabase
      .from("membership_subscriptions")
      .select("id, origin_order_id, past_due_since")
      .eq("user_id", userId)
      .eq("status", "past_due")
      .maybeSingle();
    if (error) throw new Error(error.message);
    // Nothing paid for and still standing means there is nothing to extend.
    if (data && periods.some((p) => !p.revokedAt)) {
      const grace = graceEndsAt(
        { id: data.id, originOrderId: data.origin_order_id, pastDueSince: data.past_due_since },
        periods,
        settings.graceDays,
      );
      if (grace && now < grace) return { through: lastDay(grace) };
    }

    const next = accessTimeline(periods, now)[0];
    return next
      ? {
          through: lastDay(next.endsAt),
          starts: formatEasternLongDate(next.startsAt.toISOString()),
        }
      : null;
  } catch (err) {
    warn("member", err);
    return null;
  }
}

/** The rows checkout prices an order from, read for the signed-in account. */
async function loadAccount(
  supabase: SessionClient,
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  periods: MembershipPeriod[],
): Promise<PlusAccount | "failed"> {
  try {
    const [periodPayments, liveSubscription] = await Promise.all([
      loadPeriodPayments(admin, periods),
      loadLiveSubscription(supabase, userId),
    ]);
    const cardHold = liveSubscription?.cancelAtPeriodEnd ? await readCardHold(admin, userId) : null;
    return { periods, periodPayments, liveSubscription, cardHold };
  } catch (err) {
    warn("account", err);
    return "failed";
  }
}

async function loadReader(
  admin: ReturnType<typeof createAdminClient>,
  now: Date,
  settings: MembershipSettings,
): Promise<Pick<PlusPageInput, "member" | "account">> {
  let signedIn = false;
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (!user) {
      // Only a missing session means signed out. Any other error is a failed check.
      const failed = error && error.name !== "AuthSessionMissingError";
      return { member: null, account: failed ? "failed" : null };
    }
    signedIn = true;
    const periods = await loadPeriods(supabase, user.id);
    const [member, account] = await Promise.all([
      loadMember(supabase, user.id, periods, now, settings),
      loadAccount(supabase, admin, user.id, periods),
    ]);
    return { member, account };
  } catch (err) {
    warn("reader", err);
    return { member: null, account: signedIn ? "failed" : null };
  }
}

export async function loadPlusPage(now: Date = new Date()): Promise<PlusPageModel> {
  const admin = createAdminClient();
  const settings = await loadMembershipSettings(admin);
  const [products, reviewPrices, commerce, reader, mockDraft] = await Promise.all([
    loadMembershipProducts(admin),
    readReviewPrices(admin, settings).catch((err) => {
      warn("review price", err);
      return { basic: null, premium: null };
    }),
    loadCommerceSettings(admin, { forSale: true }),
    loadReader(admin, now, settings),
    isMockDraftEnabled().catch((err) => {
      warn("mock draft switch", err);
      return false;
    }),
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
    ...reader,
    mockDraft,
  });
}
