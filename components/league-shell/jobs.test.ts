import { describe, expect, it } from "vitest";
import {
  LEAGUE_JOBS,
  defaultJobFor,
  defaultSectionFor,
  jobForLeaguePath,
  jobForTab,
  sectionsForJob,
} from "./jobs";
import {
  LEAGUE_COCKPIT_ITEMS,
  LEAGUE_NAV_ITEMS,
  LEAGUE_TAB_IDS,
  leagueNavItem,
  leagueTabHref,
} from "./nav-items";

describe("the league job table", () => {
  it("has the five jobs with the exact labels, in order", () => {
    expect(LEAGUE_JOBS.map((job) => [job.id, job.label])).toEqual([
      ["week", "This week"],
      ["waivers", "Waivers"],
      ["trades", "Trades"],
      ["league", "League"],
      ["team", "My team"],
    ]);
  });

  it("puts every section id in exactly one job", () => {
    for (const id of LEAGUE_TAB_IDS) {
      const owners = LEAGUE_JOBS.filter((job) => job.sections.includes(id));
      expect(owners, id).toHaveLength(1);
      expect(jobForTab(id)).toBe(owners[0].id);
    }
  });

  it("lists only real section ids, with no repeats, and a default that is one of them", () => {
    const all = LEAGUE_JOBS.flatMap((job) => job.sections);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual([...LEAGUE_TAB_IDS].sort());
    for (const job of LEAGUE_JOBS) {
      expect(job.sections).toContain(job.defaultSection);
      expect(defaultSectionFor(job.id)).toBe(job.defaultSection);
      expect(sectionsForJob(job.id)).toBe(job.sections);
    }
  });

  it("matches the D3 map", () => {
    expect(sectionsForJob("week")).toEqual(["matchups", "lineups"]);
    expect(sectionsForJob("waivers")).toEqual(["waivers"]);
    expect(sectionsForJob("trades")).toEqual(["trade-ideas", "trade"]);
    expect(sectionsForJob("league")).toEqual([
      "overview",
      "teams",
      "power-pulse",
      "leaderboards",
      "positional-war",
      "decisions",
      "transactions",
    ]);
    expect(sectionsForJob("team")).toEqual(["blueprint"]);
    expect(defaultSectionFor("week")).toBe("matchups");
    expect(defaultSectionFor("trades")).toBe("trade-ideas");
    expect(defaultSectionFor("league")).toBe("overview");
  });

  it("has a nav item for every section id, and keeps the flat list at eleven", () => {
    expect(LEAGUE_NAV_ITEMS).toHaveLength(11);
    expect(LEAGUE_COCKPIT_ITEMS.map((item) => item.id)).toEqual(["waivers", "trade"]);
    for (const id of LEAGUE_TAB_IDS) expect(leagueNavItem(id).id).toBe(id);
    expect(leagueNavItem("positional-war").label).toBe("Positional WAR");
  });

  it("links the two new sections as routes of their own", () => {
    expect(leagueTabHref("123", "waivers", null)).toBe("/leagues/123/waivers");
    expect(leagueTabHref("123", "trade", null)).toBe("/leagues/123/trade");
  });
});

describe("defaultJobFor", () => {
  it("sends a league that has not drafted to League until the Draft route exists", () => {
    expect(defaultJobFor({ status: "pre_draft" })).toBe("league");
    expect(defaultJobFor({ status: "drafting" })).toBe("league");
  });

  it("sends a drafted league with no week played to My team", () => {
    expect(defaultJobFor({ status: "in_season" })).toBe("team");
    expect(defaultJobFor({ status: "in_season", settings: { leg: 0 } })).toBe("team");
    expect(defaultJobFor({ status: "in_season", settings: { leg: 1.5 } })).toBe("team");
  });

  it("sends a league in season or in its playoffs to This week", () => {
    expect(defaultJobFor({ status: "in_season", settings: { leg: 1 } })).toBe("week");
    expect(defaultJobFor({ status: "in_season", settings: { leg: 15 } })).toBe("week");
    expect(defaultJobFor({ status: "post_season" })).toBe("week");
  });

  it("sends a finished dynasty league to Trades and any other finished league to League", () => {
    expect(defaultJobFor({ status: "complete", settings: { type: 2 } })).toBe("trades");
    expect(defaultJobFor({ status: "complete", settings: { type: 0 } })).toBe("league");
    expect(defaultJobFor({ status: "complete", settings: { type: 1 } })).toBe("league");
    expect(defaultJobFor({ status: "complete" })).toBe("league");
  });

  it("falls back to League for a status it does not know", () => {
    expect(defaultJobFor({ status: null })).toBe("league");
    expect(defaultJobFor({ status: undefined })).toBe("league");
    expect(defaultJobFor({ status: "something_new" })).toBe("league");
  });
});

describe("jobForLeaguePath", () => {
  const params = (text: string) => new URLSearchParams(text);

  it("answers null outside a league", () => {
    expect(jobForLeaguePath("/")).toBeNull();
    expect(jobForLeaguePath("/tools/league-pulse")).toBeNull();
    expect(jobForLeaguePath("/leagues")).toBeNull();
  });

  it("covers every route", () => {
    const cases: Array<[string, string]> = [
      ["/leagues/1", "league"],
      ["/leagues/1/blueprint", "team"],
      ["/leagues/1/decisions", "league"],
      ["/leagues/1/leaderboards", "league"],
      ["/leagues/1/lineups", "week"],
      ["/leagues/1/matchups", "week"],
      ["/leagues/1/positional-war", "league"],
      ["/leagues/1/power-pulse", "league"],
      ["/leagues/1/review", "team"],
      ["/leagues/1/trade-ideas", "trades"],
      ["/leagues/1/transactions", "league"],
      ["/leagues/1/waivers", "waivers"],
      ["/leagues/1/trade", "trades"],
    ];
    for (const [path, job] of cases) expect(jobForLeaguePath(path), path).toBe(job);
  });

  it("covers the Teams tab and the two nested routes", () => {
    expect(jobForLeaguePath("/leagues/1", params("tab=teams"))).toBe("league");
    expect(jobForLeaguePath("/leagues/1", params("tab=overview"))).toBe("league");
    expect(jobForLeaguePath("/leagues/1/teams/4")).toBe("league");
    expect(jobForLeaguePath("/leagues/1/matchups/15/2")).toBe("week");
  });

  it("puts a route it does not know under League", () => {
    expect(jobForLeaguePath("/leagues/1/something-else")).toBe("league");
  });
});
