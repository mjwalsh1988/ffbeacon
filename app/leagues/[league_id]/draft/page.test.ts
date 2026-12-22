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
