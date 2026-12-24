import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Source test. Owner rule 2026-12-21: Trade Ideas always prices on FF Beacon
 * values, whatever source the reader chose. The page is a server component
 * with too many loaders to render here, so this pins the wiring in its text.
 */
const page = readFileSync(join(__dirname, "page.tsx"), "utf8").replace(/\r\n/g, "\n");

describe("Trade Ideas page resync", () => {
  it("syncs a finished league only when it carries over", () => {
    expect(page).toMatch(/resyncSettled:\s*stored !== null && carriesOver\(/);
    expect(page).not.toMatch(/resyncSettled: true/);
  });
});

describe("Trade Ideas page choices panel", () => {
  it("stays when the suggestions are refused or the league could not be read", () => {
    expect(page).toMatch(/if \(!suggestAllowed\) \{\s*return instead\(/);
    expect(page).toContain('if (finderLeague === "failed") return instead(<LeagueReadFailed />);');
  });

  it("is the first child both times, so a refusal does not remount it", () => {
    expect(page.match(/<>\s*<ChoicesSection\s/g)).toHaveLength(2);
    expect(page.match(/<ChoicesSection\s/g)).toHaveLength(2);
  });

  it("keeps the suggestion browser in the same place too, under the same team key", () => {
    expect(page.match(/<div className=\{member\.kind === "none" \? "" : "mt-6"\}>\s*<KeptTradeFinder\s/g)).toHaveLength(2);
    expect(page).toMatch(/<KeptTradeFinder key=\{rosterId\} finder=\{null\} refused=\{state\}/);
  });
});

describe("Trade Ideas page after a saved choice", () => {
  it("keeps the suggestion browser mounted, so the reader's filters and focus stay", () => {
    const finder = page.slice(page.lastIndexOf("<KeptTradeFinder\n"));
    expect(finder).toMatch(/\bkey=\{myRosterId\}/);
    expect(finder).toMatch(/choicesVersion: member\.kind === "ready" \? .*choicesKey\(member\.choices\)/);
  });

  it("uses the passes that came with a member's choices", () => {
    expect(page).toMatch(/member\.kind === "ready"\s*\? member\.passedKeys\s*: isSignedIn/);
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
    // The one is the source the suggestion browser searches with, not a link.
    expect(page.match(/source: sourceSlug/g)).toHaveLength(1);
    expect(page.slice(page.lastIndexOf("<KeptTradeFinder\n"))).toMatch(/source: sourceSlug/);
    expect(page).not.toMatch(/linkSource=\{decisionSource/);
    expect(page).toMatch(/qs\.set\("source", linkSource\)/);
    expect(page).toMatch(/linkSource=\{linkSource\}/);
  });

  it("keeps the reader's source only for the tab links and the notice", () => {
    expect(page).toMatch(/source=\{sp\.source \?\? null\}/);
    expect(page).toMatch(/<DecisionValuesNotice/);
  });
});

// The four season cases, by league kind. season-view.test.ts holds which
// leagues reach which branch.
describe("Trade Ideas page after the season", () => {
  const [notice, working] = page.split("{postSeason ? (")[1].split(") : (\n      <>");

  it("gives a finished one-year league a short notice and no finder or builder", () => {
    expect(notice).toContain("There is nothing to trade for in this league now.");
    expect(notice).toContain("href: leagueHref");
    expect(notice).not.toMatch(/TradeFinderSection|BuildSection|ModeTabs/);
  });

  it("keeps the finder and builder for every other league, in season or not", () => {
    expect(working).toMatch(/<BuildSection/);
    expect(working).toMatch(/<TradeFinderSection/);
  });

  it("says why once and drops the season sources for a league that carries over", () => {
    expect(page.match(/\{OFFSEASON_SENTENCE\}/g)).toHaveLength(1);
    expect(page).toMatch(/!seasonComplete && \(\s*<>\s*<SourceLine\s+term="Standings"/);
    expect(page).toContain("withoutFinishedSeason(league)");
  });
});
