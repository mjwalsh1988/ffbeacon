/**
 * The card choice under "How you want to pay" used to say "Renews on its own"
 * for every order, while the summary beside it said "This is one payment. It
 * does not renew." Found in the accessibility review of 2026-12-24.
 */
import { describe, expect, it } from "vitest";
import { cardChoiceBody } from "./checkout-payment-field";

describe("what the card choice says", () => {
  it.each([
    [true, true, "Renews on its own. Access starts as soon as your payment goes through."],
    [true, false, "Renews on its own."],
    [false, true, "One payment. It does not renew. Access starts as soon as your payment goes through."],
    [false, false, "One payment. It does not renew."],
  ])("renews %s, starts now %s", (renews, startsNow, text) => {
    expect(cardChoiceBody(renews, startsNow)).toBe(text);
  });
});
