import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Panel } from "@/components/dashboard-panel";
import { MemberAccessPanel } from "@/components/membership/member-access-panel";
import { MemberAnnouncer } from "@/components/membership/member-announcer";
import { MemberCardReturn } from "@/components/membership/member-card-return";
import { MemberChangePanel } from "@/components/membership/member-change-panel";
import {
  PAYMENTS_PAGE_SIZE,
  readMemberSubscription,
  readMembershipPayments,
  readPeriodOrders,
  readRenewing,
  readUsedOrders,
  readWaitingOrder,
} from "@/components/membership/member-data";
import { confirmNewestCardOrder } from "@/components/membership/member-reconcile";
import { MemberPaymentsPanel, type PaymentRow } from "@/components/membership/member-payments-panel";
import { memberReviewRows } from "@/components/membership/member-review-rows";
import { MemberReviewsPanel } from "@/components/membership/member-reviews-panel";
import {
  isLiveRenewal,
  memberChanges,
  memberState,
  memberTimeline,
  PLAN_WORD,
  scheduledMoveFrom,
  type ChangeInput,
  type MemberInput,
  type PlanOffer,
} from "@/components/membership/member-state";
import { MemberStatusPanel } from "@/components/membership/member-status-panel";
import { MemberWelcome } from "@/components/membership/member-welcome";
import { readerAccess } from "@/lib/account-tracking/reader-access";
import { loadMockBoards } from "@/lib/membership/ad-state";
import { getIsAdmin } from "@/lib/admin-auth";
import { formatMoney } from "@/lib/commerce/constants";
import { manualMethodWords } from "@/lib/commerce/manual-methods";
import { loadMembershipProducts } from "@/lib/commerce/products";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import { formatEasternLongDate as day } from "@/lib/datetime";
import { lastCoveredDay } from "@/lib/email/membership-change-emails";
import { graceEndsAt } from "@/lib/membership/access";
import { draftFromFacts, loadMembershipFacts } from "@/lib/membership/checkout";
import { shownReviewCents } from "@/lib/membership/credit";
import { boardLimitsDiffer } from "@/lib/membership/copy";
import { programStart } from "@/lib/membership/features";
import { hasOpenChargeback, readCardBlock } from "@/lib/membership/open-chargebacks";
import { effectiveEnd } from "@/lib/membership/periods";
import { listPerkCodes, type PerkCodeListItem } from "@/lib/membership/perk-codes";
import { loadMembershipSettings } from "@/lib/membership/settings";
import { loadPeriods } from "@/lib/membership/store";
import { loadWaitingRenewal } from "@/lib/membership/waiting-renewal";
import { keptRenewalTerms } from "@/lib/membership/stripe";
import type { MembershipPlan } from "@/lib/membership/types";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  // Absolute: the page stays open to a suspended account, like Orders.
  title: { absolute: "Membership | My Beacon" },
  description: "Your Beacon Plus plan, access dates, included reviews and payments.",
  robots: { index: false, follow: false },
};

const PLANS: MembershipPlan[] = ["monthly", "season", "yearly"];

/** The rows of memberChanges a suspended account keeps. */
const STOPS_A_CHARGE = ["cancel", "season-renewal"];

export default async function MembershipPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; welcome?: string; card?: string }>;
}) {
  const sp = await searchParams;
  const askedPage = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fmy-beacon%2Fmembership");

  const suspended = (await readerAccess()).state === "suspended";
  // The admin client reads only the settings, the price list and, by this
  // user's id, the review codes, the checkout's own pricing and whether a payment
  // dispute is open. The payment
  // check below also writes with it.
  const admin = createAdminClient();
  // Before the reads, so a payment it confirms shows in them.
  if (sp.welcome === "1") await confirmNewestCardOrder(supabase, admin, user.id);
  const now = new Date();
  const [periods, subscription, waitingOrder, payments, settings, products, isAdmin] =
    await Promise.all([
      loadPeriods(supabase, user.id),
      readMemberSubscription(supabase, user.id),
      readWaitingOrder(supabase, user.id),
      readMembershipPayments(supabase, user.id, askedPage),
      loadMembershipSettings(admin),
      loadMembershipProducts(admin),
      getIsAdmin(supabase),
    ]);
  const orders = await readPeriodOrders(
    supabase,
    user.id,
    periods.flatMap((p) => (p.orderId ? [p.orderId] : [])),
  );

  // A failed read of the season pass renewal fails the page: without it the page
  // would say that nothing more is charged.
  const [renewing, waitingRenewal, disputeOpen, { blocked: cardBlocked }] = await Promise.all([
    readRenewing(supabase, user.id, periods, subscription, now),
    loadWaitingRenewal(supabase, user.id, now),
    hasOpenChargeback(admin, user.id),
    readCardBlock(admin, user.id),
  ]);
  const canSell = !suspended && (settings.sales.enabled || isAdmin);
  // What a member who cannot pay by card now can still pay with.
  const manualMethods =
    (disputeOpen || cardBlocked) && canSell
      ? manualMethodWords((await loadCommerceSettings(admin)).payments)
      : "";

  const input: MemberInput = {
    periods,
    subscription,
    waitingOrder,
    orders,
    // With no paid window standing there is nothing for the grace days to extend.
    graceEnd:
      subscription?.status === "past_due" && periods.some((p) => !p.revokedAt)
        ? graceEndsAt(subscription, periods, settings.graceDays)
        : null,
    settings,
    now,
    renewing,
    waitingRenewal,
    suspended,
    disputeOpen,
    cardBlocked,
    manualMethods,
  };
  const state = memberState(input);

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
    try {
      const facts = await loadMembershipFacts(admin, user.id, settings);
      for (const plan of PLANS) {
        const result = draftFromFacts(facts, { plan, reviewAddOn: null, coupon: null, settings, now });
        if (!result.ok) continue;
        const { purchase, quote } = result.draft;
        offers[plan] = {
          startsAt: purchase.window.startsAt.toISOString(),
          endsAt: purchase.window.endsAt.toISOString(),
          amountCents: quote.amountCents,
          creditCents: quote.creditCents,
          usedReviewCents: shownReviewCents(quote.amountCents, purchase.usedReviewCents),
          upgradeFromPlan: purchase.upgradeFromPlan,
          asksMonthly: purchase.monthlySwitch !== null,
        };
      }
    } catch (err) {
      console.error("[membership] offers failed", err instanceof Error ? err.message : err);
    }
  }

  // What "Keep my current plan" would restore, when a move down is waiting.
  let keep: ChangeInput["keep"] = null;
  const movedFrom =
    !suspended && subscription && isLiveRenewal(subscription)
      ? scheduledMoveFrom(periods, subscription, now)
      : null;
  if (movedFrom && subscription) {
    try {
      const { data: row, error } = await admin
        .from("membership_subscriptions")
        .select("*")
        .eq("user_id", user.id)
        .eq("id", subscription.id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const terms = row
        ? await keptRenewalTerms(admin, row, movedFrom.plan, movedFrom.endsAt)
        : null;
      if (terms) {
        keep = { amountCents: terms.amountCents, chargeAt: terms.chargeAt.toISOString() };
      }
    } catch (err) {
      console.error("[membership] keep read failed", err instanceof Error ? err.message : err);
    }
  }

  const changeInput: ChangeInput = {
    ...input,
    keep,
    offers,
    prices: Object.fromEntries(PLANS.map((p) => [p, products[p]?.price_cents])),
    canSell,
    hasUnusedBasicCode: codes.some(
      (c) =>
        c.state === "available" && orders[c.sourceOrderId]?.includedReview === "basic",
    ),
  };
  // A suspended account can still stop a charge, and nothing else.
  const rows = memberChanges(changeInput).filter((row) => !suspended || STOPS_A_CHARGE.includes(row.key));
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

  // Just back from paying by card. The newest order says whether Stripe's
  // confirmation has arrived; an old address bookmarked shows nothing.
  const newest = payments.rows[0];
  const justBought =
    sp.welcome === "1" &&
    payments.page === 1 &&
    newest !== undefined &&
    now.getTime() - Date.parse(newest.created_at) < 86_400_000 &&
    ["unpaid", "awaiting_confirmation", "paid"].includes(newest.payment_status);
  const confirmed =
    justBought && newest.payment_status === "paid" && !lapsed && state.kind !== "payment-failed";
  const included = justBought ? orders[newest.id]?.includedReview : null;

  const paywall = programStart(settings);
  const mockBoards = await loadMockBoards(now);
  return (
    <>
      {/* The layout draws no masthead for a suspended account, so the h1 is here. */}
      {suspended && (
        <h1 className="ss-display mb-4 text-[clamp(40px,5.5vw,72px)] text-ink">Your membership</h1>
      )}
      <MemberAnnouncer>
        {sp.card === "updated" && !suspended && <MemberCardReturn />}
        {justBought && (
          <MemberWelcome
            confirmed={confirmed}
            started={state.hasAccess}
            sentence={state.sentence}
            review={included === "premium" ? "Premium" : included === "basic" ? "Basic" : null}
          />
        )}
        <div className="ss-stack">
          <MemberStatusPanel
            state={state}
            waitingOrder={waitingOrder}
            monthlyPrice={products.monthly ? formatMoney(products.monthly.price_cents) : null}
            paywallDate={now < paywall ? day(paywall.toISOString()) : null}
            canSell={canSell && (!(disputeOpen || cardBlocked) || manualMethods !== "")}
            suspended={suspended}
            canCancel={rows.some((row) => STOPS_A_CHARGE.includes(row.key))}
            activationHours={settings.manualActivationHours}
            boardLimit={
              settings.features["ranking-boards"].premium && boardLimitsDiffer(settings.rankingBoards)
                ? settings.rankingBoards.memberLimit
                : null
            }
            mockBoards={mockBoards}
            hasCardRenewal={
              isLiveRenewal(subscription) &&
              subscription.status !== "pending" &&
              // Off for good while card payments are, so its card is never charged again.
              !(
                cardBlocked &&
                subscription.cancelAtPeriodEnd &&
                !subscription.stopsAt &&
                subscription.status !== "past_due"
              )
            }
          />
          <MemberAccessPanel
            items={timeline.items}
            earlier={timeline.earlier}
            wantMonths={
              subscription?.plan === "season" && rows.some((row) => row.key === "yearly")
            }
          />
          <MemberChangePanel rows={rows} title={suspended ? "Your renewal" : undefined} />
          <MemberReviewsPanel
            rows={reviews.rows}
            note={reviews.note}
            failed={codesFailed}
            canUse={!suspended}
          />
          {payments.failed ? (
            <Panel id="payments" title="Payments">
              <p className="text-base text-ink">
                Your payments could not be loaded. Refresh the page to try again.
              </p>
            </Panel>
          ) : (
            <MemberPaymentsPanel
              rows={paymentRows}
              page={payments.page}
              totalPages={Math.max(1, Math.ceil(payments.total / PAYMENTS_PAGE_SIZE))}
            />
          )}
        </div>
      </MemberAnnouncer>
    </>
  );
}
