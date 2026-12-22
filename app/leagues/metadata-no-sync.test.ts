import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A page title never starts a league sync. generateMetadata runs beside the
 * page body without the body's refusals (a suspended account, the league page
 * budget) and also on a router prefetch, so it reads stored rows only
 * (lib/league-reader.ts storedLeagueForMetadata). Source test: it takes the text
 * of generateMetadata, and of the matchup title loader it calls. It refuses
 * every sync entry point and anything the page imports from lib/sleeper.
 */

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pages(path);
    return entry.name === "page.tsx" ? [path] : [];
  });
}

/** From `start` to the first closing line at column 0 after it. */
function block(source: string, start: RegExp, end: RegExp): string | null {
  const from = source.search(start);
  if (from < 0) return null;
  const rest = source.slice(from);
  const match = end.exec(rest);
  return match ? rest.slice(0, match.index + match[0].length) : rest;
}

/** The exported functions of the three league modules that can start a sync. */
const syncEntryPoints = ["league-pulse", "league-on-demand-sync", "league-reader"].flatMap(
  (module) =>
    [
      ...readFileSync(join(process.cwd(), "lib", `${module}.ts`), "utf8").matchAll(
        /^export (?:async )?(?:function|const) (\w*(?:[Pp]ulse|[Ss]ync|[Rr]efresh|[Cc]apture)\w*)/gm,
      ),
    ]
      .map((match) => match[1])
      // Predicates and constants read nothing from Sleeper.
      .filter((name) => !/^(is|[A-Z_]+$)/.test(name)),
);

/** The values (not types) a page imports from lib/sleeper. */
function sleeperImports(source: string): string[] {
  return [...source.matchAll(/^import (type )?\{([^}]*)\} from "@\/lib\/sleeper";/gm)]
    .filter((match) => !match[1])
    .flatMap((match) => match[2].split(","))
    .map((specifier) => specifier.trim())
    .filter((specifier) => specifier !== "" && !specifier.startsWith("type "))
    .map((specifier) => specifier.split(" as ").pop() as string);
}

const root = join(process.cwd(), "app", "leagues");
const found = pages(root).flatMap((path) => {
  const source = readFileSync(path, "utf8");
  const name = relative(root, path).split(sep).join("/");
  const sleeper = sleeperImports(source);
  return [
    { name: `${name} generateMetadata`, text: block(source, /export (async )?function generateMetadata/, /^\}/m) },
    { name: `${name} loadMatchupTitle`, text: block(source, /const loadMatchupTitle = cache\(/, /^\);/m) },
  ]
    .filter((part): part is { name: string; text: string } => part.text !== null)
    .map((part) => ({ ...part, sleeper }));
});

describe("league page metadata", () => {
  it("finds the functions it checks", () => {
    expect(found.filter((part) => part.name.endsWith("generateMetadata")).length).toBeGreaterThanOrEqual(14);
    expect(found.filter((part) => part.name.endsWith("loadMatchupTitle"))).toHaveLength(1);
  });

  it("knows the sync entry points it refuses", () => {
    expect(syncEntryPoints).toEqual(
      expect.arrayContaining([
        "pulseLeague",
        "pulseLeagueCore",
        "pulseLeagueDerived",
        "pulseLeagueFootprint",
        "captureLeagueRawData",
        "refreshStaleLeagues",
        "syncLeagueOnDemand",
      ]),
    );
  });

  it.each(found)("$name never syncs", ({ text, sleeper }) => {
    for (const name of [...syncEntryPoints, "getSyncedLeague", ...sleeper]) {
      expect(text).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(text).not.toMatch(/@\/lib\/sleeper"/);
  });
});
