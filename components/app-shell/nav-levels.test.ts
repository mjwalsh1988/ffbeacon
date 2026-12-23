/**
 * The phone menu's sliding levels must sit in a box the browser cannot scroll.
 * Level three is always parked to the right, so in a scrollable box
 * (`overflow: hidden` is one) moving focus into an opening level scrolled the
 * box sideways and left that level out of view. The tests have no layout
 * engine, so this reads the two sources that prevent it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("the phone menu's sliding levels", () => {
  it("sit in a clipped box, which focus cannot scroll", () => {
    const rule = read("app/globals.css").match(/^\.app-nav-levels \{([^}]*)\}/m)?.[1];
    expect(rule).toMatch(/overflow:\s*clip;/);
    expect(rule).not.toMatch(/overflow(-x)?:\s*(hidden|auto|scroll);/);
  });

  it("move focus into an opening level without scrolling to it", () => {
    const calls = read("components/app-shell/nav-levels.tsx").match(
      /\b(?:backRef|subBackRef)\.current\?\.focus\([^)]*\)/g,
    );
    expect(calls).toHaveLength(2);
    for (const call of calls ?? []) expect(call).toContain("preventScroll: true");
  });
});
