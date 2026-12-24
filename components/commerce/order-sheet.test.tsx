import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("server-only", () => ({}));
vi.mock("./pay-panel", () => ({ PayPanel: () => <button type="button">Pay now</button> }));
vi.mock("./intake-update-form", () => ({ IntakeUpdateForm: () => <form>Send your answers</form> }));
vi.mock("./order-progress", () => ({ OrderProgress: () => <p>Four step tracker</p>, CompactProgress: () => null }));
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

type Perk = Parameters<typeof OrderSheet>[0]["perk"];

function renderMembership(order: Record<string, unknown> = {}, context: Record<string, unknown> = {}, perk: Perk = null) {
  const membership = {
    ...detail,
    order: {
      ...detail.order,
      payment_status: "paid",
      fulfillment_status: "delivered",
      paid_at: "2027-08-02T12:00:00Z",
      delivered_at: "2027-08-02T12:00:00Z",
      amount_cents: 4499,
      product_snapshot: { name: "Beacon Plus Season Pass", family: "beacon-plus", tier_rank: 2, slug: "beacon-plus-season" },
      intake: { kind: "membership", contact: "email" },
      ...order,
      context: {
        kind: "membership",
        plan: "season",
        renewal: false,
        autoRenew: true,
        seasonYear: 2027,
        windowStartsAt: "2027-08-02T12:00:00Z",
        windowEndsAt: "2028-02-01T05:00:00Z",
        listCents: 4499,
        seasonReductionCents: 0,
        reviewAddOnCents: 0,
        couponDiscountCents: 0,
        creditCents: 0,
        includedReview: null,
        upgradeFromPlan: null,
        replacesPeriodIds: [],
        renewsAt: "2028-08-01T04:00:00Z",
        renewalCents: 4499,
        summary: "Beacon Plus Season Pass",
        ...context,
      },
    },
  } as unknown as Parameters<typeof OrderSheet>[0]["detail"];
  return renderToStaticMarkup(<OrderSheet detail={membership} methods={["stripe"]} payNotice={null} perk={perk} />);
}

describe("membership order sheet", () => {
  it("shows the plan, access, price and renewal with no review part", () => {
    const html = renderMembership();
    expect(html).toContain("Beacon Plus Season Pass");
    expect(html).toContain("through");
    expect(html).toContain("It renews automatically on");
    expect(html).toContain("$44.99");
    for (const gone of ["Four step tracker", "Delivered", "Due by", "What you told us", "Send your answers"]) {
      expect(html).not.toContain(gone);
    }
    expect(html).not.toMatch(/review/i);
  });

  it("shows the included code and where it was used", () => {
    const code = {
      code: "PLUS-ABCDE-FGHJK",
      productName: "Basic Review",
      expiresAt: "2028-08-02T12:00:00Z",
      state: "available" as const,
      usedOnOrderNumber: null,
    };
    const open = renderMembership({}, { includedReview: "basic" }, code);
    expect(open).toContain("PLUS-ABCDE-FGHJK");
    expect(open).toContain("Good for one Basic Review");
    const used = renderMembership({}, { includedReview: "basic" }, { ...code, state: "used", usedOnOrderNumber: "FFB-100009" });
    expect(used).toContain("Used on order FFB-100009.");
  });

  it("says a missing code is on its way and a failed read is a failed read", () => {
    expect(renderMembership({}, { includedReview: "basic" })).toContain("arrives by email");
    expect(renderMembership({}, { includedReview: "basic" }, "unavailable")).toContain("could not be loaded");
  });

  it("says what happens to the monthly plan it replaces", () => {
    const text = "Monthly stops June 14, 2027 and is not charged again.";
    expect(renderMembership()).not.toContain("Your monthly plan");
    const html = renderMembership({}, { monthlyEnding: { choice: "month-end", text } });
    expect(html).toContain("Your monthly plan: ");
    expect(html).toContain(text);
  });

  it("asks for no payment on a renewal that is still being recorded", () => {
    const unpaid = { payment_status: "unpaid", paid_at: null };
    const html = renderMembership(unpaid, { renewal: true, windowStartsAt: null, windowEndsAt: null });
    expect(html).toContain("we are recording its payment. There is nothing to pay or cancel here.");
    expect(html).toContain("Recording payment");
    for (const gone of ["Pay now", "Awaiting card payment", "Waiting for your card payment"]) {
      expect(html).not.toContain(gone);
    }
    // The sections still count up with no Pay section between them.
    expect(html.match(/>0[1-9]</g)).toEqual([">01<", ">02<", ">03<", ">04<"]);
    expect(renderMembership(unpaid)).toContain("Pay now");
    expect(renderMembership({}, { renewal: true })).not.toContain("Recording payment");
  });

  it("never says a PayPal or Venmo order renews", () => {
    const html = renderMembership({ payment_method: "venmo", payment_status: "awaiting_confirmation", paid_at: null });
    expect(html).toContain("It does not renew");
    expect(html).not.toContain("renews automatically");
    expect(html).toContain("Pay now");
  });
});

describe("order sheet", () => {
  it("has the pay and intake controls", () => {
    expect(render(false)).toContain("Pay now");
    expect(render(false)).toContain("Send your answers");
  });

  it("says Canceled in one chip on a canceled order", () => {
    const cancelled = {
      ...detail,
      order: { ...detail.order, payment_status: "cancelled", fulfillment_status: "cancelled" },
    } as Parameters<typeof OrderSheet>[0]["detail"];
    const html = renderToStaticMarkup(<OrderSheet detail={cancelled} methods={["stripe"]} payNotice={null} />);
    expect(html.match(/>Canceled</g)).toHaveLength(1);
    expect(html).toContain("This order was canceled.");
    // The two states read differently on a live order, so both chips stay.
    expect(render(false)).toContain(">Awaiting payment<");
    expect(render(false)).toContain(">In the queue<");
  });

  it("shows the order with neither control when read only", () => {
    const html = render(true);
    expect(html).toContain("FFB-100001");
    expect(html).not.toContain("Pay now");
    expect(html).not.toContain("Send your answers");
  });
});
