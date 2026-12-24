import { describe, expect, it } from "vitest";
import {
  buildExpiryReminderEmail,
  buildRenewalReminderEmail,
} from "./membership-reminder-emails";

describe("membership reminder emails", () => {
  it("names the last covered day in Eastern time", () => {
    // Midnight Eastern on February 1: the last day of access is January 31.
    const email = buildExpiryReminderEmail("2028-02-01T05:00:00.000Z");
    expect(email.subject).toBe("Your Beacon Plus access ends on January 31, 2028");
    expect(email.text).toContain("/my-beacon/membership");
    expect(email.html).toContain("/my-beacon/membership");
  });

  it("states the renewal date, the exact amount and how to cancel", () => {
    const email = buildRenewalReminderEmail({
      plan: "yearly",
      renewsAtIso: "2028-04-10T16:00:00.000Z",
      amountCents: 8999,
    });
    expect(email.subject).toBe("Your Beacon Plus renews on April 10, 2028");
    expect(email.text).toContain("$89.99");
    expect(email.text).toContain("To cancel");
    expect(email.text).toContain("/my-beacon/membership");
  });

  it("uses plain ASCII punctuation", () => {
    const emails = [
      buildExpiryReminderEmail("2028-02-01T05:00:00.000Z"),
      buildRenewalReminderEmail({
        plan: "season",
        renewsAtIso: "2028-08-01T04:00:00.000Z",
        amountCents: 4499,
      }),
    ];
    for (const email of emails) {
      expect(email.text).toMatch(/^[\x00-\x7f]*$/);
    }
  });
});
