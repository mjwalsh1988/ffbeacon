import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Owner rule 2026-12-21: the Blueprint and the Personal Team Review are decision
// tools and always price on FF Beacon values, whatever source the reader chose.
const leagues = path.join(__dirname, "..");
const read = (...p: string[]) => readFileSync(path.join(leagues, ...p), "utf8");

describe("blueprint page", () => {
  const src = read("game-plan", "page.tsx");
  it("defines the decision source as FF Beacon", () => {
    expect(src).toContain("const decisionSource = FFBEACON_SOURCE_SLUG;");
  });
  it("hands it to the context and to BlueprintBody", () => {
    expect(src).toMatch(/resolveLeagueContext\(\s*admin,\s*league\.metadata as unknown as SleeperLeague,\s*decisionSource,/);
    expect(src).toContain("sourceSlug={decisionSource}");
    expect(src).not.toContain("sourceSlug={resolvedSource.slug}");
  });
  it("shows the notice with the reader's source name", () => {
    expect(src).toContain("<DecisionValuesNotice");
    expect(src).toContain("readerSourceName={readerSourceName}");
  });
  it("gives the trades their own sentence when they do not follow a saved direction", () => {
    expect(src).toMatch(/chosen && view\.directionNotInDeals\s*\? "Your games are done for this season/);
    expect(src).toMatch(/<StrategyPanel[\s\S]{0,400}chosenPlan=\{dealsPlan\}/);
  });
});

describe("waivers page", () => {
  const src = read("waivers", "page.tsx");
  it("defines the source as FF Beacon and hands it to the context and the panel", () => {
    expect(src).toContain("const sourceSlug = FFBEACON_SOURCE_SLUG;");
    expect(src).toContain("resolveLeagueContext(adminClient, sleeperLeague, sourceSlug)");
    expect(src).toContain("sourceSlug={sourceSlug}");
    expect(src).not.toContain("sourceSlug={resolvedSource.slug}");
  });
  it("shows the notice with the reader's source name", () => {
    expect(src).toContain("<DecisionValuesNotice");
    expect(src).toContain("readerSourceName={readerSourceName}");
  });
});

describe("review page", () => {
  const src = read("review", "page.tsx");
  it("hands FF Beacon to the context and to the checkout form", () => {
    expect(src).toContain("const decisionSource = FFBEACON_SOURCE_SLUG;");
    expect(src).toMatch(/resolveLeagueContext\(\s*admin,\s*league\.metadata as unknown as SleeperLeague,\s*decisionSource,/);
    expect(src).toContain("sourceSlug={decisionSource}");
    expect(src).not.toContain("sourceSlug={resolvedSource.slug}");
  });
  it("shows no grading notice, since no result is on the order form", () => {
    expect(src).not.toContain("DecisionValuesNotice");
  });
});

describe("league overview", () => {
  it("hands FF Beacon to the Blueprint figure", () => {
    const src = read("page.tsx");
    expect(src).toMatch(/<BlueprintCtaSection[\s\S]{0,300}sourceSlug=\{FFBEACON_SOURCE_SLUG\}/);
  });
});

describe("order creation", () => {
  const root = path.join(__dirname, "..", "..", "..");
  it("the checkout action builds the review context on FF Beacon, not the form's source", () => {
    const src = readFileSync(path.join(root, "actions", "commerce.ts"), "utf8");
    expect(src).toContain("buildTeamReviewContext(admin, league, input.rosterId, FFBEACON_SOURCE_SLUG)");
    expect(src).not.toContain("resolveSourceSlug");
  });
  it("the admin order action builds it on FF Beacon", () => {
    const src = readFileSync(path.join(root, "admin", "orders", "actions.ts"), "utf8");
    expect(src).toContain("buildTeamReviewContext(admin, league, input.rosterId, FFBEACON_SOURCE_SLUG)");
  });
});
