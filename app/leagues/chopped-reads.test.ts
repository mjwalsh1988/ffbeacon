/**
 * The league overview's chopped-team reads can fail, and there is no error
 * boundary under app/leagues. The page is not renderable here, so this reads the
 * source.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("app/leagues/[league_id]/page.tsx", "utf8");

function section(name: string): string {
  const start = source.indexOf(`async function ${name}(`);
  return source.slice(start, source.indexOf("\n}\n", source.indexOf("}) {", start) + 4));
}

describe("league overview roster reads", () => {
  it("keeps the season result when the reader's own notice cannot be read", () => {
    const body = section("SeasonResultSection");
    expect(body).toMatch(/try \{[\s\S]*loadRostersOnce[\s\S]*\} catch \(error\)/);
    expect(body).toContain("seasonResultCard(view, season)");
  });

  it("offers no Blueprint when the rosters cannot be read", () => {
    const body = section("BlueprintCtaSection");
    expect(body).toMatch(/loadRostersOnce\(leagueRowId\)\.catch\(/);
    expect(body).toContain("if (!rosters) return null;");
  });
});
