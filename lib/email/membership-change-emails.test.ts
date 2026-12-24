import { describe, expect, it } from "vitest";
import {
  accessSentence,
  buildPlanChangeEmail,
  buildRenewalCanceledEmail,
  buildRenewalResumedEmail,
  lastCoveredDay,
} from "./membership-change-emails";

/** Midnight Eastern on February 1: the last covered day is January 31. */
const ENDS = "2028-02-01T05:00:00.000Z";
const NOW = new Date("2027-09-01T12:00:00.000Z");

describe("membership change emails", () => {
  it("names the last covered day", () => {
    expect(lastCoveredDay(ENDS)).toBe("January 31, 2028");
    expect(buildRenewalCanceledEmail(ENDS, NOW).text).toContain(
      "You have Beacon Plus through January 31, 2028.",
    );
  });

  it("says an access already over has ended", () => {
    expect(accessSentence(ENDS, new Date("2028-03-01T00:00:00.000Z"))).toBe(
      "Your membership ended January 31, 2028.",
    );
    expect(accessSentence(null, NOW)).toBe("You will not be charged again.");
  });

  it("states the next payment when renewal is back on", () => {
    expect(buildRenewalResumedEmail("2028-08-01T04:00:00.000Z", 4499).text).toContain(
      "Your next payment is $44.99 on August 1, 2028.",
    );
  });

  it("states the new plan, date and amount", () => {
    const email = buildPlanChangeEmail({
      plan: "monthly",
      effectiveIso: "2028-04-10T16:00:00.000Z",
      amountCents: 799,
    });
    expect(email.text).toContain("Your plan changes to monthly on April 10, 2028.");
    expect(email.text).toContain("That day you pay $7.99 and monthly starts.");
    expect(email.html).toContain("/my-beacon/membership");
  });
});
