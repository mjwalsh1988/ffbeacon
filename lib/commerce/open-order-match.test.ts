import { describe, expect, it } from "vitest";
import { openOrderDiffers } from "./open-order-match";

const order = {
  payment_method: "stripe" as const,
  coupon_code: null,
  amount_cents: 4500,
  intake: { kind: "trade-review", notes: "hi", contact: "email" },
};
const same = { method: "stripe", couponCode: null, amountCents: 4500, answers: { notes: "hi" } };

describe("openOrderDiffers", () => {
  it("is false for the same form sent again", () => {
    expect(openOrderDiffers(order, same)).toBe(false);
  });

  it.each([
    ["method", { method: "paypal" }],
    ["code", { couponCode: "HALF" }],
    ["total", { amountCents: 2000 }],
    ["answers", { answers: { notes: "new question" } }],
  ])("is true when the %s differs", (_name, over) => {
    expect(openOrderDiffers(order, { ...same, ...over })).toBe(true);
  });
});
