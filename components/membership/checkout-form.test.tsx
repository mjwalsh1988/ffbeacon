import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { MembershipPreview } from "@/lib/membership/checkout";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/membership", () => ({
  createMembershipOrderAction: vi.fn(),
  previewMembershipQuoteAction: vi.fn(),
}));
vi.mock("@/app/actions/commerce", () => ({ createOrderAction: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));

const { CheckoutForm } = await import("./checkout-form");

const quote = {
  kind: "purchase",
  amountCents: 799,
  creditCents: 0,
  startsAt: "2027-03-10T17:00:00Z",
  endsAt: "2027-04-10T16:00:00Z",
  seasonReductionCents: 0,
  freeByCoupon: false,
  addOnOffers: [],
  listCents: 799,
  reviewAddOnCents: 0,
  reviewAddOnKind: null,
  couponDiscountCents: 0,
  waivedCents: 0,
  basicReviewCents: 1500,
  upgradeFromPlan: null,
  startsNow: true,
  renewsAt: "2027-04-10T16:00:00Z",
  renewalCents: 799,
} as unknown as MembershipPreview;

const render = (startManual: boolean) =>
  renderToStaticMarkup(
    <CheckoutForm
      quotes={{ monthly: quote }}
      initialPlan="monthly"
      reviewPrices={{ basic: 1500, premium: 3000 }}
      methods={["stripe", "paypal", "venmo"]}
      couponsEnabled
      startManual={startManual}
      seasonNote={null}
    />,
  );

describe("CheckoutForm", () => {
  it("leads with card, unticked consent and the manual choices closed", () => {
    const html = render(false);
    expect(html).toContain("Pay $7.99");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('value="paypal"');
    expect(html).toContain("I agree that $7.99");
    expect(html).not.toContain('checked="" required');
    expect(html).not.toContain("Team review");
  });

  it("opens on PayPal with no renewal box when the address asks for it", () => {
    const html = render(true);
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("Place order and pay with PayPal");
    expect(html).toContain("up to 24 hours");
    expect(html).not.toContain("I agree that");
  });
});
