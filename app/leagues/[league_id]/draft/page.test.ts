import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Source test. The page is a server component with too many loaders to render
 * here, so this pins the order a later edit could undo.
 */
const page = readFileSync(join(__dirname, "page.tsx"), "utf8");
const body = page.slice(page.indexOf("export default async function "));

describe("league Draft page", () => {
  it("answers notFound from the switch before anything else", () => {
    const gate = body.indexOf("cockpit.draftTab) notFound();");
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(body.indexOf("refuseLeagueView("));
  });

  it("refuses before any league sync or draft work", () => {
    const refused = body.indexOf("if (refused) return refused;");
    expect(refused).toBeGreaterThan(-1);
    for (const work of ["getSyncedLeague(", "buildLeagueCard(", "loadRoomProps("]) {
      expect(body.indexOf(work)).toBeGreaterThan(refused);
    }
  });

  it("resolves the masthead on FF Beacon values", () => {
    expect(body).toMatch(
      /resolveLeagueContext\(adminClient, sleeperLeague, FFBEACON_SOURCE_SLUG\)/,
    );
  });
});

describe("league Draft page states", () => {
  it("titles a finished draft as its results, on the h1 and the document", () => {
    expect(body).toContain('pageTitle: "Draft results"');
    expect(page).toContain("`${league.name} Draft results`");
  });

  it("says in words that a league has no draft on record", () => {
    expect(body).toContain("This league has no draft on record.");
  });

  it("does not call a failed settings read the feature being off", () => {
    expect(body).toContain("readOnTheClockSettings(adminClient)");
    expect(body).toContain("settings && !settings.feature.enabled ? (");
    expect(body).toContain("!settings || roomFailed ? (");
    expect(page).toContain("We could not load the draft room. Try again.");
  });

  it("shows a retry, not a not-found page, when a read fails", () => {
    expect(page).toContain("We could not load this league's draft. Try again.");
    // notFound only for Sleeper's own "no such league".
    expect(page).toContain('pulse.reason === "not_found") return "missing"');
    expect(body).toContain('if (synced === "missing") notFound();');
    expect(body).toContain('if (synced === "failed") {');
    expect(body).not.toContain("if (!synced) notFound();");
  });
});
