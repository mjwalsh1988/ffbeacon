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
    expect(buildExpiryReminderEmail(ends).text).toContain("pay by card or bank so it renews");
    const canceled = buildExpiryReminderEmail(ends, ends).text;
    expect(canceled).toContain("You canceled renewal. To keep your access, turn renewal back on");
    expect(canceled).not.toContain("pay by card or bank so it renews");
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

  it("states the months a season pass has no access before it renews", () => {
    const season = {
      plan: "season" as const,
      renewsAtIso: "2028-08-01T04:00:00.000Z",
      amountCents: 4499,
      now: new Date("2028-07-25T16:00:00.000Z"),
    };
    const { text, html } = buildRenewalReminderEmail({
      ...season,
      accessEndsIso: "2028-02-01T05:00:00.000Z",
    });
    for (const body of [text, html]) {
      expect(body).toContain(
        "Your access ended January 31, 2028. It starts again August 1, 2028, when the season pass renews.",
      );
    }
    // Other season dates give other words, and no days between gives none.
    expect(
      buildRenewalReminderEmail({ ...season, accessEndsIso: "2028-07-29T04:00:00.000Z" }).text,
    ).toContain("Your access ends July 28, 2028.");
    expect(
      buildRenewalReminderEmail({ ...season, accessEndsIso: season.renewsAtIso }).text,
    ).not.toContain("starts again");
    expect(buildRenewalReminderEmail(season).text).not.toContain("starts again");
  });

  it("words a scheduled move to a smaller plan as a change, not a renewal", () => {
    const ends = "2028-04-10T16:00:00.000Z";
    const now = new Date("2028-04-03T16:00:00.000Z");
    const monthly = buildRenewalReminderEmail({
      plan: "monthly",
      renewsAtIso: ends,
      amountCents: 799,
      scheduledChange: { fromPlan: "yearly", accessEndsIso: ends },
      now,
    });
    expect(monthly.subject).toBe("Your Beacon Plus plan changes on April 10, 2028");
    expect(monthly.text).toContain(
      "Your yearly membership ends April 10, 2028. Your monthly membership starts April 10, 2028, and you will be charged $7.99 that day.",
    );
    expect(monthly.text).not.toContain("no access");
    expect(monthly.html).toContain("/my-beacon/membership");

    const season = buildRenewalReminderEmail({
      plan: "season",
      renewsAtIso: "2028-08-01T04:00:00.000Z",
      amountCents: 4499,
      scheduledChange: { fromPlan: "yearly", accessEndsIso: ends },
      now,
    });
    expect(season.text).toContain("Your season pass starts August 1, 2028");
    expect(season.text).toContain("You have no access from April 11, 2028 through July 31, 2028.");
    expect(`${season.subject} ${season.text}`).not.toContain("renews");
    expect(season.text).toContain("To keep your yearly membership, or to cancel");

    // Months after a season pass ended, the pass can no longer be kept.
    const later = buildRenewalReminderEmail({
      plan: "monthly",
      renewsAtIso: "2028-08-01T04:00:00.000Z",
      amountCents: 799,
      scheduledChange: { fromPlan: "season", accessEndsIso: "2028-02-01T05:00:00.000Z" },
      now: new Date("2028-07-25T16:00:00.000Z"),
    }).text;
    expect(later).toContain("Your season pass ended January 31, 2028.");
    expect(later).toContain("You have no access until August 1, 2028.");
    expect(later).not.toContain("To keep");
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

describe("the expiry reminder while a payment dispute is open", () => {
  const ends = "2028-02-01T05:00:00.000Z";

  it("names the renewal date of a held season pass, which is months later", () => {
    const { text } = buildExpiryReminderEmail(ends, "2028-08-01T04:00:00.000Z", { held: true });
    expect(text).toContain("If the dispute closes before August 1, 2028 and your payment stands");
    expect(text).toContain("Your access then starts again on August 1, 2028.");
    expect(buildExpiryReminderEmail(ends, ends, { held: true }).text).toContain("closes before then");
  });

  it("advises nothing that would be refused", () => {
    const canceled = buildExpiryReminderEmail(ends, ends, { disputeOpen: true }).text;
    expect(canceled).toContain("It cannot be turned back on while a payment dispute");
    const once = buildExpiryReminderEmail(ends, null, { disputeOpen: true }).text;
    expect(once).not.toContain("pay by card or bank so it renews");
    expect(once).not.toContain("You can pay with");
  });

  it("advises neither a card nor turning renewal on once card payments are off", () => {
    for (const renewal of [ends, null]) {
      const { text } = buildExpiryReminderEmail(ends, renewal, { cardBlocked: true });
      expect(text).toContain("Beacon Plus card and bank purchases and renewals are off on this account.");
      expect(text).not.toMatch(/turn renewal back on|switch to a card|dispute|You can pay with/);
    }
  });

  it("names the other ways to pay when there are some", () => {
    const manualMethods = "PayPal or Venmo";
    expect(buildExpiryReminderEmail(ends, null, { disputeOpen: true, manualMethods }).text).toContain(
      "You cannot start a plan that renews by card or bank while a payment dispute with your bank is open. You can pay with PayPal or Venmo now.",
    );
  });
});
