import { describe, expect, it } from "vitest";
import { RELAY_AVAILABILITIES, relayAvailabilityLabel, relayStatusBadge } from "./types";

// Sunday, December 20, 2026, 1 PM Eastern.
const SUNDAY = "2026-12-20T18:00:00Z";

describe("relayStatusBadge", () => {
  it("has a label for every value but none", () => {
    for (const value of RELAY_AVAILABILITIES) {
      expect(relayAvailabilityLabel(value) === null).toBe(value === "none");
    }
  });

  it("gives a week to a game status only", () => {
    expect(relayStatusBadge("out", 16, SUNDAY)).toBe("Out, Week 16");
    expect(relayStatusBadge("no_designation", 16, SUNDAY)).toBe("No injury designation, Week 16");
    expect(relayStatusBadge("practice_dnp", 16, SUNDAY)).toBe("Did not practice");
    expect(relayStatusBadge("out_season", 16, SUNDAY)).toBe("Out for the season");
    expect(relayStatusBadge("out", null, SUNDAY)).toBe("Out");
  });

  it("is null for none, for nothing and for a word it does not know", () => {
    for (const value of ["none", null, undefined, "week_to_week", "constructor"]) {
      expect(relayStatusBadge(value, 16, SUNDAY)).toBeNull();
    }
  });

  it.each([
    ["Monday noon", "2026-12-21T17:00:00Z", "Out"],
    ["Monday 6 PM", "2026-12-21T23:00:00Z", "Out, Week 16"],
    ["Tuesday 8 AM", "2026-12-22T13:00:00Z", "Out"],
    ["Tuesday 9 AM", "2026-12-22T14:00:00Z", "Out, Week 16"],
  ])("leaves the week out when it may be the wrong one: %s Eastern", (_when, postedAt, badge) => {
    expect(relayStatusBadge("out", 16, postedAt)).toBe(badge);
  });
});
