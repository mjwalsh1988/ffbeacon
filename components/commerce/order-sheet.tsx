/**
 * One order, as one sheet: a letterhead with the amount in the place the Blueprint
 * puts its grade, then numbered sections. Everything here reached the page through
 * the reader's own session, so RLS has already decided what they can see.
 *
 * The heading is "Order FFB-100001" at h2, because My Beacon's layout holds the
 * page's h1 and every child page starts at h2.
 */

import Link from "next/link";
import type { Route } from "next";
import { formatEastern, formatEasternDate, formatEasternShortDate } from "@/lib/datetime";
import { REFUND_POLICY_SENTENCE, SELLER_EMAIL, formatMoney } from "@/lib/commerce/constants";
import {
  laterStartSentence,
  membershipPlanName,
  membershipPriceLines,
  reorderPlace,
} from "@/lib/commerce/describe";
import { NOT_OPENED } from "@/lib/commerce/order-notice";
import { leaguePath } from "@/lib/league-links";
import { isPastCardDeadline } from "@/lib/membership/order-age";
import { tradeReviewHref } from "./review-href";
import { TEAM_REVIEW_QUESTIONS, TRADE_REVIEW_QUESTIONS } from "@/lib/commerce/intake";
import type { OrderDetail } from "@/lib/commerce/orders";
import { sectionNumbers } from "@/lib/commerce/section-numbers";
import {
  FULFILLMENT_LABEL,
  FREE_CHIP,
  paymentChip,
  progressStep,
  workChipBeside,
  type Chip,
} from "@/lib/commerce/transitions";
import {
  isMembershipContext,
  isTradeReviewContext,
  isTradeReviewIntake,
  type Order,
  type OrderDeliverable,
  type PaymentMethod,
} from "@/lib/commerce/types";
import { Leader, RULED, Sheet, SheetSection } from "@/components/league-blueprint/sheet";
import { IncludedReviewState, type OrderPerk } from "./included-review-state";
import { IntakeUpdateForm } from "./intake-update-form";
import {
  membershipAccessRow,
  membershipRenewalWords,
  membershipStatusSentence,
} from "./membership-order-details";
import { OrderProgress } from "./order-progress";
import { OrderTimeline } from "./order-timeline";
import { PayPanel } from "./pay-panel";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "@/lib/membership/default-settings";
import { RichTextView } from "./rich-text-view";
import { StatusChip } from "./status-chip";
import { TradeSummary } from "./trade-summary";

const LINK =
  "inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

const TITLE_ID = "order-title";

const METHOD_WORD: Record<PaymentMethod, string> = {
  stripe: "Stripe",
  paypal: "PayPal",
  venmo: "Venmo",
  complimentary: "No payment needed",
};

const RECORDING_CHIP: Chip = { word: "Recording payment", tone: "warning" };
const RECORDING =
  "This order is a renewal, and we are recording its payment. There is nothing to pay or cancel here. Check this page again in a few minutes.";

function statusSentence(order: Order): string {
  const word = order.payment_method === "venmo" ? "Venmo" : "PayPal";
  switch (order.payment_status) {
    case "unpaid":
      return "Waiting for your payment.";
    case "awaiting_confirmation":
      return order.customer_reported_paid_at
        ? `We confirm ${word} payments by hand, usually within a day. This page updates as soon as we do.`
        : `Waiting for your ${word} payment.`;
    case "expired":
      return "The payment did not arrive in time. Nothing was charged.";
    case "cancelled":
      return "This order was canceled.";
    case "refunded":
      return `This order was refunded on ${formatEastern(order.refunded_at)}.`;
    case "paid":
      break;
  }
  switch (order.fulfillment_status) {
    case "queued":
      return `It is in our queue. Expect it by ${formatEastern(order.due_at)}.`;
    case "in_progress":
      return `We are working on it now. Expect it by ${formatEastern(order.due_at)}.`;
    case "delivered":
      return `Delivered ${formatEastern(order.delivered_at)}.`;
    default:
      return "This order has closed.";
  }
}

function fileSize(bytes: number | null): string {
  if (bytes == null) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AmountBox({ order, recording }: { order: Order; recording: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center border-t border-line px-0 py-4 text-center sm:w-56">
      <p className="ss-kicker">Amount</p>
      <p className="ss-display mt-2 text-6xl tabular-nums sm:text-7xl">
        {formatMoney(order.amount_cents)}
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
        <StatusChip chip={recording ? RECORDING_CHIP : paymentChip(order, "customer")} />
        {order.amount_cents === 0 && <StatusChip chip={FREE_CHIP} />}
      </div>
    </div>
  );
}

function ReviewSection({
  number,
  order,
  sections,
  attachments,
}: {
  number: string;
  order: Order;
  sections: OrderDeliverable[];
  attachments: OrderDeliverable[];
}) {
  const premium = order.product_snapshot.family === "team-review" && order.product_snapshot.tier_rank >= 2;
  return (
    <SheetSection id="your-review" number={number} title="Your review">
      <div className="space-y-8">
        {sections.map((section) => {
          const updated =
            section.published_at && new Date(section.updated_at) > new Date(section.published_at);
          return (
            <section key={section.id} aria-labelledby={`deliverable-${section.id}`}>
              <h3 id={`deliverable-${section.id}`} className="text-lg font-bold tracking-tight text-ink">
                {section.title}
              </h3>
              <div className="mt-2">
                <RichTextView text={section.body ?? ""} headingLevel={4} />
              </div>
              {updated && (
                <p className="mt-2 font-mono text-xs text-ink-muted">Updated {formatEastern(section.updated_at)}</p>
              )}
            </section>
          );
        })}
        {attachments.length > 0 && (
          <div>
            <h3 className="text-sm font-bold text-ink">Attachments</h3>
            <ul role="list" className={`mt-2 ${RULED}`}>
              {attachments.map((file) => (
                <li key={file.id}>
                  <a
                    href={`/api/orders/${order.id}/files/${file.id}`}
                    className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 py-2 text-sm font-semibold text-accent underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <span className="min-w-0 break-all">{file.file_name ?? file.title}</span>
                    <span className="font-mono text-xs font-normal text-ink-muted">{fileSize(file.file_size)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {premium && (
          <p className="text-sm leading-relaxed text-ink-muted">
            You have one follow-up question included. Reply to the delivery email within 7 days, or write to{" "}
            <a
              href={`mailto:${SELLER_EMAIL}`}
              className="inline-flex min-h-11 items-center break-all font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {SELLER_EMAIL}
            </a>
            , and we will answer it.
          </p>
        )}
      </div>
    </SheetSection>
  );
}

function IntakeSection({ number, order, readOnly }: { number: string; order: Order; readOnly: boolean }) {
  const { intake } = order;
  if (intake.kind === "membership") return null;
  if (isTradeReviewIntake(intake)) {
    return (
      <SheetSection id="what-you-told" number={number} title="What you told us">
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              {TRADE_REVIEW_QUESTIONS.notes.label}
            </dt>
            <dd className="mt-0.5 whitespace-pre-line break-words text-ink">
              {intake.notes || "Nothing added, so we review the trade on its own."}
            </dd>
          </div>
        </dl>
      </SheetSection>
    );
  }
  const awaitingAnswers =
    intake.providedBy === "admin" && order.fulfillment_status === "queued" && !intake.questions;
  const directionLabel =
    TEAM_REVIEW_QUESTIONS.direction.options.find((o) => o.value === intake.direction)?.label ?? "Not sure";
  const fixed = order.fulfillment_status !== "queued" && intake.providedBy === "admin" && !intake.questions;
  return (
    <SheetSection id="what-you-told" number={number} title="What you told us">
      {awaitingAnswers ? (
        readOnly ? (
          <p className="text-sm leading-relaxed text-ink-muted">
            The questions for this review have not been answered.
          </p>
        ) : (
          <IntakeUpdateForm orderId={order.id} />
        )
      ) : fixed ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          We have started on the review, so the questions are set. Reply to any email about this order to add something.
        </p>
      ) : (
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              {TEAM_REVIEW_QUESTIONS.direction.legend}
            </dt>
            <dd className="mt-0.5 text-ink">{directionLabel}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              {TEAM_REVIEW_QUESTIONS.questions.label}
            </dt>
            <dd className="mt-0.5 whitespace-pre-line break-words text-ink">{intake.questions || "Nothing added."}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              {TEAM_REVIEW_QUESTIONS.offLimits.label}
            </dt>
            <dd className="mt-0.5 whitespace-pre-line break-words text-ink">{intake.offLimits || "Nothing added."}</dd>
          </div>
        </dl>
      )}
    </SheetSection>
  );
}

export function OrderSheet({
  detail,
  methods,
  payNotice,
  readOnly = false,
  perk = null,
  shareOff = false,
  activationHours = DEFAULT_MEMBERSHIP_SETTINGS.manualActivationHours,
}: {
  detail: OrderDetail;
  methods: PaymentMethod[];
  payNotice: string | null;
  /** A suspended account: the order and its files, with no pay or intake control. */
  readOnly?: boolean;
  /** The review code a membership order issued. */
  perk?: OrderPerk;
  /** The order's share page has been turned off, so it is not linked. */
  shareOff?: boolean;
  /** The membership setting; only a membership order says it. */
  activationHours?: number;
}) {
  const { order, events, messages, deliverables } = detail;
  const { context, product_snapshot: product } = order;
  const payable =
    order.payment_status === "unpaid" ||
    order.payment_status === "awaiting_confirmation" ||
    order.payment_status === "expired";
  const membership = isMembershipContext(context) ? context : null;
  // A renewal order is written after Stripe charged the card, so it is never paid
  // here: the same rule as isRenewalOrder in app/actions/commerce.ts.
  const recording = payable && membership?.renewal === true;
  const showPay = payable && !readOnly && !recording;
  // The same limit the pay actions refuse on. A membership is priced again instead.
  const startOver =
    !isMembershipContext(context) && order.payment_method === "stripe" && isPastCardDeadline(order, new Date())
      ? {
          href: isTradeReviewContext(context)
            ? tradeReviewHref(context.shareId)
            : leaguePath(context.sleeperLeagueId, `/review?roster=${context.rosterId}`),
          place: reorderPlace(context),
        }
      : null;
  const work = workChipBeside(paymentChip(order, "customer"), FULFILLMENT_LABEL[order.fulfillment_status]);
  const access = membership ? membershipAccessRow(order, membership) : null;
  const hasPerk = membership != null && (membership.includedReview != null || perk != null);
  const paidOrder = order.payment_status === "paid" || order.payment_status === "refunded";
  const sections = deliverables.filter((d) => d.kind === "section");
  const attachments = deliverables.filter((d) => d.kind === "attachment");
  const showReview =
    !membership &&
    (order.fulfillment_status === "delivered" || order.fulfillment_status === "in_progress") &&
    (sections.length > 0 || attachments.length > 0);
  // In page order. A section that is not drawn is left out, so the numbers never skip.
  const number = sectionNumbers([
    membership ? "membership" : "progress",
    showPay && "pay",
    membership != null && "price",
    hasPerk && "included-review",
    showReview && "your-review",
    isTradeReviewContext(context) && "the-trade",
    order.intake.kind !== "membership" && "what-you-told",
    "timeline",
    "help",
  ]);

  return (
    <Sheet labelledBy={TITLE_ID}>
      <header className="px-5 pb-6 pt-7 sm:px-8 sm:pt-8">
        <p className="flex items-center gap-3">
          {/* The site's own mark, decorative: the words beside it name the author. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/ff-beacon-mark-96.png" alt="" width={28} height={28} className="h-7 w-7 shrink-0" />
          <span className="text-sm font-semibold text-ink">FF Beacon</span>
          <span aria-hidden="true" className="h-3.5 w-0.5 bg-ink" />
          <span className="ss-kicker">Order</span>
        </p>
        <div className="mt-6 grid gap-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
          <div className="min-w-0">
            <h2 id={TITLE_ID} className="ss-display break-words text-[clamp(36px,6vw,64px)] tabular-nums text-ink">
              Order {order.order_number}
            </h2>
            <p className="mt-1 text-lg font-bold tracking-tight text-ink">{product.name}</p>
            <dl className="mt-4 grid gap-x-8 lg:grid-cols-2">
              {isMembershipContext(context) ? (
                <>
                  <Leader label="Plan">{membershipPlanName(context.plan)}</Leader>
                  {access && <Leader label={access.label}>{access.value}</Leader>}
                </>
              ) : isTradeReviewContext(context) ? (
                <>
                  <Leader label="Trade">{context.summary}</Leader>
                  <Leader label="Verdict">{context.trade.verdictLabel}</Leader>
                  <Leader label="Format">{context.trade.formatDisplay}</Leader>
                  <Leader label="Values">FF Beacon Values</Leader>
                </>
              ) : (
                <>
                  <Leader label="Team">{context.teamName}</Leader>
                  <Leader label="League">{context.leagueName}</Leader>
                  <Leader label="Season">{context.season}</Leader>
                  <Leader label="Format">{context.formatDisplay}</Leader>
                  <Leader label="Values">{context.sourceDisplay}</Leader>
                </>
              )}
              <Leader label="Ordered">{formatEastern(order.created_at)}</Leader>
              {order.paid_at && <Leader label="Paid">{formatEastern(order.paid_at)}</Leader>}
              {!membership &&
                (order.delivered_at ? (
                  <Leader label="Delivered">{formatEastern(order.delivered_at)}</Leader>
                ) : (
                  order.due_at && <Leader label="Due by">{formatEastern(order.due_at)}</Leader>
                ))}
              <Leader label="Payment">{METHOD_WORD[order.payment_method]}</Leader>
              {!membership && order.coupon_code && order.discount_cents > 0 && (
                <Leader label="Code">
                  {order.coupon_code}, {formatMoney(order.discount_cents)} off
                </Leader>
              )}
              {order.external_payment_reference && (
                <Leader label="Reference">{order.external_payment_reference}</Leader>
              )}
              {order.refunded_cents > 0 && (
                <Leader label="Refunded">{formatMoney(order.refunded_cents)}</Leader>
              )}
            </dl>
          </div>
          <AmountBox order={order} recording={recording} />
        </div>
      </header>

      {membership ? (
        <SheetSection id="membership" number={number.membership} title="Membership">
          <div className="max-w-2xl space-y-2 text-sm leading-relaxed text-ink-muted">
            <p>
              {recording
                ? RECORDING
                : membershipStatusSentence(
                    order,
                    formatEastern(order.refunded_at),
                    activationHours,
                    membership.accessWaiting,
                  )}
            </p>
            {(payable || order.payment_status === "paid") && (
              <>
                <p>
                  <span className="font-semibold text-ink">Renewal when ordered: </span>
                  {membershipRenewalWords(membership, order)}
                </p>
                {membership.monthlyEnding && (
                  <p>
                    <span className="font-semibold text-ink">Your monthly plan: </span>
                    {membership.monthlyEnding.text}
                  </p>
                )}
                <p>
                  <Link href={"/my-beacon/membership" as Route} className={LINK}>
                    See your membership as it stands today
                  </Link>
                </p>
              </>
            )}
          </div>
        </SheetSection>
      ) : (
        <SheetSection id="progress" number={number.progress} title="Progress">
          {/* The amount box already shows the payment chip, so the same word is not drawn twice. */}
          {work && (
            <div className="mb-4 flex flex-wrap items-center gap-1.5">
              <StatusChip chip={work} />
            </div>
          )}
          <OrderProgress
            steps={progressStep(order)}
            times={{
              ordered: formatEasternShortDate(order.created_at),
              paid: order.paid_at ? formatEasternShortDate(order.paid_at) : null,
              in_progress: order.started_at ? formatEasternShortDate(order.started_at) : null,
              delivered: order.delivered_at ? formatEasternShortDate(order.delivered_at) : null,
            }}
          />
          <p className="mt-4 text-sm leading-relaxed text-ink-muted">{statusSentence(order)}</p>
        </SheetSection>
      )}

      {showPay && (
        <SheetSection id="pay" number={number.pay} title="Pay">
          <PayPanel
            orderId={order.id}
            orderNumber={order.order_number}
            amountCents={order.amount_cents}
            paymentMethod={order.payment_method}
            paymentStatus={order.payment_status}
            reportedAt={order.customer_reported_paid_at}
            methods={methods}
            // A closed order cannot be retried, so that notice would be wrong.
            notice={startOver && payNotice === NOT_OPENED ? null : payNotice}
            startOver={startOver}
            membershipPlan={membership?.plan ?? null}
            laterStart={laterStartSentence(order)}
            activationHours={activationHours}
          />
        </SheetSection>
      )}

      {membership && (
        <SheetSection id="price" number={number.price} title="Price">
          <dl className="max-w-2xl">
            {membershipPriceLines({ ...order, context: membership }).map((line) => (
              <Leader key={line.label} label={line.label}>
                {line.value}
              </Leader>
            ))}
          </dl>
        </SheetSection>
      )}

      {membership && hasPerk && (
        <SheetSection id="included-review" number={number["included-review"]} title="Included review">
          <IncludedReviewState
            included={membership.includedReview}
            perk={perk}
            paymentStatus={order.payment_status}
          />
        </SheetSection>
      )}

      {showReview && (
        <ReviewSection number={number["your-review"]} order={order} sections={sections} attachments={attachments} />
      )}

      {isTradeReviewContext(context) && (
        <SheetSection
          id="the-trade"
          number={number["the-trade"]}
          title="The trade"
          helper="As Signal Check priced it when you ran it. The review is written about this exact deal."
        >
          <div className="max-w-2xl">
            <TradeSummary trade={context.trade} />
            {context.links.share && !shareOff && (
              <Link href={context.links.share as Route} className={`mt-3 ${LINK}`}>
                Open this verdict in Signal Check
              </Link>
            )}
          </div>
        </SheetSection>
      )}

      <IntakeSection number={number["what-you-told"]} order={order} readOnly={readOnly} />

      <SheetSection id="timeline" number={number.timeline} title="Timeline">
        <OrderTimeline
          events={events}
          messages={messages}
          unread={detail.unread?.events || detail.unread?.messages}
        />
      </SheetSection>

      <SheetSection id="help" number={number.help} title="Help">
        <div className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <p>
            Something wrong with this order? Reply to any email about it, or write to{" "}
            <a
              href={`mailto:${SELLER_EMAIL}`}
              className="inline-flex min-h-11 items-center break-all font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {SELLER_EMAIL}
            </a>{" "}
            and quote {order.order_number}.
          </p>
          {paidOrder && (
            <p>
              {membership
                ? "All sales are final. We consider refund requests case by case."
                : REFUND_POLICY_SENTENCE}
            </p>
          )}
          <p>
            <Link
              href={"/terms" as Route}
              className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              Terms of Service
            </Link>
          </p>
          <p className="font-mono text-xs text-ink-subtle">Placed {formatEasternDate(order.created_at)}, sold by FF Beacon.</p>
        </div>
      </SheetSection>
    </Sheet>
  );
}
