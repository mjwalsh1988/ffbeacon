import { readerAccess } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SetBreadcrumbLabel } from "@/components/app-shell/breadcrumb-label";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { shareTurnedOff } from "@/lib/commerce/context";
import { loadOfferState } from "@/lib/commerce/offer";
import { orderPayNotice } from "@/lib/commerce/order-notice";
import { loadOrderForOwner } from "@/lib/commerce/orders";
import { canReconcile, reconcileStripeOrder } from "@/lib/commerce/reconcile";
import { isMembershipContext, isTradeReviewContext } from "@/lib/commerce/types";
import { withGivenAccess } from "@/lib/membership/given-access";
import { listPerkCodes } from "@/lib/membership/perk-codes";
import { loadMembershipSettings } from "@/lib/membership/settings";
import type { OrderPerk } from "@/components/commerce/included-review-state";
import { OrderPaidTracker } from "@/components/commerce/order-paid-tracker";
import { OrderSheet } from "@/components/commerce/order-sheet";
import { SuspendedOrderNote } from "@/components/commerce/suspended-order-note";

export const metadata: Metadata = {
  // Absolute: open to a suspended account, see app/my-beacon/layout.tsx.
  title: { absolute: "Order | My Beacon" },
  robots: { index: false, follow: false },
};

/**
 * One order. Read with the SESSION client, so a foreign id returns nothing and the
 * page 404s. When a card payment has not been recorded yet, the page asks Stripe
 * rather than waiting on the webhook; `?session_id=` only decides what the page
 * says, and is never used to look anything up.
 */
export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ order_id: string }>;
  searchParams: Promise<{ pay?: string; session_id?: string; existing?: string }>;
}) {
  const { order_id: orderId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(orderId)) notFound();

  // The layout draws no masthead for a suspended account, so the h1 is here.
  const reader = await readerAccess();
  const suspended = reader.state === "suspended";
  const supabase = await createClient();
  let detail = await loadOrderForOwner(supabase, orderId);
  if (!detail) notFound();

  const admin = createAdminClient();
  const offer = await loadOfferState(admin);

  let confirming = false;
  if (canReconcile(detail.order, new Date())) {
    const result = await reconcileStripeOrder(admin, detail.order, offer.settings);
    if (result === "paid") {
      // The payment is recorded; a failed second read must not take the page down.
      const fresh = await loadOrderForOwner(supabase, orderId).catch(() => null);
      if (fresh) detail = fresh;
      else confirming = true;
    } else if (sp.session_id && sp.session_id === detail.order.stripe_session_id) {
      confirming = detail.order.payment_status === "unpaid";
    } else if (result === "throttled") {
      confirming = true;
    }
  }

  const payNotice = orderPayNotice({
    confirming,
    pay: sp.pay,
    existing: sp.existing,
    reported: !!detail.order.customer_reported_paid_at,
  });

  detail = { ...detail, order: await withGivenAccess(admin, detail.order) };
  const { order } = detail;
  const paid = order.payment_status === "paid" && order.paid_at != null;
  const membership = isMembershipContext(order.context);

  // The session read above proved the order is this reader's, so its own user id
  // is safe to read codes for with the service role.
  let perk: OrderPerk = null;
  if (membership && order.user_id) {
    try {
      const codes = await listPerkCodes(admin, order.user_id);
      perk = codes.find((c) => c.sourceOrderId === order.id) ?? null;
    } catch (err) {
      console.error("[orders] review code read failed", order.id, err);
      perk = "unavailable";
    }
  }

  const activationHours = membership
    ? (await loadMembershipSettings(admin)).manualActivationHours
    : undefined;

  const shareOff =
    isTradeReviewContext(order.context) && order.context.links?.share
      ? await shareTurnedOff(admin, order.context.shareId)
      : false;

  return (
    <>
      {/* The path ends in the order's id, so the page names itself by its number. */}
      <SetBreadcrumbLabel value={order.order_number} />
      {suspended && (
        <>
          <h1 className="ss-display mb-4 text-[clamp(40px,5.5vw,72px)] text-ink">Your order</h1>
          <SuspendedOrderNote>This account is suspended, so this order cannot be changed.</SuspendedOrderNote>
        </>
      )}
      {/* The event counts reviews, so a membership is left out of it. */}
      {paid && !membership && (
        <OrderPaidTracker
          orderId={order.id}
          paidAt={order.paid_at as string}
          tier={order.product_snapshot.slug}
          method={order.payment_method}
          value={order.amount_cents / 100}
        />
      )}
      <OrderSheet
        detail={detail}
        methods={offer.availability.methods}
        payNotice={payNotice}
        readOnly={suspended}
        perk={perk}
        shareOff={shareOff}
        activationHours={activationHours}
      />
    </>
  );
}
