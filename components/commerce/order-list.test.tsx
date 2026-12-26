import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { OrderListRow } from "@/lib/commerce/orders";

vi.mock("server-only", () => ({}));

const { OrderList } = await import("./order-list");

const row = (over: Partial<OrderListRow> = {}) =>
  ({
    id: "o1",
    order_number: "FFB-100001",
    user_id: null,
    amount_cents: 1500,
    refunded_cents: 0,
    payment_method: "stripe",
    payment_status: "cancelled",
    fulfillment_status: "cancelled",
    dispute_status: null,
    livemode: true,
    due_at: null,
    delivered_at: null,
    created_at: "2026-12-01T12:00:00Z",
    product_name: "Team Review",
    team_name: "Team",
    league_name: "League",
    summary: null,
    ...over,
  }) as OrderListRow;

const lists = (over: Partial<OrderListRow> = {}) => [
  renderToStaticMarkup(<OrderList variant="customer" rows={[row(over)]} />),
  renderToStaticMarkup(
    <OrderList variant="admin" rows={[row(over)]} customers={new Map()} now={new Date("2026-12-02T12:00:00Z")} />,
  ),
];

describe("order list chips", () => {
  it("says Canceled once on a canceled order, for the customer and the admin", () => {
    for (const html of lists()) expect(html.match(/>Canceled</g)).toHaveLength(1);
  });

  it("keeps both chips when they read differently", () => {
    for (const html of lists({ payment_status: "refunded" })) {
      expect(html).toContain(">Refunded<");
      expect(html).toContain(">Canceled<");
    }
  });
});

describe("the admin due line", () => {
  // NOW is 8:00 AM Eastern on December 2.
  const line = (due_at: string) =>
    lists({ payment_status: "paid", fulfillment_status: "queued", due_at })[1];

  it.each([
    ["half an hour late", "2026-12-02T11:30:00Z", ">Overdue<"],
    ["late since yesterday evening", "2026-12-02T01:00:00Z", ">Overdue by 1 day<"],
    ["a day and a half late", "2026-11-30T23:00:00Z", ">Overdue by 2 days<"],
    ["due in two hours", "2026-12-02T14:00:00Z", ">Due today<"],
    ["due tomorrow", "2026-12-03T14:00:00Z", ">Due in 1 day<"],
    ["due in three days", "2026-12-05T14:00:00Z", ">Due in 3 days<"],
  ])("reads right when %s", (_name, due, text) => {
    expect(line(due)).toContain(text);
  });
});
