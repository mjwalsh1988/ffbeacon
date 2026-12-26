import { describe, expect, it } from "vitest";
import { buildMembershipEndedEmail, buildPaymentFailedEmail } from "./membership-emails";

/** Midnight Eastern on February 1: the last covered day is January 31. */
const ENDS = { endsAt: "2028-02-01T05:00:00.000Z", next: null };

describe("membership emails", () => {
  it("names the last covered day, before and after access ends", () => {
    expect(buildMembershipEndedEmail(ENDS, new Date("2027-12-01T00:00:00Z")).text).toContain(
      "You have access through January 31, 2028.",
    );
    expect(buildMembershipEndedEmail(ENDS, new Date("2028-03-01T00:00:00Z")).text).toContain(
      "Your paid access ended on January 31, 2028.",
    );
    expect(buildPaymentFailedEmail(ENDS.endsAt).text).toContain("Your access continues through January 31, 2028.");
  });

  it("says boards are kept only when the board limit is in force", () => {
    const now = new Date("2028-03-01T00:00:00Z");
    const kept = "If a membership ends, no board is deleted. A free account with more than 2 can read and delete them";
    expect(buildMembershipEndedEmail(ENDS, now).text).not.toContain("board");
    expect(buildMembershipEndedEmail(ENDS, now, null, null, "", 2).text).toContain(kept);
    expect(buildMembershipEndedEmail(ENDS, now, null, "lost", "", 2).text).toContain(kept);
    const passFollows = buildMembershipEndedEmail(ENDS, now, { renewsAt: ENDS.endsAt, amountCents: 4499 }, null, "", 2);
    expect(passFollows.text).not.toContain("board");
  });

  it("promises no days in the declined card email when there is no access", () => {
    const { text } = buildPaymentFailedEmail(null);
    expect(text).toContain("You do not have Beacon Plus access right now.");
    expect(text).not.toContain("continues");
  });

  it("never says it will not renew while a season pass renewal is still to come", () => {
    const { text } = buildMembershipEndedEmail(ENDS, new Date("2027-12-01T00:00:00Z"), {
      renewsAt: "2028-08-01T04:00:00.000Z",
      amountCents: 4499,
    });
    expect(text).toContain(
      "Your season pass renewal is still on: $44.99 will be charged on August 1, 2028.",
    );
    expect(text).not.toContain("will not renew");
  });

  it("offers the plans during a payment dispute only when one can be paid for", () => {
    const now = new Date("2028-03-01T00:00:00Z");
    const byHand = buildMembershipEndedEmail(ENDS, now, null, "open", "PayPal or Venmo").text;
    expect(byHand).toContain(
      "You can start a plan by card or bank once it closes. You can pay with PayPal or Venmo now.",
    );
    expect(byHand).toMatch(/See the plans: https?:\/\/[^\s]+\/plus$/m);
    const none = buildMembershipEndedEmail(ENDS, now, null, "open");
    expect(none.text).toMatch(/once it closes\.$/m);
    expect(none.text + none.html).not.toContain("See the plans");
  });

  it("does not promise card payment or invite back once card payments are off", () => {
    const now = new Date("2028-03-01T00:00:00Z");
    const { text, html } = buildMembershipEndedEmail(ENDS, now, null, "lost");
    expect(text).toContain("Beacon Plus card and bank purchases and renewals are off on this account.");
    expect(text + html).not.toMatch(/Join again|See the plans|once it closes|dispute/);
    expect(buildMembershipEndedEmail(ENDS, now, null, "lost", "PayPal").text).toContain(
      "You can pay with PayPal now.",
    );
  });

  it("sends Join again to the plans", () => {
    const email = buildMembershipEndedEmail({ endsAt: null, next: null }, new Date());
    expect(email.text).toMatch(/Join again: https?:\/\/[^\s]+\/plus$/m);
    expect(email.html).not.toContain("/my-beacon/membership");
    expect(buildPaymentFailedEmail(null).html).toContain("/my-beacon/membership");
  });
});

describe("a declined renewal and a new card", () => {
  const CHARGED = "A new payment method is charged for this payment as soon as you save it.";

  it("says adding one charges it", () => {
    expect(buildPaymentFailedEmail(null).text).toContain(CHARGED);
  });

  it.each([
    ["off", "a new payment method you save can be charged for it. To stop it, cancel your renewal"],
    ["blocked", "tried again with it. To stop it, cancel your renewal"],
    ["suspended", "This payment can still be tried again. You can cancel your renewal"],
    ["disputed", "Renewal is stopped while a payment dispute with your bank is open."],
  ] as const)("promises no charge at once when %s", (state, words) => {
    const { text } = buildPaymentFailedEmail(null, state);
    expect(text).toContain(words);
    expect(text).not.toContain(CHARGED);
    expect(text).not.toContain("try it again");
    expect(text).not.toContain("Update your payment method");
  });
});
