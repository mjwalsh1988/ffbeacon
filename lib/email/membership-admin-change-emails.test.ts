import { describe, expect, it } from "vitest";
import {
  buildAdminPlanChangeEmail,
  buildAdminRenewalOffEmail,
  buildAdminRenewalOnEmail,
} from "./membership-admin-change-emails";

const NOW = new Date("2027-03-10T17:00:00Z");
const access = { endsAt: "2027-04-01T04:00:00.000Z", next: null };
const season = { renewsAt: "2027-08-01T04:00:00.000Z", amountCents: 4499 };
const LINK = /https:\/\/[^\s"]+\/my-beacon\/membership/;

describe("emails about a change the admin made", () => {
  it("give the next charge, its date and how to cancel when the renewal is turned on", () => {
    const { subject, html, text } = buildAdminRenewalOnEmail({
      renewsAt: "2027-04-01T04:00:00.000Z",
      amountCents: 799,
    });
    expect(subject).toBe("We turned your Beacon Plus renewal back on");
    for (const body of [html, text]) {
      expect(body).toContain("Your next charge is $7.99 on April 1, 2027.");
      expect(body).toContain("choose Cancel renewal");
      expect(body).toMatch(LINK);
    }
  });

  it("say that a closed payment dispute is why the renewal is back on", () => {
    const charge = { renewsAt: "2027-04-01T04:00:00.000Z", amountCents: 799 };
    const { text } = buildAdminRenewalOnEmail({ ...charge, afterDispute: true });
    expect(text).toContain(
      "The payment dispute with your bank has closed and your payment stands, so your Beacon Plus renewal is back on.",
    );
    expect(text).toContain("Your next charge is $7.99 on April 1, 2027.");
    expect(text).not.toContain("If you did not expect this");
    expect(buildAdminRenewalOnEmail(charge).text).not.toContain("dispute");
  });

  it("say nothing more is charged only when no renewal is left on", () => {
    const off = { off: "renewal" as const, access, seasonStillOn: null, monthlyStillOn: null };
    const all = buildAdminRenewalOffEmail(off, NOW).text;
    expect(all).toContain("You will not be charged again.");
    expect(all).toContain("You have Beacon Plus through March 31, 2027.");

    const monthly = buildAdminRenewalOffEmail({ ...off, off: "monthly", seasonStillOn: season }, NOW).text;
    expect(monthly).not.toContain("You will not be charged again.");
    expect(monthly).toContain("$44.99 will be charged on August 1, 2027");
    expect(monthly).toContain("choose Cancel renewal");
  });

  it("give monthly's remaining charge and stop date when the season pass alone is turned off", () => {
    const { text } = buildAdminRenewalOffEmail(
      {
        off: "season",
        access,
        seasonStillOn: null,
        monthlyStillOn: {
          stopsAt: "2027-08-01T04:00:00.000Z",
          charge: { renewsAt: "2027-04-01T04:00:00.000Z", amountCents: 799 },
        },
      },
      NOW,
    );
    expect(text).toContain("at most $7.99 on April 1, 2027. It stops August 1, 2027.");
  });

  it("escape values in the HTML and leave them alone in the text", () => {
    const { html, text } = buildAdminPlanChangeEmail({
      plan: "<b>monthly</b>",
      renewsAt: "2027-04-01T04:00:00.000Z",
      amountCents: 799,
    });
    expect(html).toContain("&lt;b&gt;monthly&lt;/b&gt;");
    expect(html).not.toContain("<b>monthly");
    expect(text).toContain("<b>monthly</b>, starting April 1, 2027.");
    expect(text).toContain("Your next charge is $7.99 on that day.");
  });
});
