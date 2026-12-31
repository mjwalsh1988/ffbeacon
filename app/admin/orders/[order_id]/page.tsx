import type { Metadata } from "next";
import { LeagueOpenLink } from "@/components/league-open-link";
import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { SetBreadcrumbLabel } from "@/components/app-shell/breadcrumb-label";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { loadSleeperHandleForUser } from "@/lib/sleeper-handle/resolve";
import { formatEastern, formatEasternDate } from "@/lib/datetime";
import { formatMoney } from "@/lib/commerce/constants";
import { mailtoHref } from "@/lib/mailto";
import { lookupCustomersStrict } from "@/lib/commerce/customers";
import { isoToEasternLocal } from "@/lib/commerce/eastern-input";
import { TEAM_REVIEW_QUESTIONS } from "@/lib/commerce/intake";
import { loadCustomerHistory, loadOrderForAdmin } from "@/lib/commerce/orders";
import { shareTurnedOff } from "@/lib/commerce/context";
import { loadOrderBlueprintView, loadOrderChoices } from "@/lib/commerce/order-snapshot";
import { membershipPlanName, membershipPriceLines, withinDays } from "@/lib/commerce/describe";
import { isMembershipContext, isTradeReviewContext, isTradeReviewIntake } from "@/lib/commerce/types";
import { withGivenAccess } from "@/lib/membership/given-access";
import { listPerkCodes } from "@/lib/membership/perk-codes";
import { IncludedReviewState, type OrderPerk } from "@/components/commerce/included-review-state";
import { membershipAccessRow, membershipRenewalWords } from "@/components/commerce/membership-order-details";
import { MembershipOrderNotices } from "@/components/admin/membership-order-notices";
import {
  loadCreditAlreadyGiven,
  loadMembershipNotices,
  loadReplacedCodes,
  type CreditAlreadyGiven,
  type MembershipNotice,
} from "../membership-order-reads";
import { TradeSummary } from "@/components/commerce/trade-summary";
import { stripeDashboardUrl, stripeDisputeUrl } from "@/lib/commerce/stripe";
import {
  disputeChip,
  FREE_CHIP,
  fulfillmentChip,
  paymentChip,
  progressStep,
  TEST_CHIP,
  workChipBeside,
} from "@/lib/commerce/transitions";
import type { Order, OrderEvent } from "@/lib/commerce/types";
import { Panel } from "@/components/dashboard-panel";
import { Leader } from "@/components/league-blueprint/sheet";
import { OrdersSubnav } from "@/components/admin/orders-subnav";
import { DeliverableEditor } from "@/components/admin/deliverable-editor";
import { InternalNotesPanel } from "@/components/admin/internal-notes-panel";
import { OrderBanners, type BannerData } from "@/components/admin/order-banners";
import { OrderEmailComposer } from "@/components/admin/order-email-composer";
import { OrderPaymentPanel } from "@/components/admin/order-payment-panel";
import { OrderTimelineAdmin } from "@/components/admin/order-timeline-admin";
import { OrderWorkflowPanel } from "@/components/admin/order-workflow-panel";
import { OrderProgress } from "@/components/commerce/order-progress";
import { StatusChip } from "@/components/commerce/status-chip";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Order" };

const UNREAD = "Could not be read just now";

const LINK =
  "inline-flex min-h-11 items-center break-all font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

function latestData(events: OrderEvent[], kind: OrderEvent["kind"]): Record<string, unknown> | null {
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].kind === kind) return (events[i].data ?? {}) as Record<string, unknown>;
  }
  return null;
}

function bannerData(order: Order, events: OrderEvent[], now: Date): BannerData {
  const opened = latestData(events, "dispute_opened");
  const duplicate = latestData(events, "duplicate_payment");
  const mismatch = latestData(events, "payment_mismatch");
  const due = typeof opened?.dueBy === "number" ? new Date(opened.dueBy * 1000).toISOString() : null;
  const hourAgo = now.getTime() - 60 * 60 * 1000;
  const receiptStale =
    order.payment_status === "paid" &&
    order.receipt_email_status !== "sent" &&
    order.paid_at != null &&
    (order.receipt_email_status !== "pending" || new Date(order.paid_at).getTime() < hourAgo);

  return {
    orderId: order.id,
    amountCents: order.amount_cents,
    membership: isMembershipContext(order.context),
    dispute: {
      open: order.dispute_status === "open",
      reason: typeof opened?.reason === "string" ? opened.reason : null,
      dueByIso: due,
      url: order.stripe_payment_intent_id
        ? stripeDisputeUrl(order.stripe_payment_intent_id, order.livemode)
        : null,
    },
    duplicate:
      order.duplicate_payment_intent_id && !order.duplicate_resolved_at
        ? {
            paymentIntentId: order.duplicate_payment_intent_id,
            amountCents: typeof duplicate?.amount === "number" ? duplicate.amount : order.amount_cents,
            url: stripeDashboardUrl(order.duplicate_payment_intent_id, order.livemode),
          }
        : null,
    mismatch:
      order.mismatch_amount_cents != null
        ? {
            reportedCents: order.mismatch_amount_cents,
            paymentIntentId:
              typeof mismatch?.paymentIntentId === "string" ? mismatch.paymentIntentId : null,
          }
        : null,
    receipt: receiptStale
      ? { status: order.receipt_email_status, error: order.receipt_email_error }
      : null,
  };
}

export default async function AdminOrderPage({ params }: { params: Promise<{ order_id: string }> }) {
  const { order_id: orderId } = await params;
  await requireAdmin(`/admin/orders/${orderId}`);
  if (!/^[0-9a-f-]{36}$/.test(orderId)) notFound();

  const admin = createAdminClient();
  const detail = await loadOrderForAdmin(admin, orderId);
  if (!detail) notFound();
  const { events, messages, deliverables } = detail;
  const order = await withGivenAccess(admin, detail.order);

  const [customers, history, handle] = await Promise.all([
    lookupCustomersStrict(admin, [order.user_id]).catch(() => null),
    loadCustomerHistory(admin, order.user_id, order.id),
    order.user_id ? loadSleeperHandleForUser(admin, order.user_id) : null,
  ]);
  const customer = order.user_id ? customers?.get(order.user_id) : undefined;

  // delivered_at with no "delivered" event is a publish that stopped half way. A
  // history that could not be read says nothing, so it is not taken for that.
  const unfinished =
    order.delivered_at != null &&
    !detail.unread?.events &&
    !events.some((e) => e.kind === "delivered");

  const now = new Date();
  const dispute = disputeChip(order.dispute_status);
  const { context, intake, product_snapshot: product } = order;
  const membership = isMembershipContext(context) ? context : null;
  const team = isMembershipContext(context) || isTradeReviewContext(context) ? null : context;
  const payment = paymentChip(order, "admin");
  const fulfillment = workChipBeside(payment, fulfillmentChip(order.fulfillment_status, membership != null));
  let perk: OrderPerk = null;
  if (membership && order.user_id) {
    try {
      const codes = await listPerkCodes(admin, order.user_id);
      const own = codes.find((c) => c.sourceOrderId === order.id) ?? null;
      perk =
        own && own.state === "replaced"
          ? { ...own, replacedByNewer: (await loadReplacedCodes(admin, order.user_id)).has(own.code) }
          : own;
    } catch (err) {
      console.error("[orders] review code read failed", order.id, err);
      perk = "unavailable";
    }
  }
  const access = membership ? membershipAccessRow(order, membership) : null;
  let notices: MembershipNotice[] | null = [];
  let creditGiven: CreditAlreadyGiven | "unavailable" | null = null;
  if (membership) {
    try {
      notices = await loadMembershipNotices(admin, order, now);
    } catch (err) {
      console.error("[orders] membership events read failed", order.id, err);
      notices = null;
    }
    try {
      creditGiven = await loadCreditAlreadyGiven(admin, order.id);
    } catch (err) {
      console.error("[orders] upgrade credit read failed", order.id, err);
      creditGiven = "unavailable";
    }
  }
  const late =
    membership &&
    order.payment_status === "paid" &&
    membership.movedFromSeasonYear != null &&
    membership.seasonYear != null &&
    membership.windowStartsAt &&
    membership.windowEndsAt
      ? {
          fromSeasonYear: membership.movedFromSeasonYear,
          alreadyHeld: membership.movedReason === "held",
          toSeasonYear: membership.seasonYear,
          startsAt: membership.windowStartsAt,
          endsAt: membership.windowEndsAt,
        }
      : null;
  const snapshot = team?.blueprint ?? null;
  // Admin checked above. The full view is never on the order row for new orders.
  const stored = team ? await loadOrderBlueprintView(admin, order.id, team.blueprint?.view) : null;
  const viewUnread = stored === "unavailable";
  const view = stored === "unavailable" ? null : stored;
  const choices = team ? await loadOrderChoices(admin, order.id) : null;
  const record = view?.header.record;
  const standing =
    view?.standing.status?.label ?? snapshot?.statusLabel ?? (viewUnread ? UNREAD : undefined);
  const notes = events
    .filter((e) => e.kind === "note" && !e.visible_to_customer)
    .reverse()
    .map((e) => ({ id: e.id, created_at: e.created_at, body: e.body, title: e.title }));
  const direction = intake.kind === "membership" || isTradeReviewIntake(intake)
    ? null
    : (TEAM_REVIEW_QUESTIONS.direction.options.find((o) => o.value === intake.direction)?.label ?? "Not sure");

  return (
    <div>
      <SetBreadcrumbLabel value={order.order_number} />
      <p className="ss-kicker">Orders</p>
      <h1 id="order-heading" tabIndex={-1} className="ss-display text-[clamp(40px,5vw,64px)] mt-2">
        Order {order.order_number}
      </h1>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <StatusChip chip={payment} />
        {fulfillment && <StatusChip chip={fulfillment} />}
        {dispute && <StatusChip chip={dispute} />}
        {order.amount_cents === 0 && <StatusChip chip={FREE_CHIP} />}
        {order.livemode === false && <StatusChip chip={TEST_CHIP} />}
      </div>
      <p className="mt-3 font-mono text-4xl font-black tabular-nums text-ink">{formatMoney(order.amount_cents)}</p>
      <p className="mt-1 text-sm text-ink-muted">Placed {formatEastern(order.created_at)}</p>
      <OrdersSubnav />

      {(detail.unread?.events || detail.unread?.messages) && (
        <p className="mt-4 text-sm font-semibold text-signal-danger">
          Part of this order&apos;s history could not be loaded just now, so notes, notices and
          messages may be missing. Reload the page before you act on it.
        </p>
      )}

      <OrderBanners data={bannerData(order, events, now)} />

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Panel id="customer" title="Customer">
            <dl>
              <Leader label="Name">
                {customers ? (customer?.displayName ?? "Deleted account") : UNREAD}
              </Leader>
              <Leader label="Email">
                {customer?.email ? (
                  <a href={mailtoHref(customer.email)} className={LINK}>
                    {customer.email}
                  </a>
                ) : customers ? (
                  "No address"
                ) : (
                  UNREAD
                )}
              </Leader>
              {handle && <Leader label="Sleeper">@{handle.username}</Leader>}
              {customer?.memberSince && (
                <Leader label="Member since">{formatEasternDate(customer.memberSince)}</Leader>
              )}
              <Leader label="Orders">
                {!history ? (
                  UNREAD
                ) : order.user_id ? (
                  <Link
                    href={`/admin/orders?customer=${order.user_id}` as Route}
                    className={`${LINK} min-w-11 justify-end`}
                    aria-label={`${history.orderCount} ${history.orderCount === 1 ? "order" : "orders"} from this customer`}
                  >
                    {history.orderCount}
                  </Link>
                ) : (
                  history.orderCount
                )}
              </Leader>
            </dl>
            {history && history.openChargebacksElsewhere > 0 && (
              <p className="mt-2 text-sm font-semibold text-signal-danger">
                {history.openChargebacksElsewhere} open chargeback
                {history.openChargebacksElsewhere === 1 ? "" : "s"} on another order
              </p>
            )}
          </Panel>

          <Panel id="order" title="Order">
            <dl>
              <Leader label="Product">{membership ? product.name : `${product.name}, tier ${product.tier_rank}`}</Leader>
              <Leader label="List price">{formatMoney(order.list_price_cents)}</Leader>
              {order.origin === "admin" ? (
                <Leader label="Discount">Complimentary, created by you</Leader>
              ) : (
                order.discount_cents > 0 && (
                  <Leader label="Discount">
                    {formatMoney(order.discount_cents)} off{order.coupon_code ? ` with ${order.coupon_code}` : ""}
                  </Leader>
                )
              )}
              <Leader label="Amount">{formatMoney(order.amount_cents)}</Leader>
              <Leader label="Method">{order.payment_method}</Leader>
              <Leader label="Payment">{paymentChip(order, "admin").word}</Leader>
              {order.refunded_cents > 0 && (
                <Leader label="Refunded so far">{formatMoney(order.refunded_cents)}</Leader>
              )}
              {order.paid_at && <Leader label="Paid at">{formatEastern(order.paid_at)}</Leader>}
              {order.paid_via && <Leader label="Paid via">{order.paid_via}</Leader>}
              {order.stripe_session_id && (
                <Leader label="Stripe session">
                  <span className="break-all font-mono text-xs">{order.stripe_session_id}</span>
                </Leader>
              )}
              {order.stripe_payment_intent_id && (
                <Leader label="Payment intent">
                  <a
                    href={stripeDashboardUrl(order.stripe_payment_intent_id, order.livemode)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${LINK} font-mono text-xs`}
                  >
                    {order.stripe_payment_intent_id}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </Leader>
              )}
              {order.external_payment_reference && (
                <Leader label="Reference">{order.external_payment_reference}</Leader>
              )}
              {!membership && (
                <>
                  {order.due_at && <Leader label="Due by">{formatEastern(order.due_at)}</Leader>}
                  <Leader label="Turnaround">{withinDays(product.turnaround_days)}</Leader>
                </>
              )}
            </dl>
          </Panel>

          {membership && (
            <Panel id="membership" title="Membership">
              <MembershipOrderNotices
                orderId={order.id}
                userId={order.user_id}
                notices={notices}
                late={late}
              />
              <dl>
                <Leader label="Plan">{membershipPlanName(membership.plan)}</Leader>
                {access && <Leader label={access.label}>{access.value}</Leader>}
                <Leader label="Kind">{membership.renewal ? "Renewal" : "New purchase"}</Leader>
                {membership.upgradeFromPlan && (
                  <Leader label="Upgraded from">{membershipPlanName(membership.upgradeFromPlan)}</Leader>
                )}
              </dl>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                <span className="font-semibold text-ink">Renewal when ordered: </span>
                {membershipRenewalWords(membership, order)}
              </p>
              {membership.renewalConsent && (
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  <span className="font-semibold text-ink">
                    {`Agreed ${formatEastern(membership.renewalConsent.at)}: `}
                  </span>
                  {membership.renewalConsent.sentence}
                </p>
              )}
              {membership.monthlyEnding && (
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  <span className="font-semibold text-ink">Chosen for their monthly plan: </span>
                  {membership.monthlyEnding.text}
                </p>
              )}
              <h3 className="mt-4 text-sm font-bold text-ink">Price</h3>
              <dl className="mt-1">
                {membershipPriceLines({ ...order, context: membership }).map((line) => (
                  <Leader key={line.label} label={line.label}>
                    {line.value}
                  </Leader>
                ))}
              </dl>
              <h3 className="mb-1 mt-4 text-sm font-bold text-ink">Included review</h3>
              <IncludedReviewState
                included={membership.includedReview}
                perk={perk}
                paymentStatus={order.payment_status}
              />
            </Panel>
          )}

          {team ? (
            <Panel id="team" title="Team">
              <dl>
                <Leader label="Team">{team.teamName}</Leader>
                <Leader label="League">{`${team.leagueName}, ${team.season}`}</Leader>
                {record && (
                  <Leader label="Record">{`${record.wins}-${record.losses}${record.ties ? `-${record.ties}` : ""}`}</Leader>
                )}
                {/* An order with no Game Plan never had a stored record to read. */}
                {viewUnread && snapshot && <Leader label="Record">{UNREAD}</Leader>}
                <Leader label="Format">{team.formatDisplay}</Leader>
                <Leader label="Values">{team.sourceDisplay}</Leader>
                {snapshot ? (
                  <>
                    <Leader label="Overall grade">{`${snapshot.overall.toFixed(1)} of 10`}</Leader>
                    {standing && <Leader label="Standing">{standing}</Leader>}
                  </>
                ) : (
                  <Leader label="Game Plan">No Game Plan was built at order time</Leader>
                )}
              </dl>
              <ul role="list" className="mt-2 flex flex-wrap gap-x-4">
                {(
                  [
                    ["Game Plan", team.links.blueprint],
                    ["Overview", team.links.overview],
                    ["Lineups", team.links.lineups],
                    ["Trade Ideas", team.links.tradeIdeas],
                  ] as const
                ).map(([label, href]) => (
                  <li key={label}>
                    <LeagueOpenLink href={href} className={LINK}>
                      {label}
                    </LeagueOpenLink>
                  </li>
                ))}
              </ul>
              {choices && (
                <>
                  <h3 className="mt-4 text-sm font-bold text-ink">Their Game Plan choices when they ordered</h3>
                  {choices === "unavailable" ? (
                    <p className="mt-1 text-sm text-ink-muted">These could not be read just now. Reload the page.</p>
                  ) : (
                    <>
                      <p className="mt-1 text-sm text-ink-muted">
                        The grade and standing above are the standard plan, without these.
                      </p>
                      <dl className="mt-2 space-y-3 text-sm">
                        {choices.map((group) => (
                          <div key={group.title}>
                            <dt className="font-semibold text-ink">{group.title}</dt>
                            {group.items.map((item) => (
                              <dd key={item} className="mt-0.5 break-words text-ink">
                                {item}
                              </dd>
                            ))}
                          </div>
                        ))}
                      </dl>
                    </>
                  )}
                </>
              )}
            </Panel>
          ) : (
            isTradeReviewContext(context) &&
            // One read, made only for a trade order that stored a share link.
            [context.links.share ? await shareTurnedOff(admin, context.shareId) : false].map((shareOff) => (
              <Panel key="trade" id="trade" title="Trade">
                <TradeSummary trade={context.trade} compact />
                <dl className="mt-3">
                  <Leader label="Values">FF Beacon Values</Leader>
                  {context.trade.valueSnapshotLabel && (
                    <Leader label="Priced">{context.trade.valueSnapshotLabel}</Leader>
                  )}
                  <Leader label="Saved">{shareOff ? "Share link turned off" : context.isPublic ? "Public share link" : "Private copy"}</Leader>
                </dl>
                <ul role="list" className="mt-2 flex flex-wrap gap-x-4">
                  {context.links.share && !shareOff && (
                    <li>
                      <Link href={context.links.share as Route} className={LINK}>
                        Share page
                      </Link>
                    </li>
                  )}
                  <li>
                    <Link href={context.links.calculator as Route} className={LINK}>
                      Trade calculator
                    </Link>
                  </li>
                </ul>
              </Panel>
            ))
          )}

          {intake.kind !== "membership" && (
            <Panel id="intake" title="Intake">
              {isTradeReviewIntake(intake) ? (
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">Notes</dt>
                    <dd className="mt-0.5 whitespace-pre-line break-words text-ink">
                      {intake.notes || "None given. Review the trade on its own."}
                    </dd>
                  </div>
                </dl>
              ) : (
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">Direction</dt>
                    <dd className="mt-0.5 text-ink">{direction}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">Questions</dt>
                    <dd className="mt-0.5 whitespace-pre-line break-words text-ink">{intake.questions || "None given."}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">Off limits</dt>
                    <dd className="mt-0.5 whitespace-pre-line break-words text-ink">{intake.offLimits || "None given."}</dd>
                  </div>
                </dl>
              )}
            </Panel>
          )}

          <Panel id="internal-notes" title="Internal notes">
            <InternalNotesPanel orderId={order.id} notes={notes} />
          </Panel>
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-3">
          {!membership && (
            <Panel id="workflow" title="Workflow">
              <OrderProgress steps={progressStep(order)} />
              <div className="mt-6 border-t border-line-soft pt-6">
                <OrderWorkflowPanel
                  orderId={order.id}
                  status={order.fulfillment_status}
                  paid={order.payment_status === "paid"}
                  listed={order.amount_cents > 0 && order.refunded_cents === 0}
                />
              </div>
            </Panel>
          )}

          <Panel id="payment" title="Payment">
            <OrderPaymentPanel
              orderId={order.id}
              method={order.payment_method}
              paymentStatus={order.payment_status}
              amountCents={order.amount_cents}
              refundedCents={order.refunded_cents}
              refundedAt={order.refunded_at}
              reportedAt={order.customer_reported_paid_at}
              reference={order.external_payment_reference}
              nowEastern={isoToEasternLocal(now.toISOString())}
              membership={membership != null}
              creditGiven={creditGiven}
            />
          </Panel>

          {!membership && (
            <Panel id="deliverable" title="Deliverable">
              <DeliverableEditor
                orderId={order.id}
                deliverables={deliverables}
                disputeOpen={order.dispute_status === "open"}
                delivered={order.fulfillment_status === "delivered" && !unfinished}
                everDelivered={order.delivered_at != null && !unfinished}
                unfinished={unfinished}
                paid={order.payment_status === "paid"}
              />
            </Panel>
          )}

          <Panel id="email" title="Email the customer">
            <OrderEmailComposer orderId={order.id} />
          </Panel>

          <Panel id="timeline" title="Timeline">
            <OrderTimelineAdmin events={events} messages={messages} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
