/**
 * When an included review code stops working: the end of an Eastern day, counted
 * from the later of the day it is made and the day the program opens. A
 * membership bought ahead of the opening used to lose the waiting time.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "./default-settings";
import { reviewCodeExpiry, reviewCodeLifeSentence } from "./review-code-life";

const settings = (programStartsOn = "2027-02-01", validMonths = 12) => ({
  ...DEFAULT_MEMBERSHIP_SETTINGS,
  programStartsOn,
  perks: { ...DEFAULT_MEMBERSHIP_SETTINGS.perks, validMonths },
});
const expiry = (issued: string, over = settings()) =>
  reviewCodeExpiry(new Date(issued), over).toISOString();

describe("when an included review code expires", () => {
  it.each([
    // Expected values are typed by hand, not worked out by the function.
    ["bought ahead of the program", "2026-12-26T15:00:00Z", "2028-02-02T04:59:59.999Z"],
    ["the last day before it", "2027-01-31T17:00:00Z", "2028-02-02T04:59:59.999Z"],
    ["the moment it opens", "2027-02-01T05:00:00Z", "2028-02-02T04:59:59.999Z"],
    ["in daylight time", "2027-08-01T16:00:00Z", "2028-08-02T03:59:59.999Z"],
    ["at 11:30 PM Eastern in summer", "2027-08-02T03:30:00Z", "2028-08-02T03:59:59.999Z"],
    ["at 11:30 PM Eastern on December 31", "2028-01-01T04:30:00Z", "2029-01-01T04:59:59.999Z"],
    ["on February 29", "2028-02-29T17:00:00Z", "2029-03-01T04:59:59.999Z"],
  ])("lasts to the end of the day a year on, issued %s", (_name, issued, ends) => {
    expect(expiry(issued)).toBe(ends);
  });

  it("stops at the end of a shorter month", () => {
    // August 31 plus 6 months is February 29, 2028.
    expect(expiry("2027-08-31T16:00:00Z", settings("2027-02-01", 6))).toBe("2028-03-01T04:59:59.999Z");
    expect(expiry("2028-01-31T17:00:00Z", settings("2027-02-01", 1))).toBe("2028-03-01T04:59:59.999Z");
  });

  it("ends the day on the right clock on both daylight saving days", () => {
    // March 14, 2027 loses an hour; November 7, 2027 gains one.
    const month = settings("2027-02-01", 1);
    expect(expiry("2027-02-14T17:00:00Z", month)).toBe("2027-03-15T03:59:59.999Z");
    expect(expiry("2027-10-07T16:00:00Z", month)).toBe("2027-11-08T04:59:59.999Z");
  });

  it("follows a moved program start", () => {
    expect(expiry("2027-01-10T17:00:00Z", settings("2027-03-15"))).toBe("2028-03-16T03:59:59.999Z");
  });

  it("says the dated rule before the program opens and the short one after", () => {
    expect(reviewCodeLifeSentence(settings(), new Date("2027-01-01T17:00:00Z"), "It")).toBe(
      "It expires 12 months after we issue it, or after Beacon Plus starts if that is later. Beacon Plus starts on February 1, 2027.",
    );
    expect(
      reviewCodeLifeSentence(settings("2027-02-01", 1), new Date("2027-02-01T05:00:00Z"), "The review code"),
    ).toBe("The review code expires 1 month after we issue it.");
  });
});
