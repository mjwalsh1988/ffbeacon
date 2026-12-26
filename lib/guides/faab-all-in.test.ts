import { describe, expect, it } from "vitest";

import { DEFAULT_FAAB_SETTINGS } from "@/lib/faab/default-settings";
import { allInRuleText } from "./faab-all-in";

const dump = DEFAULT_FAAB_SETTINGS.leagueDump;

describe("allInRuleText", () => {
  it("quotes the settings it is given, not typed numbers", () => {
    const text = allInRuleText(dump);
    expect(text).toContain("at least 70 percent of your full season budget");
    expect(text).toContain("up to about 90 percent");
    expect(text).toContain("about 12 points of playoff odds");
    expect(text).toContain("about 7 points a week");
    expect(text).toContain("for Starter you need now it is 85 to 100 percent");
    expect(text).toContain("the most it says he is worth to you");
    expect(text).not.toContain("most it says to pay");
    expect(text).toContain("Chopped leagues do not use this rule.");
    expect(text).not.toContain("3.5");
  });

  it("reads correctly with unusual admin values", () => {
    const text = allInRuleText({
      ...dump,
      oddsPointsThreshold: 1,
      pointsPerWeekThreshold: 3.5,
      ranges: {
        ...dump.ranges,
        medium: { minPct: 80, maxPct: 80 },
        high: { minPct: 100, maxPct: 100 },
      },
    });
    expect(text).toContain("about 1 point of playoff odds");
    expect(text).toContain("about 3.5 points a week");
    expect(text).toContain("at least 80 percent of your full season budget, never more");
    expect(text).toContain("Starter you need now it is 100 percent.");
  });

  it("says the rule is off when it is switched off, with no figures", () => {
    const text = allInRuleText({ ...dump, enabled: false });
    expect(text).toContain("switched off");
    expect(text).not.toMatch(/\d/);
  });
});
