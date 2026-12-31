/** An action whose answer never arrives is said in place, and the form stays. */

import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, type FormEvent, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rethrow: vi.fn() }));
const lost = () => Promise.reject(new Error("Failed to fetch"));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  unstable_rethrow: h.rethrow,
}));
vi.mock("@/app/actions/commerce", () => ({
  createOrderAction: () => lost(),
  previewCouponAction: () => lost(),
  cancelOwnOrderAction: () => lost(),
  updateIntakeAction: () => lost(),
  reportManualPaymentAction: () => lost(),
  startStripeCheckoutAction: () => lost(),
  switchPaymentMethodAction: () => lost(),
}));
vi.mock("@/components/slide-up-dialog", () => ({
  SlideUpDialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const { useCheckoutSubmit } = await import("./checkout-parts");
const { CouponField } = await import("./coupon-field");
const { CancelOrderButton } = await import("./cancel-order-button");
const { IntakeUpdateForm } = await import("./intake-update-form");
const { PayPanel } = await import("./pay-panel");

// React reads the form into a FormData on submit, and the fake form is not one.
vi.stubGlobal("FormData", class {});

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
const button = (container: FakeElement, label: string) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent === label)!;

afterEach(async () => {
  await unmount?.();
  unmount = null;
  h.rethrow.mockClear();
});

function Checkout() {
  const { submit, error } = useCheckoutSubmit({
    free: true,
    paused: false,
    method: null,
    total: 0,
    productSlug: "review",
    onStale: vi.fn(),
    buildInput: () => ({}) as never,
  });
  return (
    <form onSubmit={(event: FormEvent) => submit(event)}>
      <p role="alert">{error}</p>
    </form>
  );
}

describe("a dropped connection", () => {
  it("is said on the checkout", async () => {
    const container = await mount(<Checkout />);
    await fire(container.querySelector("form")!, "submit");
    expect(container.textContent).toContain("the order may or may not have been placed");
    expect(h.rethrow).toHaveBeenCalled();
  });

  it("is said under the code", async () => {
    const container = await mount(<CouponField productSlug="review" applied={null} onApply={vi.fn()} />);
    const input = container.querySelector("input")! as unknown as Record<string, unknown>;
    const props = Object.keys(input).find((k) => k.startsWith("__reactProps"))!;
    await act(async () =>
      (input[props] as { onChange: (e: unknown) => void }).onChange({ target: { value: "SAVE" } }),
    );
    await fire(button(container, "Apply"), "click");
    expect(container.textContent).toContain("The code could not be checked.");
  });

  it("is said in the cancel dialog", async () => {
    const container = await mount(<CancelOrderButton orderId="o1" orderNumber="FFB-1" />);
    await fire(button(container, "Cancel the order"), "click");
    expect(container.textContent).toContain("the order may or may not be canceled");
  });

  it("is said on the questions form", async () => {
    const container = await mount(<IntakeUpdateForm orderId="o1" />);
    await fire(container.querySelector("form")!, "submit");
    expect(container.textContent).toContain("your answers may or may not be saved");
  });

  it("is said on the pay panel", async () => {
    const container = await mount(
      <PayPanel
        orderId="o1"
        orderNumber="FFB-1"
        amountCents={1000}
        paymentMethod="stripe"
        paymentStatus="unpaid"
        reportedAt={null}
        methods={["stripe", "paypal"]}
        notice={null}
        activationHours={24}
      />,
    );
    await fire(button(container, "Open the payment page"), "click");
    expect(container.textContent).toContain("this may or may not have gone through");
  });
});
