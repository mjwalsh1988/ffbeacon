import { describe, expect, it } from "vitest";
import { mergeMembershipSettings } from "@/lib/membership/default-settings";
import { membershipSeasonOptions } from "./membership-season-options";

const years = (now: string, startsOn: string) =>
  membershipSeasonOptions(new Date(now), mergeMembershipSettings({ programStartsOn: startsOn })).map((o) => o.year);

describe("membershipSeasonOptions", () => {
  it("leaves out a season that is over before the paywall date", () => {
    expect(years("2026-12-23T17:00:00Z", "2027-02-01")).toEqual([2027, 2028, 2029]);
  });

  it("starts with the running season once the program is open", () => {
    expect(years("2026-12-23T17:00:00Z", "2026-12-01")).toEqual([2026, 2027, 2028]);
  });
});
