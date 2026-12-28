import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MembershipCardBlockPanel } from "@/components/admin/membership-card-block-panel";
import { MembershipExtendForm } from "@/components/admin/membership-extend-form";
import { MembershipGrantForm } from "@/components/admin/membership-grant-form";
import { MembershipRemovePanel } from "@/components/admin/membership-remove-panel";
import { MembershipRenewalPanel } from "@/components/admin/membership-renewal-panel";
import { membershipSeasonOptions } from "@/components/admin/membership-season-options";
import { ORDER_HEADING_ID } from "@/components/admin/order-constants";
import { Pager } from "@/components/admin/pager";
import { RULED } from "@/components/league-blueprint/sheet";
import { requireAdmin } from "@/lib/admin-auth";
import { formatMoney } from "@/lib/commerce/constants";
import { lookupCustomers } from "@/lib/commerce/customers";
import { formatEastern } from "@/lib/datetime";
import {
  loadMemberDetail,
  MEMBER_STATE_LABELS,
  PLAN_LABELS,
  renewalChargeWords,
  renewalHoldWords,
  smallerRenewalPlans,
  summarizeMember,
} from "@/lib/membership/admin";
import { hasOpenChargeback, readCardBlock } from "@/lib/membership/open-chargebacks";
import { listPerkCodes } from "@/lib/membership/perk-codes";
import { scheduledEnd } from "@/lib/membership/season-switch";
import { loadMembershipSettingsStrict } from "@/lib/membership/settings";
import type { MembershipPeriod, PeriodPlan } from "@/lib/membership/types";
import { loadWaitingRenewal } from "@/lib/membership/waiting-renewal";
import { createAdminClient } from "@/lib/supabase/server";
import { eventWords } from "../event-words";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Member" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REVOKED_WORDS = {
  refund: "refunded",
  dispute: "charged back",
  upgrade: "replaced by an upgrade",
  admin: "removed by the admin",
} as const;

const LINK = "inline-flex min-h-11 items-center underline underline-offset-4";

const planLabel = (plan: string) => PLAN_LABELS[plan as PeriodPlan] ?? plan;

function periodLabel(period: MembershipPeriod): string {
  return `${PLAN_LABELS[period.plan]}, ${formatEastern(period.startsAt)} to ${formatEastern(period.endsAt)}`;
}

function periodState(period: MembershipPeriod, now: Date): string {
  if (period.revokedAt) {
    const why = period.revokedReason ? REVOKED_WORDS[period.revokedReason] : "revoked";
    return `Revoked ${formatEastern(period.revokedAt)}, ${why}`;
  }
  if (new Date(period.endsAt) <= now) return "Ended";
  return new Date(period.startsAt) > now ? "Coming" : "Current";
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="ss-rule-section mt-10 pt-4">
      <h2 id={id} className="ss-display text-[32px]">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-3 text-sm text-ink-muted">{children}</p>;
}

export default async function AdminMemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ user_id: string }>;
  searchParams: Promise<{ events?: string }>;
}) {
  const { user_id: userId } = await params;
  await requireAdmin(`/admin/membership/${userId}`);
  if (!UUID.test(userId)) notFound();
  const wantedPage = Math.max(1, Number.parseInt((await searchParams).events ?? "1", 10) || 1);

  const admin = createAdminClient();
  const now = new Date();
  const [detail, codes, customers, settings, waiting, chargebackOpen, cardBlock] = await Promise.all([
    loadMemberDetail(admin, userId, wantedPage),
    listPerkCodes(admin, userId, now),
    lookupCustomers(admin, [userId]),
    loadMembershipSettingsStrict(admin),
    loadWaitingRenewal(admin, userId, now),
    hasOpenChargeback(admin, userId),
    readCardBlock(admin, userId),
  ]);
  const email = customers.get(userId)?.email ?? null;
  const { periods, subscriptions, orders, events, eventsPage, eventPages } = detail;
  if (!email && periods.length === 0 && subscriptions.length === 0 && orders.length === 0) {
    notFound();
  }

  const renewal = subscriptions.find((s) => s.status !== "canceled") ?? null;
  const member = summarizeMember(userId, periods, renewal, now);
  const open = periods.filter((p) => !p.revokedAt && new Date(p.endsAt) > now);
  // Periods are read latest end first.
  const lastEnd = open[0]?.endsAt ?? null;

  const seasonRenewal = waiting
    ? `Season pass renewal, set up when monthly stops. First charge ${waiting.amountCents === null ? "" : `${formatMoney(waiting.amountCents)} `}on ${formatEastern(waiting.renewsAt)}.`
    : null;
  const hold = renewal ? renewalHoldWords(renewal, chargebackOpen) : null;
  // A held renewal charges nothing, so the stop date kept for later is not named.
  const heldKept =
    !!renewal?.renewal_held_at && renewal.cancel_at_period_end && scheduledEnd(renewal) !== null;
  const renewalPanel = renewal
    ? {
        hold,
        locked: chargebackOpen || cardBlock.blocked,
        blocked: cardBlock.blocked,
        held: !!renewal.renewal_held_at,
        off: renewal.cancel_at_period_end,
        stopping: scheduledEnd(renewal) !== null && !heldKept,
        declined: renewal.status === "past_due",
        summary: `${planLabel(renewal.plan)} renewal.${heldKept ? "" : ` ${renewalChargeWords(renewal)}`}`,
        smallerPlans: smallerRenewalPlans(renewal).map((value) => ({
          value,
          label: PLAN_LABELS[value],
        })),
      }
    : null;

  return (
    <div>
      <p className="ss-kicker">Member</p>
      <h1
        id={ORDER_HEADING_ID}
        tabIndex={-1}
        className="ss-display mt-1 break-all text-[clamp(32px,4vw,52px)]"
      >
        {email ?? "Email could not be read"}
      </h1>
      <p className="mt-4 text-sm text-ink-muted">
        {member.plan ? `${PLAN_LABELS[member.plan]}. ` : "No membership yet. "}
        {member.states.length > 0 &&
          `${member.states.map((s) => MEMBER_STATE_LABELS[s]).join(", ")}.`}
      </p>
      <p className="mt-1">
        <Link href={"/admin/membership" as Route} className={LINK}>
          Back to all members
        </Link>
      </p>

      <Section id="periods-heading" title="Access periods">
        {periods.length === 0 ? (
          <Empty>No access yet.</Empty>
        ) : (
          <ul role="list" className={RULED}>
            {periods.map((period) => (
              <li key={period.id} className="py-3 text-sm">
                <p className="font-semibold">{periodLabel(period)}</p>
                <p className="text-ink-muted">
                  {periodState(period, now)}.{" "}
                  {period.source === "admin" ? "Granted by hand." : "Bought with an order."}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="grant-heading" title="Grant free access">
        <MembershipGrantForm userId={userId} seasons={membershipSeasonOptions(now, settings)} />
      </Section>

      <Section id="extend-heading" title="Extend access">
        <MembershipExtendForm
          userId={userId}
          currentEnd={lastEnd ? formatEastern(lastEnd) : null}
          renewalOn={renewal !== null && !renewal.cancel_at_period_end}
        />
      </Section>

      {cardBlock.lost.length > 0 && (
        <Section id="card-block-heading" title="Card payments">
          <MembershipCardBlockPanel
            userId={userId}
            blocked={cardBlock.blocked}
            lost={cardBlock.lost}
            chargebackOpen={chargebackOpen}
          />
        </Section>
      )}

      <Section id="renewal-heading" title="Card renewal">
        {!renewal && chargebackOpen && !cardBlock.blocked && (
          <p className="py-3 text-sm">
            A chargeback is open on a membership payment. The member cannot start a new card
            renewal until it closes.
          </p>
        )}
        <MembershipRenewalPanel
          userId={userId}
          renewal={renewalPanel}
          seasonRenewal={seasonRenewal}
        />
        {subscriptions.length > 0 && (
          <ul role="list" className={RULED}>
            {subscriptions.map((s) => (
              <li key={s.id} className="py-2 text-sm text-ink-muted">
                {planLabel(s.plan)}, {s.status.replace("_", " ")}, started{" "}
                {formatEastern(s.created_at)}
                {s.canceled_at ? `, canceled ${formatEastern(s.canceled_at)}` : ""}
                {s.cancel_reason ? ` (${s.cancel_reason.replace("_", " ")})` : ""}
                {s.status === "canceled" && s.renewal_held_at
                  ? ". It ended while a chargeback was open"
                  : ""}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="remove-heading" title="Remove access">
        <MembershipRemovePanel
          userId={userId}
          periods={open.map((p) => ({ id: p.id, label: periodLabel(p) }))}
          renewing={renewal !== null}
        />
      </Section>

      <Section id="orders-heading" title="Membership orders">
        {orders.length === 0 ? (
          <Empty>No membership orders.</Empty>
        ) : (
          <ul role="list" className={RULED}>
            {orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center gap-x-4 py-1 text-sm">
                <Link href={`/admin/orders/${order.id}` as Route} className={LINK}>
                  Order {order.order_number}
                </Link>
                <span className="text-ink-muted">
                  {formatMoney(order.amount_cents)}, {order.payment_status.replace(/_/g, " ")},{" "}
                  {formatEastern(order.created_at)}
                  {order.dispute_status === "open" ? ", chargeback open" : ""}
                  {order.dispute_status === "lost" ? ", chargeback lost" : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="codes-heading" title="Included review codes">
        {codes.length === 0 ? (
          <Empty>No review codes.</Empty>
        ) : (
          <ul role="list" className={RULED}>
            {codes.map((code) => (
              <li key={code.couponId} className="py-3 text-sm">
                <p>
                  <span className="font-mono">{code.code}</span>, {code.productName}
                </p>
                <p className="text-ink-muted">
                  {code.state === "replaced" ? "Switched off" : code.state}
                  {code.usedOnOrderNumber ? ` on order ${code.usedOnOrderNumber}` : ""}
                  {code.expiresAt ? `. Expires ${formatEastern(code.expiresAt)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <section aria-labelledby="history-heading" id="history" className="ss-rule-section mt-10 pt-4">
        <h2 id="history-heading" className="ss-display text-[32px]">
          History
        </h2>
        {events.length === 0 ? (
          <Empty>Nothing recorded.</Empty>
        ) : (
          <ul role="list" className={RULED}>
            {events.map((event) => {
              const { title, note } = eventWords(event);
              return (
                <li key={event.id} className="py-3 text-sm">
                  <p className="font-semibold">{title}</p>
                  <p className="text-ink-muted">
                    {formatEastern(event.created_at)}, by {event.actor}
                  </p>
                  {note && <p className="whitespace-pre-wrap">Note: {note}</p>}
                </li>
              );
            })}
          </ul>
        )}
        <Pager
          basePath={`/admin/membership/${userId}`}
          paramName="events"
          currentPage={eventsPage}
          totalPages={eventPages}
          label="History pages"
          hash="history"
        />
      </section>
    </div>
  );
}
