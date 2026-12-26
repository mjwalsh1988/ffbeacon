/**
 * The three pages that sync only a league's core rows must schedule the derived
 * half when, and only when, the core was not cached.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("core-only league pages", () => {
  it.each([
    ["draft", "if (pulse.ok && !pulse.cached) deriveLeagueAfterResponse(pulse.leagueRowId);"],
    ["waivers", "if (!pulse.cached) deriveLeagueAfterResponse(pulse.leagueRowId);"],
    ["review", "if (!pulse.cached) deriveLeagueAfterResponse(pulse.leagueRowId);"],
  ])("%s schedules the derived pass behind the cached check", (page, line) => {
    const source = readFileSync(`app/leagues/[league_id]/${page}/page.tsx`, "utf8");
    expect(source).toContain(line);
    expect(source.match(/deriveLeagueAfterResponse\(/g)).toHaveLength(1);
  });
});
