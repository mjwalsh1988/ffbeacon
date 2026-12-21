import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leagueOpenHref, leagueRowHref, leagueSectionHref, leagueSwitchHref } from "./league-links";

const base = { league_id: "1048", name: "Dynasty Degens" };

describe("leagueRowHref", () => {
  const league = { ...base, status: "in_season", settings: { leg: 7, type: 0 } };

  it("is today's Open link when phaseLinks is false, with and without a handle", () => {
    expect(leagueRowHref(league, null, false)).toBe(
      leagueOpenHref("1048", "Dynasty Degens", null),
    );
    expect(leagueRowHref(league, "beacon", false)).toBe(
      leagueOpenHref("1048", "Dynasty Degens", "beacon"),
    );
  });

  it.each([
    ["pre_draft", {}, "overview"],
    ["in_season", { leg: 7 }, "matchups"],
    ["in_season", { leg: 0 }, "blueprint"],
    ["post_season", { leg: 15 }, "matchups"],
    ["complete", { type: 2 }, "trade-ideas"],
    ["complete", { type: 0 }, "overview"],
  ] as const)("goes to the phase section for %s %j", (status, settings, section) => {
    expect(leagueRowHref({ ...base, status, settings }, "beacon", true)).toBe(
      leagueSectionHref("1048", section, null),
    );
  });
});

describe("leagueSwitchHref", () => {
  const entry = {
    sleeperLeagueId: "2",
    name: "Two",
    status: "in_season",
    leg: 3,
    leagueType: 2,
  };

  it("keeps the Teams link when phaseLinks is false", () => {
    expect(leagueSwitchHref(entry, null, false)).toBe("/leagues/2?tab=teams&name=Two");
    expect(leagueSwitchHref(entry, "beacon", false)).toBe(
      "/leagues/2?tab=teams&username=beacon&name=Two",
    );
  });

  it("goes to the phase section when phaseLinks is true", () => {
    expect(leagueSwitchHref(entry, null, true)).toBe(leagueSectionHref("2", "matchups", null));
    expect(
      leagueSwitchHref({ ...entry, status: "complete" }, null, true),
    ).toBe(leagueSectionHref("2", "trade-ideas", null));
  });
});

describe("league-results source", () => {
  it("builds its Open link through leagueRowHref", () => {
    const src = readFileSync("app/tools/league-pulse/league-results.tsx", "utf8");
    expect(src).toContain("leagueRowHref(league, sleeperUsername, phaseLinks)");
    expect(src).toContain("phaseLinks = false");
  });

  it("cockpit leagues passes the switch", () => {
    const src = readFileSync("components/cockpit/cockpit-leagues.tsx", "utf8");
    expect(src).toContain("phaseLinks={await leagueJobsOn()}");
  });
});
