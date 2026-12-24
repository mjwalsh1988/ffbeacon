/** The membership figures, and the paged reads under them. */

import { describe, expect, it, vi } from "vitest";
import {
  accessEndings,
  cancellations,
  cardChurn,
  liveData,
  moneyFigures,
  monthKey,
  movementFigures,
  nowFigures,
  oneTimeChurn,
  recentMonths,
  recurringFigures,
  reviewFigures,
  upcoming,
  type AnalyticsData,
  type AnalyticsEvent,
  type AnalyticsOrder,
  type AnalyticsSubscription,
} from "./analytics";
import { loadAnalyticsData } from "./analytics-load";
import type { MembershipPeriod } from "./types";

vi.mock("server-only", () => ({}));

const NOW = new Date("2027-05-15T16:00:00Z");

const order = (over: Partial<AnalyticsOrder> = {}): AnalyticsOrder => ({
  id: "o1",
  user_id: "u1",
  amount_cents: 1000,
  refunded_cents: 0,
  payment_method: "stripe",
  payment_status: "paid",
  paid_at: "2027-05-01T12:00:00Z",
  refunded_at: null,
  livemode: true,
  stripe_invoice_id: null,
  context: { kind: "membership", plan: "monthly", renewal: false, autoRenew: true },
  ...over,
});

const sub = (over: Partial<AnalyticsSubscription> = {}): AnalyticsSubscription => ({
  id: "s1",
  user_id: "u1",
  plan: "monthly",
  status: "active",
  cancel_at_period_end: false,
  current_period_end: "2027-06-01T12:00:00Z",
  renewal_amount_cents: 1000,
  livemode: true,
  origin_order_id: "o1",
  past_due_since: null,
  canceled_at: null,
  cancel_reason: null,
  ...over,
});

const period = (over: Partial<MembershipPeriod> = {}): MembershipPeriod => ({
  id: "p1",
  userId: "u1",
  plan: "monthly",
  startsAt: "2027-05-01T12:00:00Z",
  endsAt: "2027-06-01T12:00:00Z",
  seasonYear: null,
  source: "order",
  orderId: "o1",
  subscriptionId: null,
  revokedAt: null,
  revokedReason: null,
  ...over,
});

let eventId = 0;
const event = (kind: string, over: Partial<AnalyticsEvent> = {}): AnalyticsEvent => ({
  id: `e${(eventId += 1)}`,
  kind,
  actor: "system",
  user_id: "u1",
  subscription_id: "s1",
  order_id: null,
  data: null,
  created_at: "2027-05-02T12:00:00Z",
  ...over,
});

const data = (over: Partial<AnalyticsData> = {}): AnalyticsData => ({
  orders: [],
  subscriptions: [],
  periods: [],
  events: [],
  codes: [],
  ...over,
});

describe("months", () => {
  it("uses the Eastern month and walks back across a year", () => {
    expect(monthKey("2027-03-01T03:00:00Z")).toBe("2027-02");
    const months = recentMonths(NOW);
    expect(months).toHaveLength(12);
    expect(months[0]).toBe("2027-05");
    expect(months[11]).toBe("2026-06");
  });
});

describe("test mode", () => {
  it("drops test orders and renewals with what hangs off them", () => {
    const live = liveData(
      data({
        orders: [order({ livemode: false }), order({ id: "o2", livemode: null })],
        subscriptions: [sub({ id: "s9", livemode: false })],
        periods: [period(), period({ id: "p2", orderId: "o2" })],
        events: [event("payment_failed", { subscription_id: "s9" })],
        codes: [
          { id: "c", source_order_id: "o1", is_active: true, expires_at: null, used: false },
        ],
      }),
    );
    expect(live.orders.map((o) => o.id)).toEqual(["o2"]);
    expect(live.periods.map((p) => p.id)).toEqual(["p2"]);
    expect(live.subscriptions).toEqual([]);
    expect(live.events).toEqual([]);
    expect(live.codes).toEqual([]);
  });
});

describe("now", () => {
  it("splits members by plan and by how they pay", () => {
    const figures = nowFigures(
      data({
        periods: [
          period(),
          period({ id: "p2", userId: "u2", orderId: "o2", plan: "yearly" }),
          period({ id: "p3", userId: "u3", orderId: null, plan: "comp", source: "admin" }),
          period({ id: "p4", userId: "u4", orderId: "o4" }),
        ],
        subscriptions: [
          sub(),
          sub({ id: "s4", user_id: "u4", cancel_at_period_end: true }),
        ],
      }),
      NOW,
      7,
    );
    expect(figures).toMatchObject({
      members: 4,
      byPlan: { monthly: 2, yearly: 1, season: 0, comp: 1 },
      renewing: 1,
      setToCancel: 1,
      oneTime: 1,
      granted: 1,
      renewalsSetToCancel: 1,
      cardsDeclined: 0,
    });
  });

  it("keeps a declined card as a member only inside the grace days", () => {
    const rows = data({
      periods: [period({ endsAt: "2027-05-12T12:00:00Z" })],
      subscriptions: [sub({ status: "past_due", past_due_since: "2027-05-12T12:00:00Z" })],
    });
    expect(nowFigures(rows, NOW, 7)).toMatchObject({ members: 1, renewing: 1, cardsDeclined: 1 });
    expect(nowFigures(rows, NOW, 1)).toMatchObject({ members: 0, cardsDeclined: 1 });
  });
});

describe("recurring revenue", () => {
  it("divides yearly and season by 12 and leaves out cancels", () => {
    const figures = recurringFigures([
      sub(),
      sub({ id: "s2", plan: "yearly", renewal_amount_cents: 12000 }),
      sub({ id: "s3", plan: "season", renewal_amount_cents: 6000, status: "past_due" }),
      sub({ id: "s4", cancel_at_period_end: true }),
      sub({ id: "s5", status: "canceled" }),
      sub({ id: "s6", status: "pending" }),
    ]);
    expect(figures).toMatchObject({
      count: 3,
      monthlyCents: 2500,
      yearlyCents: 30000,
      declinedMonthlyCents: 500,
    });
  });

  it("leaves out monthly kept until a season, and shows it as set to cancel", () => {
    const ending = sub({ metadata: { cancel_at: Date.parse("2027-08-01T04:00:00Z") / 1000 } });
    expect(recurringFigures([ending])).toMatchObject({
      count: 0,
      monthlyCents: null,
      yearlyCents: null,
    });
    expect(recurringFigures([ending, sub({ id: "s2" })])).toMatchObject({
      count: 1,
      yearlyCents: 12000,
    });
    const now = nowFigures(data({ periods: [period()], subscriptions: [ending] }), NOW, 7);
    expect(now).toMatchObject({ renewing: 0, setToCancel: 1, renewalsSetToCancel: 1 });
  });

  it("is null, not zero, with no renewal", () => {
    expect(recurringFigures([])).toMatchObject({ monthlyCents: null, yearlyCents: null });
  });
});

describe("money in", () => {
  it("is net of refunds and split by kind, plan and method", () => {
    const { months, allTime } = moneyFigures(
      [
        order({ amount_cents: 1000, refunded_cents: 300 }),
        order({
          id: "o2",
          payment_method: "venmo",
          context: { plan: "yearly", upgradeFromPlan: "monthly", creditCents: 200 },
        }),
        order({
          id: "o3",
          paid_at: "2027-04-10T12:00:00Z",
          context: { plan: "monthly", renewal: true, couponDiscountCents: 100 },
        }),
        order({ id: "o4", paid_at: "2025-01-01T12:00:00Z" }),
        order({ id: "o5", paid_at: null, payment_status: "unpaid" }),
      ],
      NOW,
    );
    expect(months[0]).toMatchObject({
      payments: 2,
      netCents: 1700,
      refundedCents: 300,
      byKind: { purchase: 700, renewal: 0, upgrade: 1000 },
      byPlan: { monthly: 700, season: 0, yearly: 1000 },
      byMethod: { card: 700, paypal: 0, venmo: 1000, other: 0 },
      creditCents: 200,
    });
    expect(months[1]).toMatchObject({ netCents: 1000, couponCents: 100 });
    expect(allTime).toMatchObject({ payments: 4, netCents: 3700 });
  });
});

describe("a membership a code made free", () => {
  const free = order({
    id: "free",
    amount_cents: 0,
    payment_method: "none",
    paid_at: "2027-04-10T12:00:00Z",
    context: { plan: "monthly", autoRenew: false, freeByCoupon: true, couponDiscountCents: 900 },
  });

  it("is a member on its own line", () => {
    const figures = nowFigures(
      data({
        orders: [free, order({ id: "o2", user_id: "u2" })],
        periods: [
          period({ orderId: "free" }),
          period({ id: "p2", userId: "u2", orderId: "o2" }),
        ],
      }),
      NOW,
      7,
    );
    expect(figures).toMatchObject({ members: 2, freeByCode: 1, oneTime: 1 });
  });

  it("is no payment and no money, and its discount is still shown", () => {
    expect(moneyFigures([free], NOW).allTime).toMatchObject({
      payments: 0,
      netCents: 0,
      couponCents: 900,
    });
  });

  it("is a new member only in the month it first pays", () => {
    const orders = [order({ id: "o2" }), free, order({ id: "o3" })];
    const [may, april] = movementFigures(data({ orders }), NOW, 7);
    expect(april).toMatchObject({ joinedFree: 1, newMembers: 0 });
    expect(may).toMatchObject({ joinedFree: 0, newMembers: 1 });
  });

  it("is not a one-time purchase that could be bought again", () => {
    const month = period({ orderId: "free", endsAt: "2027-04-12T12:00:00Z" });
    const rows = oneTimeChurn(data({ orders: [free], periods: [month] }), NOW);
    expect(rows.every((r) => r.ended === 0 && r.waiting === 0)).toBe(true);
  });

  it("does not count a renewal of nothing as a renewal paid", () => {
    const renewal = order({ amount_cents: 0, context: { plan: "monthly", renewal: true } });
    expect(movementFigures(data({ orders: [renewal] }), NOW, 7)[0].renewalsPaid).toBe(0);
  });
});

describe("cancellations", () => {
  it("counts one cancellation once, and again after it is turned back on", () => {
    const at = (day: string) => ({ created_at: `2027-05-${day}T12:00:00Z` });
    expect(
      cancellations([
        event("renewal_turned_off", { actor: "customer", ...at("01") }),
        event("subscription_ended", { data: { reason: "customer" }, ...at("03") }),
        event("renewal_turned_on", at("04")),
        event("renewal_turned_off", { actor: "admin", ...at("05") }),
      ]).map((c) => c.by),
    ).toEqual(["customer", "admin"]);
  });

  it("leaves out upgrades and plan changes", () => {
    expect(
      cancellations([
        event("subscription_canceled", { data: { reason: "upgrade" } }),
        event("subscription_ended", { data: { reason: "plan_change" } }),
        event("subscription_ended", { subscription_id: "s2", data: { reason: "payment_failed" } }),
      ]).map((c) => c.by),
    ).toEqual(["payment_failed"]);
  });
});

describe("ended memberships", () => {
  it("joins a renewal that landed late and waits out the grace days", () => {
    const renewed = [
      period({ startsAt: "2027-03-01T12:00:00Z", endsAt: "2027-04-01T12:00:00Z" }),
      period({ id: "p2", startsAt: "2027-04-01T13:00:00Z", endsAt: "2027-05-01T12:00:00Z" }),
    ];
    expect(accessEndings(renewed, NOW, 7)).toEqual(["2027-05-01T12:00:00.000Z"]);
    expect(accessEndings(renewed, new Date("2027-05-03T12:00:00Z"), 7)).toEqual([]);
  });

  it("does not count a season member between seasons as leaving", () => {
    const pass = period({
      plan: "season",
      seasonYear: 2026,
      startsAt: "2026-08-01T04:00:00Z",
      endsAt: "2027-02-01T05:00:00Z",
    });
    const ended = ["2027-02-01T05:00:00.000Z"];
    expect(accessEndings([pass], NOW, 7)).toEqual(ended);
    const renews = sub({ plan: "season", current_period_end: "2027-08-01T04:00:00Z" });
    expect(accessEndings([pass], NOW, 7, [renews])).toEqual([]);
    expect(accessEndings([pass], NOW, 7, [{ ...renews, cancel_at_period_end: true }])).toEqual(ended);
    const next = { ...pass, id: "p2", seasonYear: 2027, startsAt: "2027-08-01T04:00:00Z", endsAt: "2028-02-01T05:00:00Z" };
    expect(accessEndings([pass, next], NOW, 7)).toEqual([]);
  });

  it("puts an end at midnight on February 1 in January", () => {
    const pass = period({ startsAt: "2026-12-01T05:00:00Z", endsAt: "2027-02-01T05:00:00Z" });
    const rows = movementFigures(data({ periods: [pass] }), NOW, 7);
    expect(rows.find((r) => r.month === "2027-01")).toMatchObject({ ended: 1 });
    expect(rows.find((r) => r.month === "2027-02")).toMatchObject({ ended: 0 });
  });

  it("does not count an admin grant", () => {
    const granted = [period({ plan: "comp", endsAt: "2027-05-02T12:00:00Z" })];
    expect(accessEndings(granted, NOW, 7)).toEqual([]);
  });
});

describe("movement", () => {
  it("counts new members, renewals, upgrades, downgrades and refunds", () => {
    const [may, april] = movementFigures(
      data({
        orders: [
          order({ paid_at: "2027-04-01T12:00:00Z" }),
          order({ id: "o2", context: { plan: "monthly", renewal: true } }),
          order({
            id: "o3",
            user_id: "u2",
            refunded_cents: 400,
            refunded_at: "2027-05-03T12:00:00Z",
          }),
          order({ id: "o4", context: { plan: "yearly", upgradeFromPlan: "monthly" } }),
        ],
        events: [
          event("payment_failed"),
          event("plan_changed", { data: { from: "yearly", to: "monthly" } }),
          event("plan_changed", { data: { from: "monthly", to: "yearly" } }),
        ],
      }),
      NOW,
      7,
    );
    expect(april.newMembers).toBe(1);
    expect(may).toMatchObject({
      newMembers: 1,
      renewalsPaid: 1,
      renewalsFailed: 1,
      upgrades: 1,
      downgrades: 1,
      refunds: 1,
      refundedCents: 400,
    });
  });
});

describe("a move down that was undone", () => {
  const moved = (data: Record<string, unknown>, day: string) =>
    event("plan_changed", { data, created_at: `2027-05-${day}T12:00:00Z` });
  it("is not a downgrade, and a later one still is", () => {
    const down = { from: "yearly", to: "monthly" };
    const undone = [moved(down, "01"), moved({ from: "monthly", to: "yearly", undo: true }, "02")];
    const count = (events: AnalyticsEvent[]) => movementFigures(data({ events }), NOW, 7)[0].downgrades;
    expect(count(undone)).toBe(0);
    expect(count([...undone, moved(down, "03")])).toBe(1);
  });
});

describe("monthly kept until a season", () => {
  const seconds = (iso: string) => Date.parse(iso) / 1000;
  it("expects only the part month before the season, and nothing after it", () => {
    const next = "2027-06-01T12:00:00Z";
    const due = (stops: string) =>
      upcoming(data({ subscriptions: [sub({ metadata: { cancel_at: seconds(stops) } })] }), NOW)
        .expectedCents;
    expect(due("2027-06-16T12:00:00Z")).toBe(500);
    expect(due("2027-09-01T12:00:00Z")).toBe(1000);
    expect(due(next)).toBeNull();
  });

  it("does not count its last month as a one-time purchase", () => {
    const paid = order({
      paid_at: "2027-02-01T12:00:00Z",
      context: { kind: "membership", plan: "monthly", renewal: true, autoRenew: false },
    });
    const month = period({ startsAt: "2027-02-01T12:00:00Z", endsAt: "2027-03-01T12:00:00Z" });
    const rows = oneTimeChurn(data({ orders: [paid], periods: [month] }), NOW);
    expect(rows.every((r) => r.ended === 0)).toBe(true);
  });
});

describe("card churn", () => {
  it("shares renewed over renewals that came due", () => {
    const [may, april] = cardChurn(
      data({
        orders: [
          order({
            stripe_invoice_id: "in_1",
            context: { plan: "monthly", renewal: true },
          }),
        ],
        events: [
          event("payment_failed", {
            data: { invoiceId: "in_1" },
            created_at: "2027-04-29T12:00:00Z",
          }),
        ],
        subscriptions: [
          sub({
            id: "a",
            status: "canceled",
            cancel_reason: "payment_failed",
            past_due_since: "2027-05-02T12:00:00Z",
          }),
          sub({
            id: "b",
            status: "canceled",
            cancel_reason: "customer",
            current_period_end: "2027-05-05T12:00:00Z",
            canceled_at: "2027-05-05T12:01:00Z",
          }),
          // Canceled at once, before the charge date: never came due.
          sub({
            id: "c",
            status: "canceled",
            cancel_reason: "admin",
            current_period_end: "2027-05-30T12:00:00Z",
            canceled_at: "2027-05-05T12:00:00Z",
          }),
          sub({ id: "d", status: "past_due", past_due_since: "2027-05-09T12:00:00Z" }),
        ],
      }),
      NOW,
    );
    expect(april).toMatchObject({ renewed: 1, share: 1 });
    expect(may).toMatchObject({ renewed: 0, declined: 1, turnedOff: 1, retrying: 1, share: 0 });
  });

  it("counts a declined renewal the member then canceled as lost to the card", () => {
    // Stripe moved the period on when it drafted the renewal that was declined.
    const declined = (cancel_reason: string) =>
      sub({
        status: "canceled",
        cancel_reason,
        past_due_since: "2027-03-01T12:00:00Z",
        canceled_at: "2027-03-03T12:00:00Z",
        current_period_end: "2027-04-01T12:00:00Z",
      });
    const paid = order({
      paid_at: "2027-03-05T12:00:00Z",
      context: { plan: "monthly", renewal: true },
    });
    for (const reason of ["customer", "admin", "payment_failed"]) {
      const rows = cardChurn(data({ orders: [paid], subscriptions: [declined(reason)] }), NOW);
      expect(rows[2]).toMatchObject({ month: "2027-03", declined: 1, turnedOff: 0, share: 0.5 });
    }
  });

  it("is null when nothing came due", () => {
    expect(cardChurn(data(), NOW)[0].share).toBeNull();
  });
});

describe("one-time churn", () => {
  const once = { kind: "membership" as const, plan: "monthly" as const, autoRenew: false };
  const ended = period({ startsAt: "2027-02-01T12:00:00Z", endsAt: "2027-03-01T12:00:00Z" });
  const bought = order({ paid_at: "2027-02-01T12:00:00Z", context: once });

  it("counts a return inside 30 days and not one after", () => {
    const again = order({ id: "o2", paid_at: "2027-03-20T12:00:00Z", context: once });
    const late = order({ id: "o2", paid_at: "2027-04-20T12:00:00Z", context: once });
    const march = (rows: AnalyticsOrder[]) =>
      oneTimeChurn(data({ orders: rows, periods: [ended] }), NOW)[2];
    expect(march([bought, again])).toMatchObject({ ended: 1, boughtAgain: 1, share: 1 });
    expect(march([bought, late])).toMatchObject({ ended: 1, boughtAgain: 0, share: 0 });
  });

  it("gives no share while a window is open, or with nobody", () => {
    const rows = oneTimeChurn(
      data({ orders: [bought], periods: [{ ...ended, endsAt: "2027-05-01T12:00:00Z" }] }),
      NOW,
    );
    expect(rows[0]).toMatchObject({ waiting: 1, ended: 0, share: null });
    expect(rows[1].share).toBeNull();
  });
});

describe("coming up", () => {
  it("lists renewals due and endings with no renewal", () => {
    const ahead = upcoming(
      data({
        subscriptions: [sub(), sub({ id: "s2", user_id: "u2", cancel_at_period_end: true })],
        periods: [
          period(),
          period({ id: "p2", userId: "u2", orderId: "o2" }),
          period({ id: "p3", userId: "u3", orderId: "o3", endsAt: "2027-09-01T12:00:00Z" }),
        ],
      }),
      NOW,
    );
    expect(ahead.expectedCents).toBe(1000);
    expect(ahead.renewals.map((r) => r.userId)).toEqual(["u1"]);
    expect(ahead.endings).toEqual([
      { userId: "u2", plan: "monthly", endsAt: "2027-06-01T12:00:00Z", why: "turned-off" },
    ]);
  });
});

describe("included reviews", () => {
  it("counts each state by tier", () => {
    const code = (id: string, over: object) => ({
      id,
      source_order_id: "o1",
      is_active: true,
      expires_at: null,
      used: false,
      ...over,
    });
    const rows = reviewFigures(
      data({
        orders: [order({ context: { includedReview: "basic" } })],
        codes: [
          code("a", { used: true, is_active: false }),
          code("b", { is_active: false }),
          code("c", {}),
          code("d", { expires_at: "2027-01-01T00:00:00Z" }),
        ],
      }),
      NOW,
    );
    expect(rows[0]).toEqual({
      tier: "basic",
      issued: 4,
      used: 1,
      unused: 1,
      expired: 1,
      switchedOff: 1,
    });
    expect(rows).toHaveLength(2);
  });
});

describe("loading", () => {
  it("pages past the 1,000 row cap", async () => {
    const tables: Record<string, unknown[]> = {
      membership_periods: Array.from({ length: 2300 }, (_, i) => ({
        id: `p${i}`,
        user_id: `u${i}`,
        plan: "monthly",
      })),
    };
    const client = {
      from: (table: string) => {
        const query = {
          select: () => query,
          eq: () => query,
          in: () => query,
          not: () => query,
          order: () => query,
          range: async (from: number, to: number) => ({
            data: (tables[table] ?? []).slice(from, Math.min(to + 1, from + 1000)),
            error: null,
          }),
        };
        return query;
      },
    };
    const loaded = await loadAnalyticsData(client as never);
    expect(loaded.periods).toHaveLength(2300);
  });
});

it("tells a renewal held for a chargeback apart from one turned off", () => {
  const rows = data({
    subscriptions: [
      sub({ cancel_at_period_end: true, renewal_held_at: "2027-05-10T12:00:00Z" }),
      sub({ id: "s2", user_id: "u2", cancel_at_period_end: true }),
    ],
    periods: [period(), period({ id: "p2", userId: "u2", orderId: "o2" })],
  });
  expect(nowFigures(rows, NOW, 7)).toMatchObject({
    members: 2,
    held: 1,
    setToCancel: 1,
    renewalsHeld: 1,
    renewalsSetToCancel: 1,
  });
  expect(upcoming(rows, NOW).endings.map((e) => [e.userId, e.why])).toEqual([
    ["u1", "held"],
    ["u2", "turned-off"],
  ]);
});
