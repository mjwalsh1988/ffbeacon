/**
 * The sub menu row scrolls sideways on a phone. A link in it can hold
 * screen-reader-only text (the Plus mark says "included with your Beacon
 * Plus"), and that text is absolutely positioned. Unless the link itself is
 * positioned, the text is placed against the page, escapes the row's scroll
 * box and makes every league page scroll sideways at 360 px. Found in the
 * browser pass of 2026-12-24. The tests have no layout engine, so this reads
 * the rule that prevents it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");

describe("a link in the sub menu row", () => {
  it("is positioned, so screen-reader-only text inside it stays in the row", () => {
    const rule = css.match(/^ {2}\.ss-subnav-link \{([^}]*)\}/m)?.[1];
    expect(rule).toBeDefined();
    expect(rule).toMatch(/position:\s*relative;/);
  });

  it("sits in a row that scrolls sideways, which is what clips that text", () => {
    const rule = css.match(/^ {2}\.ss-subnav-list \{([^}]*)\}/m)?.[1];
    expect(rule).toMatch(/overflow-x:\s*auto;/);
  });
});
