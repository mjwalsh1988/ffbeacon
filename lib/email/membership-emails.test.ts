import { describe, expect, it } from "vitest";
import { buildMembershipEndedEmail, buildPaymentFailedEmail } from "./membership-emails";

/** Midnight Eastern on February 1: the last covered day is January 31. */
const ENDS = "2028-02-01T05:00:00.000Z";

describe("membership emails", () => {
  it("names the last covered day, before and after access ends", () => {
    expect(buildMembershipEndedEmail(ENDS, new Date("2027-12-01T00:00:00Z")).text).toContain(
      "You have access through January 31, 2028.",
    );
    expect(buildMembershipEndedEmail(ENDS, new Date("2028-03-01T00:00:00Z")).text).toContain(
      "Your paid access ended on January 31, 2028.",
    );
    expect(buildPaymentFailedEmail(ENDS).text).toContain("Your access continues through January 31, 2028.");
  });

  it("sends Join again to the plans", () => {
    const email = buildMembershipEndedEmail(null, new Date());
    expect(email.text).toMatch(/Join again: https?:\/\/[^\s]+\/plus$/m);
    expect(email.html).not.toContain("/my-beacon/membership");
    expect(buildPaymentFailedEmail(null).html).toContain("/my-beacon/membership");
  });
});
