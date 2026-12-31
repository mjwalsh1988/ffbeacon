/** A price that moved under an applied code drops the code, so the next try can go through. */

import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ create: vi.fn(), refresh: vi.fn() }));
const STALE = "The price changed while this page was open. Review it and order again.";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: h.refresh, push: vi.fn() }),
  unstable_rethrow: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock("@/app/actions/commerce",() => ({
  createOrderAction: h.create,
  previewCouponAction: async () => ({ ok: true, code: "SAVE", discountCents: 200, amountCents: 800 }),
}));
vi.mock("./tier-card", () => ({ TierChoiceCard: () => null, TierCardStatic: () => null }));
vi.mock("./trade-summary", () => ({ TradeSummary: () => null }));
vi.mock("@/lib/commerce/describe", () => ({ tradeLine: () => "A for B" }));
vi.mock("@/components/league-lineups/roster-select", () => ({ RosterSelect: () => null }));

const { CheckoutForm } = await import("./checkout-form");
const { TradeReviewCheckoutForm } = await import("./trade-review-checkout-form");

// React reads the form into a FormData on submit, and the fake form is not one.
vi.stubGlobal("FormData", class {});

const product = { slug: "p", name: "Review", price_cents: 1000 } as never;
const FORMS: Array<[string, ReactElement]> = [
  [
    "team",
    <CheckoutForm
      key="team"
      openGamePlans={[]}
      sleeperLeagueId="1"
      leagueName="L"
      linkUsername={null}
      products={[product]}
      initialSlug="p"
      teams={[{ sleeperRosterId: 1, teamName: "T" } as never]}
      initialRosterId={1}
      methods={["stripe"]}
      couponsEnabled
      inProgress={{}}
      sourceSlug={null}
    />,
  ],
  [
    "trade",
    <TradeReviewCheckoutForm
      key="trade"
      shareId="s"
      product={product}
      trade={{} as never}
      shareHref={null}
      methods={["stripe"]}
      couponsEnabled
    />,
  ],
];

let unmount: (() => Promise<void>) | null = null;
async function mount(element: ReactElement): Promise<FakeElement> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(element));
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
  return container;
}
const fire = (el: FakeElement, type: string) =>
  act(async () => {
    el.dispatchEvent(new FakeEvent(type, { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });

beforeEach(() => {
  h.refresh.mockClear();
  h.create.mockReset().mockResolvedValue({ ok: false, code: "stale", message: STALE });
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

it.each(FORMS)("the %s form drops the code, says so and posts the full price next", async (_name, form) => {
  const container = await mount(form);
  const input = [...container.querySelectorAll("input")].find(
    (el) => el.getAttribute("type") === "text",
  )! as unknown as Record<string, unknown>;
  const props = Object.keys(input).find((k) => k.startsWith("__reactProps"))!;
  await act(async () =>
    (input[props] as { onChange: (e: unknown) => void }).onChange({ target: { value: "SAVE" } }),
  );
  await fire([...container.querySelectorAll("button")].find((b) => b.textContent === "Apply")!, "click");
  expect(container.textContent).toContain("SAVE applied: $2.00 off. New total $8.00.");

  await fire(container.querySelector("form")!, "submit");
  expect(h.create.mock.calls[0][0]).toMatchObject({ expectedCents: 800, couponCode: "SAVE" });
  expect(container.textContent).toContain(STALE);
  expect(container.textContent).toContain("SAVE was removed. Apply it again for this review.");
  expect(container.textContent).not.toContain("SAVE applied");
  expect(h.refresh).toHaveBeenCalledTimes(1);

  await fire(container.querySelector("form")!, "submit");
  expect(h.create.mock.calls[1][0]).toMatchObject({ expectedCents: 1000, couponCode: "" });
});
