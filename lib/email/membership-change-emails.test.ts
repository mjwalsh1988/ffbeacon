import { describe, expect, it } from "vitest";
import type { AccessOutline } from "@/lib/membership/periods";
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
const ending = (endsAt: string | null, next: AccessOutline["next"] = null) => ({ endsAt, next });
const canceled = (over: Partial<Parameters<typeof buildRenewalCanceledEmail>[0]> = {}) =>
  buildRenewalCanceledEmail(
    { scope: "current", access: ending(ENDS), seasonStillOn: null, ...over },
    NOW,
  );

describe("membership change emails", () => {
  it("names the last covered day", () => {
    expect(lastCoveredDay(ENDS)).toBe("January 31, 2028");
    expect(canceled().text).toContain(
      "You have Beacon Plus through January 31, 2028.",
    );
  });

  it("says an access already over has ended", () => {
    expect(accessSentence(ending(ENDS), new Date("2028-03-01T00:00:00.000Z"))).toBe(
      "Your membership ended January 31, 2028.",
    );
    expect(accessSentence(ending(null), NOW)).toBe("");
  });

  it("names the days without access before a season pass", () => {
    const next = { startsAt: "2028-08-01T04:00:00.000Z", season: true };
    expect(accessSentence(ending(ENDS, next), NOW)).toBe(
      "You have Beacon Plus through January 31, 2028. Access stops then and comes back on August 1, 2028, when your season pass starts.",
    );
    expect(accessSentence(ending(null, next), NOW)).toBe(
      "You have no access right now. It starts on August 1, 2028, when your season pass starts.",
    );
  });

  it("says plainly that the season pass renewal is still on, and how to stop both", () => {
    const seasonStillOn = { renewsAt: "2028-08-01T04:00:00.000Z", amountCents: 4499 };
    const { text, subject } = canceled({ seasonStillOn });
    expect(subject).toBe("Your monthly Beacon Plus renewal is canceled");
    expect(text).toContain(
      "You still have a season pass renewal: $44.99 will be charged on August 1, 2028. You canceled monthly only.",
    );
    expect(text).toContain("To cancel both, open your membership page");
    expect(text).not.toContain("You will not be charged again");
  });

  it("says nothing more is charged once both are off, or the season pass alone is", () => {
    expect(canceled({ scope: "both" }).text).toContain(
      "Your monthly renewal and your season pass renewal are canceled. You will not be charged again.",
    );
    expect(canceled({ scope: "season" }).text).toContain("You will not be charged again.");
    const stopsAt = "2028-08-01T04:00:00.000Z";
    const beside = canceled({ scope: "season", monthlyStillOn: { stopsAt, charge: null } }).text;
    expect(beside).toContain("Your monthly renewal is still on. It stops August 1, 2028.");
    expect(beside).not.toContain("You will not be charged again");
  });

  it("names a monthly renewal with no stop date, with its charge when it is known", () => {
    const charge = { renewsAt: "2027-10-10T16:00:00.000Z", amountCents: 799 };
    const known = canceled({ scope: "season", monthlyStillOn: { stopsAt: null, charge } }).text;
    expect(known).toContain(
      "Your monthly renewal is still on: $7.99 will be charged on October 10, 2027.",
    );
    const unknown = canceled({ scope: "season", monthlyStillOn: { stopsAt: null, charge: null } }).text;
    expect(unknown).toContain("Your monthly renewal is still on.");
    for (const text of [known, unknown]) expect(text).not.toContain("You will not be charged again");
  });

  it("says which part of cancel both failed", () => {
    const seasonStillOn = { renewsAt: "2028-08-01T04:00:00.000Z", amountCents: 4499 };
    const { subject, text } = canceled({ scope: "both", seasonStillOn });
    expect(subject).toBe("Your season pass renewal is still on");
    expect(text).toContain("Your monthly renewal is canceled.");
    expect(text).toContain("We could not cancel your season pass renewal.");
    expect(text).not.toContain("You canceled monthly only");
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
