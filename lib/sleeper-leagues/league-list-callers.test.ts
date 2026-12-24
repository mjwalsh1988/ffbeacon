/**
 * Who may read the 15 minute league list and who must ask Sleeper.
 *
 * Sync all, On The Clock and Manager Pulse need the list as it is now. Every
 * page that only shows it shares the stored one. This reads the source, because
 * the two functions return the same thing and a swap would pass every other test.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = (file: string) => readFileSync(path.resolve(__dirname, "../..", file), "utf8");
const RAW = /\bgetSleeperLeagues(OrNull)?\b/;
const SHARED = /await getMemberLeagueListOrNull\(/;

/** Every file allowed to name the uncached request, and why. */
const RAW_CALLERS = [
  "app/actions/league-list.ts", // Refresh my leagues
  "app/api/leagues/bulk-sync/route.ts", // Sync all
  "app/api/on-the-clock/leagues/route.ts",
  "app/tools/trade-calculator/import-actions.ts", // the second look before a refusal
  "lib/manager-pulse/discover.ts",
  "lib/sleeper-leagues/cached-league-list.ts", // the shared list itself
  "lib/sleeper.ts", // where it is defined
];

const ROOT = path.resolve(__dirname, "../..");
const sourceFiles = ["app", "lib", "components"].flatMap((dir) =>
  readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => `${dir}/${file.replaceAll("\\", "/")}`),
);

describe("callers of the league list", () => {
  it("only the known files ask Sleeper past the shared list", () => {
    expect(sourceFiles.length).toBeGreaterThan(500);
    // A new page that shows the list belongs on getMemberLeagueListOrNull.
    expect(sourceFiles.filter((file) => RAW.test(source(file))).sort()).toEqual(RAW_CALLERS);
  });

  it.each([
    "app/api/leagues/bulk-sync/route.ts",
    "app/api/on-the-clock/leagues/route.ts",
    "lib/manager-pulse/discover.ts",
  ])("%s asks Sleeper itself", (file) => {
    expect(source(file)).toMatch(RAW);
    expect(source(file)).not.toContain("getMemberLeagueListOrNull");
  });

  it.each([
    "lib/cockpit/member-leagues.ts",
    "lib/league-switcher-data.ts",
    "lib/sleeper-leagues/list-member-leagues.ts",
    "app/tools/league-pulse/page.tsx",
    "app/tools/free-agent-finder/page.tsx",
  ])("%s reads the shared list", (file) => {
    expect(source(file)).toMatch(SHARED);
    expect(source(file)).not.toMatch(RAW);
  });
});
