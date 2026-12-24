import { describe, expect, it } from "vitest";
import { consentSentence, renewsEvery } from "./consent";

describe("consentSentence", () => {
  const quote = { amountCents: 4499, renewalCents: 4499 };

  it("reads the season's day from the renewal date, which the admin can move", () => {
    expect(consentSentence("season", { ...quote, renewsAt: "2028-08-01T04:00:00.000Z" })).toBe(
      "I agree that $44.99 will be charged to my card on August 1, 2028 and every August 1 after that until I cancel.",
    );
    expect(renewsEvery("season", "2028-07-15T04:00:00.000Z")).toBe("July 15");
    expect(renewsEvery("monthly", "2028-07-15T04:00:00.000Z")).toBe("month");
    expect(renewsEvery("yearly", "2028-07-15T04:00:00.000Z")).toBe("year");
  });

  it("asks for nothing when nothing renews", () => {
    expect(consentSentence("season", { ...quote, renewsAt: null })).toBeNull();
  });
});
