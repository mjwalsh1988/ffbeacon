import { fakeDocument, FakeEvent, FakeInput, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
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

// React reads the form it submits, which the fake DOM's form is not enough for.
vi.stubGlobal("FormData", class {});

const { CheckoutForm } = await import("./checkout-form");
const actions = await import("@/app/actions/membership");
const create = vi.mocked(actions.createMembershipOrderAction);
const preview = vi.mocked(actions.previewMembershipQuoteAction);

const quote = {
  kind: "purchase",
  amountCents: 799,
  creditCents: 0,
  startsAt: "2027-03-10T17:00:00Z",
  endsAt: "2027-04-10T16:00:00Z",
  seasonReductionCents: 0,
  freeByCoupon: false,
  addOnOffers: [],
  reviewCodeLife: "The review code expires 12 months after we issue it.",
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
  cardHeld: string | null = null,
) => (
  <CheckoutForm
    quotes={{ monthly: { ...quote, ...over } }}
    initialPlan="monthly"
    reviewPrices={{ basic: 1500, premium: 3000 }}
    methods={methods}
    cardHeld={cardHeld}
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

/** A mounted form with the few things a test does to it. */
async function mounted(element: React.ReactElement) {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(element));
  const settle = () => new Promise((done) => setTimeout(done, 5));
  const fire = (target: FakeElement, type: string) =>
    act(async () => {
      target.dispatchEvent(new FakeEvent(type));
      await settle();
    });
  /** Through the prototype's setter, past React's own tracker, as a person would. */
  const set = (input: FakeElement, property: "value" | "checked", value: unknown) =>
    Object.getOwnPropertyDescriptor(FakeInput.prototype, property)!.set!.call(input, value);
  return {
    container,
    submit: () => fire(container.querySelector("form")!, "submit"),
    tick: (selector: string) => {
      const box = container.querySelector(selector)!;
      set(box, "checked", true);
      return fire(box, "click");
    },
    applyCode: async (typed: string) => {
      const input = container.querySelector('input[type="text"]')!;
      set(input, "value", typed);
      await fire(input, "input");
      await fire(container.querySelector("details")!.querySelector("button")!, "click");
    },
    codeStatus: () => container.querySelector("details")!.querySelector('[role="status"]')!.textContent,
    done: async () => {
      await act(async () => root.unmount());
      fakeDocument.body.removeChild(container);
    },
  };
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

  it("titles an upgrade by hand without promising today or credit there is none of", () => {
    const html = render(true, { kind: "upgrade", upgradeFromPlan: "monthly", creditCents: 0 });
    expect(html).toContain("Your new plan starts when we confirm your payment.");
    expect(html).not.toContain("comes off the price");
  });

  it("takes one press while the browser moves to the next page", async () => {
    create.mockReset();
    create.mockResolvedValue({ ok: true, redirect: "/my-beacon/orders/o" });
    const page = await mounted(form(true));
    await page.submit();
    await page.submit();
    expect(create).toHaveBeenCalledTimes(1);
    expect(page.container.querySelector('button[type="submit"]')!.textContent).toBe(
      "Placing your order",
    );
    await page.done();
  });

  it("keeps the applied code and review when a second code is refused", async () => {
    const pass = { seasonReductionCents: 1500, listCents: 4499, amountCents: 2999 };
    const coded = {
      ...quote,
      ...pass,
      ok: true as const,
      couponDiscountCents: 600,
      amountCents: 2399,
    };
    const both = { ...coded, couponDiscountCents: 900, amountCents: 3599, reviewAddOnCents: 1500 };
    preview.mockReset();
    preview.mockImplementation(async (_plan, code, addOn) => {
      if (code !== "SAVE20") return { ok: false, message: "That code is not valid." };
      return addOn ? { ...both, reviewAddOnKind: "basic" } : coded;
    });
    create.mockReset();
    create.mockResolvedValue({ ok: false, code: "refused", message: "no" });
    const page = await mounted(
      <CheckoutForm
        quotes={{ season: { ...quote, ...pass } }}
        initialPlan="season"
        reviewPrices={{ basic: 1500, premium: 3000 }}
        methods={["stripe", "paypal"]}
        cardHeld={null}
        couponsEnabled
        startManual
        manualActivationHours={24}
      />,
    );
    await page.applyCode("save20");
    expect(page.codeStatus()).toBe("SAVE20 applied: $6.00 off this payment.");
    await page.tick('input[type="checkbox"]');
    expect(page.codeStatus()).toBe("SAVE20 applied: $9.00 off this payment.");

    await page.applyCode("wrong");
    expect(page.codeStatus()).toBe("That code is not valid. SAVE20 is still applied.");
    await page.submit();
    expect(create.mock.calls[0][0]).toMatchObject({
      couponCode: "SAVE20",
      reviewAddOn: "basic",
      expectedCents: 3599,
    });
    await page.done();
  });

  it("says why card is missing before the choices, with the first one checked", () => {
    const html = render(false, {}, ["paypal", "venmo"], "Card is held.");
    expect(html.match(/Card is held\./g)).toHaveLength(1);
    expect(html.indexOf("Card is held.")).toBeLessThan(html.indexOf('name="paymentMethod"'));
    const id = /<p id="([^"]+)"[^>]*>Card is held\./.exec(html)![1];
    expect(html).toContain(`<fieldset aria-describedby="${id}"`);
    const radios = html.match(/<input[^>]*name="paymentMethod"[^>]*>/g) ?? [];
    expect(radios.map((r) => [/value="(\w+)"/.exec(r)![1], r.includes("checked")])).toEqual([
      ["paypal", true],
      ["venmo", false],
    ]);
    expect(html).toContain("Place order and pay with PayPal");
    expect(html).not.toContain("I agree that");
  });

  it("has no pay button when nothing can be paid with, unless nothing is owed", () => {
    const html = render(false, {}, [], "Card is held.");
    expect(html).toContain("Card is held.");
    expect(html).not.toContain('type="submit"');
    expect(html).not.toContain("No payment method is switched on");
    const free = render(false, { amountCents: 0, creditCents: 799 }, [], "Card is held.");
    expect(free).toContain("Start Beacon Plus");
    expect(free).not.toContain("Card is held.");
  });

  it("checks another method when a refreshed page no longer has the picked one", async () => {
    const container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    const root = createRoot(container as unknown as Element);
    await act(async () => root.render(form(false)));
    await act(async () => root.render(form(false, {}, ["paypal", "venmo"], "Card is held.")));
    expect(container.querySelector('button[type="submit"]')!.textContent).toBe(
      "Place order and pay with PayPal",
    );
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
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

describe("when a review code expires, at checkout", () => {
  const life = "The review code expires 12 months after we issue it.";
  const count = (html: string) => html.split(life).length - 1;
  const labels = (html: string) => (html.match(/<label[\s\S]*?<\/label>/g) ?? []).join(" ");
  const two = (over: Partial<MembershipPreview> = {}) =>
    renderToStaticMarkup(
      <CheckoutForm
        quotes={{ season: { ...quote, ...over }, yearly: { ...quote, ...over } }}
        initialPlan="season"
        reviewPrices={{ basic: 1500, premium: 3000 }}
        methods={["stripe"]}
        cardHeld={null}
        couponsEnabled
        startManual={false}
        manualActivationHours={24}
      />,
    );

  it("says it once under the plans, outside every label, and describes the group", () => {
    const html = two();
    expect(count(html)).toBe(1);
    expect(count(labels(html))).toBe(0);
    const id = html.match(/<p id="([^"]+)"[^>]*>The review code expires/)![1];
    expect(html).toContain(`<fieldset aria-describedby="${id}"`);
  });

  it("says nothing when no plan gives a code", () => {
    expect(count(render(false))).toBe(0);
  });

  it("says it once under the add-on of a reduced pass and of a free membership", () => {
    const reduced = two({ seasonReductionCents: 750 });
    // Yearly still promises a code under the plans, and the pass add-on has its own.
    expect(count(reduced)).toBe(2);
    expect(count(labels(reduced))).toBe(0);
    const offer = { kind: "basic" as const, priceCents: 500, listCents: 1500 };
    const free = two({ freeByCoupon: true, addOnOffers: [offer] });
    // The picked plan now includes none; the other plan and the add-on each say it.
    expect(count(labels(free))).toBe(0);
    expect(count(free)).toBe(2);
  });
});
