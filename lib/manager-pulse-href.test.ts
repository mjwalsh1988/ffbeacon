import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { managerPulseHref } from "./manager-pulse-href";

describe("managerPulseHref", () => {
  it("builds the same address the trade finder card always built", () => {
    expect(managerPulseHref("jnesselhauf")).toBe("/tools/manager-pulse/jnesselhauf");
    expect(managerPulseHref("a_b_9")).toBe("/tools/manager-pulse/a_b_9");
  });

  it("gives no link for a missing or unusable handle", () => {
    expect(managerPulseHref(null)).toBeNull();
    expect(managerPulseHref(undefined)).toBeNull();
    expect(managerPulseHref("")).toBeNull();
    expect(managerPulseHref("Has Space")).toBeNull();
    expect(managerPulseHref("UPPER")).toBeNull();
    expect(managerPulseHref("a".repeat(33))).toBeNull();
  });

  it("is used by the trade finder card and the trade ideas team list", () => {
    const root = resolve(__dirname, "..");
    const card = readFileSync(resolve(root, "components/trade-finder-card.tsx"), "utf8");
    expect(card).toContain("managerPulseHref(");
    expect(card).not.toContain("/tools/manager-pulse/");
    const page = readFileSync(resolve(root, "app/leagues/[league_id]/trade-ideas/page.tsx"), "utf8");
    expect(page).toContain("managerPulseHref(");
  });
});
