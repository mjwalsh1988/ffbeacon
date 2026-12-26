/**
 * A card review order past its 24 hours cannot be paid, so the order page says
 * so and links to a new order in place of the buttons that would only refuse.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  unstable_rethrow: vi.fn(),
}));
vi.mock("@/app/actions/commerce", () => ({
  reportManualPaymentAction: vi.fn(),
  startStripeCheckoutAction: vi.fn(),
  switchPaymentMethodAction: vi.fn(),
  cancelOwnOrderAction: vi.fn(),
}));
vi.mock("./intake-update-form", () => ({ IntakeUpdateForm: () => null }));
vi.mock("./order-progress", () => ({ OrderProgress: () => null, CompactProgress: () => null }));
vi.mock("./order-timeline", () => ({ OrderTimeline: () => null }));

const { OrderSheet } = await import("./order-sheet");

const CLOSED = "This order is more than 24 hours old, so it can no longer be paid. Start a new order from";
const HOUR = 60 * 60 * 1000;

type Detail = Parameters<typeof OrderSheet>[0]["detail"];

function page(hoursOld: number, context: Record<string, unknown>, notice: string | null = null) {
  const detail = {
    order: {
      id: "o1",
      order_number: "FFB-100001",
      payment_status: "expired",
      fulfillment_status: "queued",
      payment_method: "stripe",
      amount_cents: 1500,
      discount_cents: 0,
      refunded_cents: 0,
      coupon_code: null,
      external_payment_reference: null,
      created_at: new Date(Date.now() - hoursOld * HOUR).toISOString(),
      paid_at: null,
      delivered_at: null,
      due_at: null,
      customer_reported_paid_at: null,
      context,
      product_snapshot: { name: "Team Review", family: "team-review", tier_rank: 1, slug: "team-review" },
      intake: { providedBy: "admin" },
    },
    events: [],
    messages: [],
    deliverables: [],
  } as unknown as Detail;
  return renderToStaticMarkup(
    <OrderSheet detail={detail} methods={["stripe", "paypal", "venmo"]} payNotice={notice} />,
  ).replaceAll("<!-- -->", "");
}

const TEAM = {
  sleeperLeagueId: "123",
  rosterId: 4,
  teamName: "Team",
  leagueName: "League",
  season: "2026",
  formatDisplay: "PPR",
  sourceDisplay: "FF Beacon",
};

describe("the order page of a card review order", () => {
  it("offers the payment buttons inside 24 hours", () => {
    const html = page(23.9, TEAM);
    expect(html).toContain("The last payment page expired. Nothing was charged. You can open a new one.");
    expect(html).toContain("Open the payment page");
    expect(html).toContain("Pay with PayPal");
    expect(html).not.toContain(CLOSED);
  });

  it("past it, says so once, links to a new order and keeps cancel", () => {
    const html = page(24.1, TEAM, "We could not open the payment page. Try again, or pay with PayPal or Venmo.");
    expect(html.split(CLOSED)).toHaveLength(2);
    expect(html).toContain(`${CLOSED} your Game Plan.`);
    expect(html).toMatch(/<a [^>]*href="\/leagues\/123\/review\?roster=4"[^>]*>Start a new order<\/a>/);
    expect(html).toContain("Cancel this order");
    expect(html).not.toMatch(/Open the payment page|Pay with|You can open a new one|Try again/);
  });

  it("sends a trade review back to its own trade", () => {
    const html = page(30, {
      kind: "trade-review",
      shareId: "abc",
      summary: "A for B",
      formatSlug: "f",
      trade: { verdictLabel: "Even", formatDisplay: "PPR", sides: [] },
      links: { share: null, calculator: "/tools/trade-calculator" },
    });
    expect(html).toContain(`${CLOSED} the trade calculator.`);
    expect(html).toContain('href="/tools/trade-calculator/review?trade=abc"');
  });
});
