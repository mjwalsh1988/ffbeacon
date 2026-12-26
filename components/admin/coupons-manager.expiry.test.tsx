/** The admin picks the last day a coupon works, not a time of day. */
import { fakeDocument, FakeEvent, FakeInput, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { couponInputSchema } from "@/lib/commerce/coupons";

const save = vi.fn(async (payload: unknown) => ({ ok: true as const, payload }));
vi.mock("@/app/admin/orders/actions", () => ({ createCouponAction: vi.fn(), saveCouponAction: save }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), unstable_rethrow: () => {} }));
vi.stubGlobal("requestAnimationFrame", () => 0);
// React reads the form it submits, which the fake DOM's form is not enough for.
vi.stubGlobal("FormData", class {});
// React lists a select's options when it mounts one, which the fake DOM does not keep.
const create = fakeDocument.createElement.bind(fakeDocument);
fakeDocument.createElement = (tag: string) => {
  const element = create(tag);
  return tag === "select" ? Object.assign(element, { options: [] }) : element;
};

const { CouponsManager } = await import("./coupons-manager");

const STORED = "2028-02-02T04:59:59.999Z";
const coupon = {
  id: "7d3f1c1e-6a0e-4a52-9a53-0d1f2b3c4d5e",
  code: "SAVE20",
  kind: "percent",
  percent_off: 20,
  product_id: null,
  max_redemptions_per_user: 1,
  starts_at: null,
  expires_at: STORED,
  is_active: true,
  redemptions: 0,
  lockedEmail: null,
} as unknown as Parameters<typeof CouponsManager>[0]["coupons"][number];

/** Mount the list, optionally type an end date, and send the edit form. */
async function send(typed: string | null, times = 1, start?: string) {
  save.mockClear();
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(<CouponsManager coupons={[coupon]} products={[]} />));
  const fire = (target: FakeElement, type: string) =>
    act(async () => {
      target.dispatchEvent(new FakeEvent(type));
      await new Promise((done) => setTimeout(done, 5));
    });
  const date = container.querySelector('input[type="date"]')!;
  if (typed !== null) {
    Object.getOwnPropertyDescriptor(FakeInput.prototype, "value")!.set!.call(date, typed);
    await fire(date, "input");
  }
  const starts = container.querySelector('input[type="datetime-local"]')!;
  if (start !== undefined) {
    Object.getOwnPropertyDescriptor(FakeInput.prototype, "value")!.set!.call(starts, start);
    await fire(starts, "input");
  }
  for (let n = 0; n < times; n += 1) await fire(container.querySelector("form")!, "submit");
  const result = {
    shown: container.textContent ?? "",
    invalid: date.getAttribute("aria-invalid"),
    startInvalid: starts.getAttribute("aria-invalid"),
  };
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  return result;
}

const posted = () => save.mock.calls.map(([payload]) => couponInputSchema.parse(payload).expiresAt);

describe("the coupon form's end date", () => {
  it("is a date that shows the stored Eastern day and says how long it works", () => {
    const html = renderToStaticMarkup(<CouponsManager coupons={[coupon]} products={[]} />);
    expect(html).toMatch(/type="date"[^>]*value="2028-02-01"/);
    expect(html).toContain('max="9999-12-30"');
    expect(html).toContain("Last day, Eastern, optional");
    expect(html).toContain("The code works until 11:59 PM Eastern on this day.");
    expect(html).toContain("Now to Feb 1, 2028");
  });

  it("leaves the stored moment unchanged when the date is not touched, saved twice", async () => {
    await send(null, 2);
    expect(posted()).toEqual([STORED, STORED]);
  });

  it("refuses an end it cannot read instead of saving no end", async () => {
    const { shown, invalid } = await send("20270-02-01");
    expect(save).not.toHaveBeenCalled();
    expect(shown).toContain("Enter the last day as a real date, or leave it empty for no end.");
    expect(invalid).toBe("true");
  });

  it("refuses a start it cannot read instead of starting now", async () => {
    const { shown, startInvalid } = await send(null, 1, "20270-02-01T09:00");
    expect(save).not.toHaveBeenCalled();
    expect(shown).toContain("Enter the start as a real date and time, or leave it empty to start now.");
    expect(startInvalid).toBe("true");
  });

  it("refuses an end before the start, and takes a start on the last day", async () => {
    const { shown, invalid } = await send(null, 1, "2028-02-02T00:00");
    expect(save).not.toHaveBeenCalled();
    expect(shown).toContain("The end must come after the start.");
    expect(invalid).toBe("true");
    await send(null, 1, "2028-02-01T23:00");
    expect(posted()).toEqual([STORED]);
  });

  it("still takes an empty field as no end", async () => {
    await send("");
    expect(posted()).toEqual([null]);
  });
});
