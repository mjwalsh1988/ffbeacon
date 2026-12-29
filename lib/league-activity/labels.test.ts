import { describe, expect, it } from "vitest";
import { settingLabel, settingValue } from "@/lib/league-activity/labels";

describe("playoff settings", () => {
  it("reads playoff_type as the losers bracket", () => {
    expect(settingLabel("playoff_type")).toBe("Losers bracket");
    expect(settingValue("playoff_type", 0)).toBe("Toilet bowl");
    expect(settingValue("playoff_type", 1)).toBe("Consolation bracket");
  });

  it("reads playoff_seed_type as the seeding rule", () => {
    expect(settingLabel("playoff_seed_type")).toBe("Playoff seeding");
    expect(settingValue("playoff_seed_type", 0)).toBe("Fixed bracket");
    expect(settingValue("playoff_seed_type", 1)).toBe("Reseed each round");
  });
});
