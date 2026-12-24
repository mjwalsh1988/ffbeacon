import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { eventWords } from "@/app/admin/membership/event-words";
import { MembershipAnalyticsSection as Section } from "@/components/admin/membership-analytics-section";
import { MembershipAnalyticsTable as Table } from "@/components/admin/membership-analytics-table";
import { requireAdmin } from "@/lib/admin-auth";
import { formatMoney } from "@/lib/commerce/constants";
import { lookupCustomers } from "@/lib/commerce/customers";
import { formatEastern } from "@/lib/datetime";
import {
  PAID_PLANS,
  REBUY_DAYS,
  UPCOMING_DAYS,
  cardChurn,
  liveData,
  monthKey,
  monthLabel,
  moneyFigures,
  movementFigures,
  nowFigures,
  oneTimeChurn,
  recurringFigures,
  reviewFigures,
  testIds,
  upcoming,
  type MoneyRow,
  type ReviewTier,
  type UpcomingEnd,
} from "@/lib/membership/analytics";
import {
  RECENT_LIMIT,
  loadAnalyticsData,
  loadRecentEvents,
} from "@/lib/membership/analytics-load";
import { loadMembershipSettings } from "@/lib/membership/settings";
import type { PeriodPlan } from "@/lib/membership/types";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Membership analytics" };

/** The most rows a coming-up list draws. */
const LIST_LIMIT = 100;

const PLAN_LABELS: Record<PeriodPlan, string> = {
  monthly: "Monthly",
  season: "Season pass",
  yearly: "Yearly",
  comp: "Admin grant",
};

const TIER_LABELS: Record<ReviewTier, string> = {
  basic: "Basic Review",
  premium: "Premium Review",
  unknown: "Tier not recorded",
};

const END_REASONS: Record<UpcomingEnd["why"], string> = {
  "turned-off": "Renewal turned off",
  held: "Renewal stopped for an open chargeback",
  "one-time": "No card renewal",
  granted: "Admin grant",
};

const share = (value: number | null) =>
  value === null ? "Not enough data" : `${Math.round(value * 100)}%`;

export default async function MembershipAnalyticsPage() {
  await requireAdmin("/admin/membership/analytics");

  const admin = createAdminClient();
  const now = new Date();
  const [raw, recent, settings] = await Promise.all([
    loadAnalyticsData(admin),
    loadRecentEvents(admin),
    loadMembershipSettings(admin),
  ]);
  const data = liveData(raw);
  const test = testIds(raw);
  const { graceDays } = settings;

  const current = nowFigures(data, now, graceDays);
  const recurring = recurringFigures(data.subscriptions);
  const money = moneyFigures(data.orders, now);
  const movement = movementFigures(data, now, graceDays);
  const card = cardChurn(data, now);
  const oneTime = oneTimeChurn(data, now);
  const ahead = upcoming(data, now);
  const reviews = reviewFigures(data, now);

  const renewals = ahead.renewals.slice(0, LIST_LIMIT);
  const endings = ahead.endings.slice(0, LIST_LIMIT);
  const customers = await lookupCustomers(admin, [
    ...recent.map((e) => e.user_id),
    ...renewals.map((r) => r.userId),
    ...endings.map((e) => e.userId),
  ]);

  const account = (userId: string | null) =>
    userId ? (
      <Link href={`/admin/membership/${userId}`} className="ss-link inline-flex min-h-11 items-center">
        {customers.get(userId)?.email ?? "Email not available"}
      </Link>
    ) : (
      "No account recorded"
    );

  const empty =
    data.orders.length === 0 && data.periods.length === 0 && data.subscriptions.length === 0;
  const thisMonth = monthKey(now);
  const month = (key: string) => (key === thisMonth ? `${monthLabel(key)}, so far` : monthLabel(key));
  const moneyRows = (cells: (row: MoneyRow) => ReactNode[]) => [
    ...money.months.map((row) => ({ key: row.month, cells: [month(row.month), ...cells(row)] })),
    { key: "all", cells: ["All time", ...cells(money.allTime)] },
  ];

  return (
    <div>
      <p className="ss-kicker">Beacon Plus</p>
      <h1 className="ss-display mt-1 text-[clamp(40px,5vw,64px)]">Membership analytics</h1>
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-ink-muted">
        Members, recurring revenue, money received and cancellations. Months are calendar months in
        Eastern time. Test mode payments are left out of every figure. Counted{" "}
        {formatEastern(now.toISOString())}.
      </p>
      {empty && (
        <p className="mt-4 text-base font-semibold text-ink">
          No membership has been sold or granted yet, so there is nothing to measure.
        </p>
      )}

      <Section
        id="now"
        title="Now"
        definition={`A member is an account with access today: a paid or granted period that is running, or a declined card inside the ${graceDays} grace days. An account is counted once, under its biggest paid plan.`}
      >
        <Table
          caption="Members with access today, by plan"
          columns={["Plan", "Members"]}
          rows={[
            ...(["monthly", "season", "yearly", "comp"] as const).map((plan) => ({
              key: plan,
              cells: [PLAN_LABELS[plan], current.byPlan[plan]],
            })),
            { key: "all", cells: ["All members", current.members] },
          ]}
        />
        <Table
          caption="Members by how they pay"
          columns={["How they pay", "Members"]}
          rows={[
            { key: "renewing", cells: ["Renews by card", current.renewing] },
            { key: "off", cells: ["Card renewal set to cancel", current.setToCancel] },
            { key: "held", cells: ["Card renewal stopped for an open chargeback", current.held] },
            { key: "once", cells: ["One-time payment, no card renewal", current.oneTime] },
            { key: "free", cells: ["Free by code, no payment", current.freeByCode] },
            { key: "comp", cells: ["Admin grant only", current.granted] },
          ]}
        />
        <Table
          caption="Card renewals that need watching, with or without access today"
          columns={["State", "Renewals"]}
          rows={[
            { key: "off", cells: ["Set to cancel, now or on a later date", current.renewalsSetToCancel] },
            { key: "held", cells: ["Stopped for an open chargeback", current.renewalsHeld] },
            { key: "declined", cells: ["Card currently declined", current.cardsDeclined] },
          ]}
        />
      </Section>

      <Section
        id="recurring"
        title="Recurring revenue"
        definition="Card renewals that are running and not set to cancel, each at its own renewal amount. Monthly kept only until a season starts has a stop date, so it is left out. A season pass renewal that is not set up yet is counted once it is. Monthly recurring revenue counts a monthly renewal as is, and divides a yearly or a season pass renewal by 12, because each bills once a year. The yearly run rate is monthly renewals times 12 plus yearly and season renewals. One-time payments and admin grants are not recurring."
      >
        {recurring.monthlyCents === null || recurring.yearlyCents === null ? (
          <p className="mt-4 text-sm text-ink">
            No card renewal is running without a stop date.
          </p>
        ) : (
          <>
            <Table
              caption="Recurring revenue by plan"
              columns={["Plan", "Renewals", "Sum of renewal amounts", "Per month"]}
              rows={[
                ...PAID_PLANS.map((plan) => ({
                  key: plan,
                  cells: [
                    PLAN_LABELS[plan],
                    recurring.byPlan[plan].count,
                    formatMoney(recurring.byPlan[plan].renewalCents),
                    formatMoney(recurring.byPlan[plan].monthlyCents),
                  ],
                })),
              ]}
            />
            <p className="mt-4 text-base text-ink">
              Monthly recurring revenue is {formatMoney(recurring.monthlyCents)} from{" "}
              {recurring.count} card {recurring.count === 1 ? "renewal" : "renewals"}. The yearly run
              rate is {formatMoney(recurring.yearlyCents)}.
              {recurring.declinedMonthlyCents > 0 &&
                ` Of the monthly figure, ${formatMoney(recurring.declinedMonthlyCents)} is on a card that is currently declined.`}
            </p>
          </>
        )}
      </Section>

      <Section
        id="money"
        title="Money in"
        definition="Membership payments received, less refunds, in the month the payment landed. A refund comes off that month, whenever it was made. A first or repeat purchase is any checkout that is neither a card renewal nor an upgrade. Coupon discounts and upgrade credit are money not charged, so they are not part of the amounts received. A membership with nothing to pay is not counted as a payment, but its discount or credit is included."
      >
        {money.allTime.payments + money.allTime.couponCents + money.allTime.creditCents === 0 ? (
          <p className="mt-4 text-sm text-ink">No membership payment has been received yet.</p>
        ) : (
          <>
            <Table
              caption="Money received by kind of payment, with discounts and credit given"
              columns={[
                "Month",
                "Payments",
                "Received",
                "First and repeat purchases",
                "Renewals",
                "Upgrades",
                "Coupon discounts",
                "Upgrade credit",
              ]}
              rows={moneyRows((row) => [
                row.payments,
                formatMoney(row.netCents),
                formatMoney(row.byKind.purchase),
                formatMoney(row.byKind.renewal),
                formatMoney(row.byKind.upgrade),
                formatMoney(row.couponCents),
                formatMoney(row.creditCents),
              ])}
            />
            <Table
              caption="Money received by plan"
              columns={["Month", ...PAID_PLANS.map((plan) => PLAN_LABELS[plan])]}
              rows={moneyRows((row) => PAID_PLANS.map((plan) => formatMoney(row.byPlan[plan])))}
            />
            <Table
              caption="Money received by payment method"
              columns={["Month", "Card", "PayPal", "Venmo", "Other"]}
              rows={moneyRows((row) =>
                (["card", "paypal", "venmo", "other"] as const).map((key) =>
                  formatMoney(row.byMethod[key]),
                ),
              )}
            />
          </>
        )}
      </Section>

      <Section
        id="movement"
        title="Movement by month"
        definition={`A new member is an account making its first membership payment. An account that joined free by code is one whose first membership a code made free with nothing to pay; if it pays later, it is a new member in that month. A failed renewal is one declined renewal charge, counted once however often it is retried. A cancellation is a card renewal being called off, counted once and by whoever caused it; upgrades and plan changes are not cancellations. A membership ended when access that was bought or free by code stopped and did not start again within ${graceDays} days, so it shows ${graceDays} days late. A season pass counts as ended with its season only when no card renewal is on and the next season is not already held. A refund is counted in the month of the latest refund on an order.`}
      >
        <Table
          caption="Members joining, renewing and leaving"
          columns={[
            "Month",
            "New members",
            "Joined free by code",
            "Renewals paid",
            "Renewals that failed",
            "Memberships ended",
            "Upgrades",
            "Downgrades",
            "Refunds",
            "Amount refunded",
          ]}
          rows={movement.map((row) => ({
            key: row.month,
            cells: [
              month(row.month),
              row.newMembers,
              row.joinedFree,
              row.renewalsPaid,
              row.renewalsFailed,
              row.ended,
              row.upgrades,
              row.downgrades,
              row.refunds,
              formatMoney(row.refundedCents),
            ],
          }))}
        />
        <Table
          caption="Cancellations asked for, by who or what caused them"
          columns={[
            "Month",
            "Customer",
            "Admin",
            "Payment failed",
            "Refund",
            "Renewals turned back on",
          ]}
          rows={movement.map((row) => ({
            key: row.month,
            cells: [
              month(row.month),
              row.cancels.customer,
              row.cancels.admin,
              row.cancels.payment_failed,
              row.cancels.refund,
              row.turnedBackOn,
            ],
          }))}
        />
      </Section>

      <Section
        id="churn"
        title="Churn"
        definition={`For card renewals, the share renewed is the renewals paid out of those that came due: paid, lost to a declined card, or turned off before the charge date. A renewal called off while its card was declined counts as lost to the declined card. A card still being retried is listed but not counted in the share. For one-time payers, which leaves out memberships free by code, the share is those who bought again within ${REBUY_DAYS} days of their access ending, or before it ended. A month is measured once all of its ${REBUY_DAYS} day windows have closed.`}
      >
        <Table
          caption="Card renewals that came due"
          columns={[
            "Month due",
            "Renewed",
            "Lost to a declined card",
            "Turned off",
            "Still being retried",
            "Share renewed",
          ]}
          rows={card.map((row) => ({
            key: row.month,
            cells: [
              month(row.month),
              row.renewed,
              row.declined,
              row.turnedOff,
              row.retrying,
              share(row.share),
            ],
          }))}
        />
        <Table
          caption="One-time purchases whose access ended"
          columns={[
            "Month ended",
            "Measured",
            "Bought again",
            `Still inside ${REBUY_DAYS} days`,
            "Share who bought again",
          ]}
          rows={oneTime.map((row) => ({
            key: row.month,
            cells: [
              month(row.month),
              row.ended,
              row.boughtAgain,
              row.waiting,
              row.waiting ? `${REBUY_DAYS} days not up yet` : share(row.share),
            ],
          }))}
        />
      </Section>

      <Section
        id="coming-up"
        title="Coming up"
        definition={`The next ${UPCOMING_DAYS} days. A renewal due is a working card renewal whose charge date falls in them, at its own renewal amount. A membership ending is running access that stops in them with no card renewal to carry it on. Cards already declined are not counted as expected money.`}
      >
        {ahead.expectedCents === null ? (
          <p className="mt-4 text-sm text-ink">No card renewal is due in the next {UPCOMING_DAYS} days.</p>
        ) : (
          <>
            <p className="mt-4 text-base text-ink">
              {ahead.renewals.length} {ahead.renewals.length === 1 ? "renewal" : "renewals"} due,
              expected to bring in {formatMoney(ahead.expectedCents)}.
              {ahead.renewals.length > renewals.length &&
                ` The first ${renewals.length} are listed.`}
            </p>
            <Table
              caption={`Card renewals due in the next ${UPCOMING_DAYS} days`}
              columns={["Account", "Plan", "Due", "Amount"]}
              rows={renewals.map((r) => ({
                key: `${r.userId}-${r.dueAt}`,
                cells: [
                  account(r.userId),
                  PLAN_LABELS[r.plan],
                  formatEastern(r.dueAt),
                  formatMoney(r.amountCents),
                ],
              }))}
            />
          </>
        )}
        {ahead.endings.length === 0 ? (
          <p className="mt-4 text-sm text-ink">
            No membership without a card renewal ends in the next {UPCOMING_DAYS} days.
          </p>
        ) : (
          <>
            <p className="mt-6 text-base text-ink">
              {ahead.endings.length} {ahead.endings.length === 1 ? "membership" : "memberships"}{" "}
              ending with no renewal.
              {ahead.endings.length > endings.length && ` The first ${endings.length} are listed.`}
            </p>
            <Table
              caption={`Memberships ending in the next ${UPCOMING_DAYS} days`}
              columns={["Account", "Plan", "Ends", "Why it ends"]}
              rows={endings.map((e) => ({
                key: e.userId,
                cells: [
                  account(e.userId),
                  PLAN_LABELS[e.plan],
                  formatEastern(e.endsAt),
                  END_REASONS[e.why],
                ],
              }))}
            />
          </>
        )}
      </Section>

      <Section
        id="reviews"
        title="Included reviews"
        definition="The free review codes that memberships issued. Used means an order holds the code. Unused means it can still be redeemed. Expired means its date passed unused. Switched off means an upgrade or a refund turned it off before it was used."
      >
        {data.codes.length === 0 ? (
          <p className="mt-4 text-sm text-ink">No review code has been issued yet.</p>
        ) : (
          <Table
            caption="Included review codes by tier"
            columns={["Tier", "Issued", "Used", "Unused", "Expired", "Switched off"]}
            rows={reviews.map((row) => ({
              key: row.tier,
              cells: [
                TIER_LABELS[row.tier],
                row.issued,
                row.used,
                row.unused,
                row.expired,
                row.switchedOff,
              ],
            }))}
          />
        )}
      </Section>

      <Section
        id="activity"
        title="Recent activity"
        definition={`The latest ${RECENT_LIMIT} entries in the membership audit trail, newest first. Test mode entries are listed here and marked.`}
      >
        {recent.length === 0 ? (
          <p className="mt-4 text-sm text-ink">Nothing has happened yet.</p>
        ) : (
          <Table
            caption="Recent membership activity"
            columns={["When", "Account", "What happened", "By"]}
            rows={recent.map((event) => {
              const isTest =
                test.orders.has(event.order_id ?? "") ||
                test.subscriptions.has(event.subscription_id ?? "");
              const { title } = eventWords(event);
              return {
                key: event.id,
                cells: [
                  formatEastern(event.created_at),
                  account(event.user_id),
                  isTest ? `${title} (test mode)` : title,
                  event.actor === "admin"
                    ? "Admin"
                    : event.actor === "customer"
                      ? "Customer"
                      : "Automatic",
                ],
              };
            })}
          />
        )}
      </Section>
    </div>
  );
}
