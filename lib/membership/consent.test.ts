import { describe, expect, it } from "vitest";
import { agreedToCardOnly, consentSentence, renewsEvery } from "./consent";

describe("consentSentence", () => {
  const quote = { amountCents: 4499, renewalCents: 4499 };

  it("reads the season's day from the renewal date, which the admin can move", () => {
    expect(consentSentence("season", { ...quote, renewsAt: "2028-08-01T04:00:00.000Z" })).toBe(
      "I agree that $44.99 will be charged to my payment method on August 1, 2028 and every August 1 after that until I cancel.",
    );
    expect(renewsEvery("season", "2028-07-15T04:00:00.000Z")).toBe("July 15");
    expect(renewsEvery("monthly", "2028-07-15T04:00:00.000Z")).toBe("month");
    expect(renewsEvery("yearly", "2028-07-15T04:00:00.000Z")).toBe("year");
  });

  it("names no charge when a code makes every renewal free", () => {
    const free = { amountCents: 1796, renewalCents: 0, renewsAt: "2028-03-10T17:00:00.000Z" };
    const sentence = consentSentence("yearly", free);
    expect(sentence).toBe(
      "I agree that this plan renews free with my code on March 10, 2028 and every year after that until I cancel. Nothing is charged for these renewals.",
    );
    // The action takes at most this much back from the form.
    expect(sentence!.length).toBeLessThan(400);
  });

  it("asks for nothing when nothing renews", () => {
    expect(consentSentence("season", { ...quote, renewsAt: null })).toBeNull();
  });
});

it("knows an agreement worded for a card alone", () => {
  const at = "2026-12-24T17:00:00Z";
  expect(agreedToCardOnly({ at, sentence: "I agree. My card is not charged." })).toBe(true);
  expect(agreedToCardOnly({ at, sentence: "It will be charged to my payment method." })).toBe(false);
  expect(agreedToCardOnly(null)).toBe(false);
});
