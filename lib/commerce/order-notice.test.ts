import { describe, expect, it } from "vitest";
import { orderPayNotice } from "./order-notice";

const base = { confirming: false, pay: undefined, existing: "1", reported: false };
const OPENED = "You already had this order open, so what you just sent was not added to it.";

describe("orderPayNotice", () => {
  it("says to cancel and order again on an unpaid order", () => {
    expect(orderPayNotice(base)).toBe(`${OPENED} To use your new choices, cancel this order and order again.`);
  });

  it("never says to cancel once the payment is reported sent", () => {
    const words = orderPayNotice({ ...base, reported: true });
    expect(words).toBe(
      `${OPENED} You told us the payment was sent, so this order waits for us to check. Write to michael@ffbeacon.com if you want it changed.`,
    );
    expect(words).not.toContain("cancel this order");
  });

  it("shows nothing for another value", () => {
    expect(orderPayNotice({ ...base, existing: "2" })).toBeNull();
    expect(orderPayNotice({ ...base, existing: undefined })).toBeNull();
  });

  it("puts a backed out payment and a pending one first", () => {
    expect(orderPayNotice({ ...base, pay: "cancelled" })).toBe(
      "You backed out of the payment page. Nothing was charged.",
    );
    expect(orderPayNotice({ ...base, confirming: true })).toContain("still confirming");
  });
});
