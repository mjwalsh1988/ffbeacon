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

  it("tells a member who canceled a card renewal how to turn it back on", () => {
    const ends = "2028-02-01T05:00:00.000Z";
    expect(buildExpiryReminderEmail(ends).text).toContain("switch to a card so it renews");
    const canceled = buildExpiryReminderEmail(ends, ends).text;
    expect(canceled).toContain("You canceled renewal. To keep your access, turn renewal back on");
    expect(canceled).not.toContain("switch to a card");
    // A season pass is next charged in August, so its access has a gap.
    const season = buildExpiryReminderEmail(ends, "2028-08-01T04:00:00.000Z").text;
    expect(season).toContain("To start again on August 1, 2028, turn renewal back on");
    expect(season).not.toContain("To keep your access");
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
