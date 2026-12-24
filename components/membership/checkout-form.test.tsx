import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { MembershipPreview } from "@/lib/membership/checkout";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
// The real link watches the viewport, which the fake DOM does not have.
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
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

const form = (
  startManual: boolean,
  over: Partial<MembershipPreview> = {},
  methods: ("stripe" | "paypal" | "venmo")[] = ["stripe", "paypal", "venmo"],
) => (
  <CheckoutForm
    quotes={{ monthly: { ...quote, ...over } }}
    initialPlan="monthly"
    reviewPrices={{ basic: 1500, premium: 3000 }}
    methods={methods}
    couponsEnabled
    startManual={startManual}
    manualActivationHours={24}
  />
);
const render = (...args: Parameters<typeof form>) => renderToStaticMarkup(form(...args));

/** Mount, send the form, and hand back what has focus. */
async function submitted(element: React.ReactElement, check: (focused: FakeElement) => void) {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(element));
  await act(async () => {
    container.querySelector("form")!.dispatchEvent(new FakeEvent("submit"));
    await new Promise((done) => setTimeout(done, 5));
  });
  check(fakeDocument.activeElement);
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
}

const monthlySwitch = {
  subscriptionId: "s",
  accessEndsAt: "2027-07-10T16:00:00Z",
  seasonStartsAt: "2027-08-01T04:00:00Z",
  charges: [{ at: "2027-07-10T16:00:00Z", amountCents: 555, partial: true }],
  stopsAt: "2027-08-01T04:00:00Z",
};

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

  it("asks what happens to monthly, with nothing picked and each choice described", () => {
    expect(render(false)).not.toContain('name="monthlyChoice"');
    const html = render(false, { monthlySwitch });
    const radios = html.match(/<input[^>]*name="monthlyChoice"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(2);
    for (const radio of radios) {
      expect(radio).not.toContain("checked");
      const described = /aria-describedby="([^"]+)"/.exec(radio)![1];
      expect(html).toContain(`id="${described}"`);
    }
    expect(html).toMatch(/<legend[^>]*>.*Your monthly plan/);
    expect(html).toContain("End monthly at the end of my current month");
    expect(html).toContain("Keep monthly until the season starts");
  });

  it("goes to the first monthly choice, described by the reason, when none is picked", async () => {
    await submitted(form(false, { monthlySwitch }), (focused) => {
      expect(focused.getAttribute("name")).toBe("monthlyChoice");
      const ids = focused.getAttribute("aria-describedby")!.split(" ");
      expect(fakeDocument.getElementById(ids[0]!)?.textContent).toBe(
        "Pick what happens to your monthly plan before you pay.",
      );
    });
  });

  it("goes to one plain message, naming only the methods that are on", async () => {
    await submitted(form(false, {}, ["stripe", "venmo"]), (focused) => {
      expect(focused.id).toBe("checkout-alert");
      expect(focused.getAttribute("role")).toBeNull();
      expect(focused.textContent).toBe(
        "Check the box to agree to the renewal, or choose Venmo to pay once.",
      );
    });
    expect(render(false, {}, ["stripe", "venmo"])).toContain("Pay with Venmo instead");
  });
});
