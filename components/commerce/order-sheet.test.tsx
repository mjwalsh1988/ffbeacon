import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("server-only", () => ({}));
vi.mock("./pay-panel", () => ({ PayPanel: () => <button type="button">Pay now</button> }));
vi.mock("./intake-update-form", () => ({ IntakeUpdateForm: () => <form>Send your answers</form> }));
vi.mock("./order-progress", () => ({ OrderProgress: () => null, CompactProgress: () => null }));
vi.mock("./order-timeline", () => ({ OrderTimeline: () => null }));

const { OrderSheet } = await import("./order-sheet");

const detail = {
  order: {
    id: "o1",
    order_number: "FFB-100001",
    payment_status: "unpaid",
    fulfillment_status: "queued",
    payment_method: "stripe",
    amount_cents: 1500,
    discount_cents: 0,
    refunded_cents: 0,
    coupon_code: null,
    external_payment_reference: null,
    created_at: "2026-12-01T12:00:00Z",
    paid_at: null,
    delivered_at: null,
    due_at: null,
    customer_reported_paid_at: null,
    context: { teamName: "Team", leagueName: "League", season: "2026", formatDisplay: "PPR", sourceDisplay: "FF Beacon" },
    product_snapshot: { name: "Team Review", family: "team-review", tier_rank: 1, slug: "team-review" },
    intake: { providedBy: "admin" },
  },
  events: [],
  messages: [],
  deliverables: [],
} as unknown as Parameters<typeof OrderSheet>[0]["detail"];

const render = (readOnly: boolean) =>
  renderToStaticMarkup(<OrderSheet detail={detail} methods={["stripe"]} payNotice={null} readOnly={readOnly} />);

describe("order sheet", () => {
  it("has the pay and intake controls", () => {
    expect(render(false)).toContain("Pay now");
    expect(render(false)).toContain("Send your answers");
  });

  it("shows the order with neither control when read only", () => {
    const html = render(true);
    expect(html).toContain("FFB-100001");
    expect(html).not.toContain("Pay now");
    expect(html).not.toContain("Send your answers");
  });
});
