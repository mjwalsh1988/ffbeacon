import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Source test. Owner rule 2026-12-21: Trade Ideas always prices on FF Beacon
 * values, whatever source the reader chose. The page is a server component
 * with too many loaders to render here, so this pins the wiring in its text.
 */
const page = readFileSync(join(__dirname, "page.tsx"), "utf8");

describe("Trade Ideas page resync", () => {
  it("syncs a finished league only when it carries over", () => {
    expect(page).toMatch(/resyncSettled:\s*stored !== null && carriesOver\(/);
    expect(page).not.toMatch(/resyncSettled: true/);
  });
});

describe("Trade Ideas page value source", () => {
  it("defines the decision source as the FF Beacon slug", () => {
    expect(page).toMatch(/const decisionSource = FFBEACON_SOURCE_SLUG;/);
  });

  it("resolves the league context on the decision source", () => {
    expect(page).toMatch(
      /resolveLeagueContext\(\s*adminClient,\s*sleeperLeague,\s*decisionSource,?\s*\)/,
    );
  });

  it("passes the decision source to all three sections", () => {
    const matches = page.match(/sourceSlug=\{decisionSource\}/g) ?? [];
    expect(matches).toHaveLength(3);
    expect(page).not.toMatch(/sourceSlug=\{resolvedSource/);
  });

  it("builds every link from the reader's own source, never the decision source", () => {
    const linkProps = page.match(/linkSource=\{sp\.source \?\? null\}/g) ?? [];
    expect(linkProps).toHaveLength(2);
    expect(page).not.toMatch(/qs\.set\("source", sourceSlug\)/);
    expect(page).not.toMatch(/source: sourceSlug/);
    expect(page).not.toMatch(/linkSource=\{decisionSource/);
    expect(page).toMatch(/qs\.set\("source", linkSource\)/);
    expect(page).toMatch(/linkSource=\{linkSource\}/);
  });

  it("keeps the reader's source only for the tab links and the notice", () => {
    expect(page).toMatch(/source=\{sp\.source \?\? null\}/);
    expect(page).toMatch(/<DecisionValuesNotice/);
  });
});
