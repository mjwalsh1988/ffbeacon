import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MemberAccessPanel } from "@/components/membership/member-access-panel";
import { MemberAnnouncer } from "@/components/membership/member-announcer";
import { MemberChangePanel } from "@/components/membership/member-change-panel";
import {
  PAYMENTS_PAGE_SIZE,
  readMemberSubscription,
  readMembershipPayments,
  readPeriodOrders,
  readUsedOrders,
  readWaitingOrder,
} from "@/components/membership/member-data";
import { MemberPaymentsPanel, type PaymentRow } from "@/components/membership/member-payments-panel";
import { memberReviewRows } from "@/components/membership/member-review-rows";
import { MemberReviewsPanel } from "@/components/membership/member-reviews-panel";
import {
  isLiveRenewal,
  memberChanges,
  memberState,
  memberTimeline,
  PLAN_WORD,
  type ChangeInput,
  type MemberInput,
  type PlanOffer,
} from "@/components/membership/member-state";
import { MemberStatusPanel } from "@/components/membership/member-status-panel";
import { readerAccess } from "@/lib/account-tracking/reader-access";
import { getIsAdmin } from "@/lib/admin-auth";
import { formatMoney } from "@/lib/commerce/constants";
import { loadMembershipProducts } from "@/lib/commerce/products";
import { formatEasternLongDate as day } from "@/lib/datetime";
import { lastCoveredDay } from "@/lib/email/membership-change-emails";
import { graceEndsAt } from "@/lib/membership/access";
import { draftMembership } from "@/lib/membership/checkout";
import { programStart } from "@/lib/membership/features";
import { effectiveEnd } from "@/lib/membership/periods";
import { listPerkCodes, type PerkCodeListItem } from "@/lib/membership/perk-codes";
import { loadMembershipSettings } from "@/lib/membership/settings";
import { loadPeriods } from "@/lib/membership/store";
import type { MembershipPlan } from "@/lib/membership/types";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  // Absolute: the page stays open to a suspended account, like Orders.
  title: { absolute: "Membership | My Beacon" },
  description: "Your Beacon Plus plan, access dates, included reviews and payments.",
  robots: { index: false, follow: false },
};

const PLANS: MembershipPlan[] = ["monthly", "season", "yearly"];

export default async function MembershipPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fmy-beacon%2Fmembership");

  const suspended = (await readerAccess()).state === "suspended";
  // The admin client reads only the settings, the price list and, by this
  // user's id, the review codes and the checkout's own pricing.
  const admin = createAdminClient();
  const now = new Date();
  const [periods, subscription, waitingOrder, payments, settings, products, isAdmin] =
    await Promise.all([
      loadPeriods(supabase, user.id),
      readMemberSubscription(supabase, user.id),
      readWaitingOrder(supabase, user.id),
      readMembershipPayments(supabase, user.id, page),
      loadMembershipSettings(admin),
      loadMembershipProducts(admin),
      getIsAdmin(supabase),
    ]);
  const orders = await readPeriodOrders(
    supabase,
    user.id,
    periods.flatMap((p) => (p.orderId ? [p.orderId] : [])),
  );

  const input: MemberInput = {
    periods,
    subscription,
    waitingOrder,
    orders,
    graceEnd:
      subscription?.status === "past_due"
        ? graceEndsAt(subscription, periods, settings.graceDays)
        : null,
    settings,
    now,
  };
  const state = memberState(input);
  const canSell = !suspended && (settings.sales.enabled || isAdmin);

  let codes: PerkCodeListItem[] = [];
  let used: Awaited<ReturnType<typeof readUsedOrders>> = {};
  let codesFailed = false;
  try {
    codes = await listPerkCodes(admin, user.id, now);
    used = await readUsedOrders(
      supabase,
      user.id,
      codes.flatMap((c) => (c.usedOnOrderNumber ? [c.usedOnOrderNumber] : [])),
    );
  } catch (err) {
    console.error("[membership] code read failed", err instanceof Error ? err.message : err);
    codesFailed = true;
  }

  // Priced by the checkout's own rules, only for an account with time to change.
  const offers: Partial<Record<MembershipPlan, PlanOffer | null>> = {};
  if (canSell && (isLiveRenewal(subscription) || periods.some((p) => !p.revokedAt && effectiveEnd(p) > now))) {
    await Promise.all(
      PLANS.map(async (plan) => {
        try {
          const result = await draftMembership(admin, {
            userId: user.id,
            plan,
            reviewAddOn: null,
            coupon: null,
            settings,
            now,
          });
          if (!result.ok) return;
          const { purchase, quote } = result.draft;
          offers[plan] = {
            startsAt: purchase.window.startsAt.toISOString(),
            endsAt: purchase.window.endsAt.toISOString(),
            amountCents: quote.amountCents,
            creditCents: quote.creditCents,
          };
        } catch (err) {
          console.error("[membership] offer failed", plan, err instanceof Error ? err.message : err);
        }
      }),
    );
  }

  const changeInput: ChangeInput = {
    ...input,
    offers,
    prices: Object.fromEntries(PLANS.map((p) => [p, products[p]?.price_cents])),
    canSell,
    hasUnusedBasicCode: codes.some(
      (c) =>
        c.state === "available" && orders[c.sourceOrderId]?.includedReview === "basic",
    ),
  };
  const rows = suspended ? [] : memberChanges(changeInput);
  const lapsed = state.kind === "never" || state.kind === "ended" || state.kind === "refunded";
  const timeline = lapsed ? { items: [], earlier: [] } : memberTimeline(input);
  const reviews = memberReviewRows({ codes, periods, orders, used, now });

  const paymentRows: PaymentRow[] = payments.rows.map((order) => {
    const period = periods.find((p) => p.orderId === order.id);
    return {
      id: order.id,
      number: order.order_number,
      createdAt: order.created_at,
      what: period
        ? `${PLAN_WORD[period.plan]}, ${day(period.startsAt)} through ${lastCoveredDay(period.endsAt)}`
        : (order.summary ?? "Beacon Plus"),
      amountCents: order.amount_cents,
      refundedCents: order.refunded_cents,
      status: order.payment_status,
    };
  });

  const paywall = programStart(settings);
  return (
    <>
      {/* The layout draws no masthead for a suspended account, so the h1 is here. */}
      {suspended && (
        <h1 className="ss-display mb-4 text-[clamp(40px,5.5vw,72px)] text-ink">Your membership</h1>
      )}
      <MemberAnnouncer>
        <div className="ss-stack">
          <MemberStatusPanel
            state={state}
            waitingOrder={waitingOrder}
            monthlyPrice={products.monthly ? formatMoney(products.monthly.price_cents) : null}
            paywallDate={now < paywall ? day(paywall.toISOString()) : null}
            canSell={canSell}
            suspended={suspended}
          />
          <MemberAccessPanel
            items={timeline.items}
            earlier={timeline.earlier}
            wantMonths={
              subscription?.plan === "season" && rows.some((row) => row.key === "yearly")
            }
          />
          <MemberChangePanel rows={rows} />
          <MemberReviewsPanel
            rows={reviews.rows}
            note={reviews.note}
            failed={codesFailed}
            canUse={!suspended}
          />
          <MemberPaymentsPanel
            rows={paymentRows}
            page={page}
            totalPages={Math.max(1, Math.ceil(payments.total / PAYMENTS_PAGE_SIZE))}
          />
        </div>
      </MemberAnnouncer>
    </>
  );
}
