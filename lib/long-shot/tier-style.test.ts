import { describe, expect, it } from "vitest";
import { METAL, MISS_STYLE, TIER_STYLE, tierIcon } from "./tier-style";
import { TIERS } from "./types";

describe("tier style", () => {
  it("every tier has exactly one color and one icon", () => {
    for (const tier of TIERS) {
      expect(TIER_STYLE[tier].hex).toMatch(/^rgb\(var\(--c-[a-z-]+\)\)$/);
      expect(tierIcon(tier)).not.toBeNull();
    }
    expect(new Set(TIERS.map((t) => tierIcon(t))).size).toBe(TIERS.length);
    expect(tierIcon(null)).toBeNull();
  });

  it("uses theme token variables, never a literal color", () => {
    expect(TIER_STYLE.chalk.hex).toBe("rgb(var(--c-ink-subtle))");
    expect(TIER_STYLE.field.hex).toBe("rgb(var(--c-violet-ink))");
    expect(TIER_STYLE.deep.hex).toBe("rgb(var(--c-violet-ink))");
    expect(TIER_STYLE.sleeper.hex).toBe("rgb(var(--c-accent))");
    expect(MISS_STYLE.hex).toBe("rgb(var(--c-flare-ink))");
    expect(METAL.gold.hex).toBe("rgb(var(--c-violet-ink))");
    expect(METAL.silver.hex).toBe("rgb(var(--c-ink))");
    expect(METAL.bronze.hex).toBe("rgb(var(--c-ink-subtle))");
  });
});
