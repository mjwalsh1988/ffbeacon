import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/use-league-refresh", () => ({ useLeagueRefresh: () => ({}) }));
vi.mock("@/components/app-shell/rail-sections", () => ({ RegisterRailSections: () => null }));

import { leagueRailActiveChildId, leagueRailRows } from "./league-rail-sections";
import { LEAGUE_NAV_ITEMS, LEAGUE_TAB_IDS } from "./nav-items";
import { LEAGUE_JOBS } from "./jobs";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";

const urlViewer = { source: "url", username: "dana" } as unknown as SleeperViewer;

describe("leagueRailRows with the switch off", () => {
  it("is the flat list of eleven sections for a null viewer", () => {
    const rows = leagueRailRows({ sleeperLeagueId: "55", viewer: null, jobs: false, guest: true });
    expect(rows.map((r) => r.id)).toEqual(LEAGUE_NAV_ITEMS.map((i) => `league-${i.id}`));
    expect(rows.map((r) => r.label)).toEqual(LEAGUE_NAV_ITEMS.map((i) => i.label));
    expect(rows.find((r) => r.id === "league-overview")?.href).toBe("/leagues/55?tab=overview");
    expect(rows.find((r) => r.id === "league-power-pulse")?.href).toBe("/leagues/55/power-pulse");
  });

  it("carries the handle only for a url viewer", () => {
    const rows = leagueRailRows({ sleeperLeagueId: "55", viewer: urlViewer, jobs: false, guest: false });
    expect(rows.find((r) => r.id === "league-matchups")?.href).toBe(
      "/leagues/55/matchups?username=dana",
    );
  });

  it("highlights league-<tab>", () => {
    for (const id of LEAGUE_TAB_IDS) {
      expect(leagueRailActiveChildId(id, false)).toBe(`league-${id}`);
    }
  });
});

describe("leagueRailRows with the switch on", () => {
  it("is the five jobs in table order", () => {
    const rows = leagueRailRows({ sleeperLeagueId: "55", viewer: null, jobs: true, guest: false });
    expect(rows.map((r) => r.id)).toEqual(LEAGUE_JOBS.map((j) => `league-job-${j.id}`));
    expect(rows.map((r) => r.label)).toEqual([
      "My League",
      "This Week",
      "Waiver Wire",
      "Trade Builder",
      "Game Plan",
    ]);
    expect(rows[3].href).toBe("/leagues/55/trade-ideas");
    expect(rows[0].href).toBe("/leagues/55?tab=overview");
  });

  it("gives a job with more than one section its sections as children, in order", () => {
    const rows = leagueRailRows({ sleeperLeagueId: "55", viewer: null, jobs: true, guest: false });
    const children = (id: string) =>
      rows.find((r) => r.id === `league-job-${id}`)?.children?.map((c) => [c.id, c.href]);
    expect(children("league")).toEqual([
      ["league-section-overview", "/leagues/55?tab=overview"],
      ["league-section-teams", "/leagues/55?tab=teams"],
      ["league-section-power-pulse", "/leagues/55/power-pulse"],
      ["league-section-leaderboards", "/leagues/55/leaderboards"],
      ["league-section-positional-war", "/leagues/55/positional-war"],
      ["league-section-decisions", "/leagues/55/decisions"],
      ["league-section-transactions", "/leagues/55/transactions"],
    ]);
    expect(children("week")).toEqual([
      ["league-section-matchups", "/leagues/55/matchups"],
      ["league-section-lineups", "/leagues/55/lineups"],
    ]);
    expect(children("trades")).toEqual([
      ["league-section-trade-ideas", "/leagues/55/trade-ideas"],
      ["league-section-trade", "/leagues/55/trade-ideas?mode=build"],
    ]);
  });

  it("gives Waiver Wire, Game Plan and Draft Room no children", () => {
    const rows = leagueRailRows({
      sleeperLeagueId: "55",
      viewer: null,
      jobs: true,
      guest: false,
      draft: "job",
    });
    for (const id of ["waivers", "team", "draft"]) {
      const row = rows.find((r) => r.id === `league-job-${id}`);
      expect(row, id).toBeDefined();
      expect(row, id).not.toHaveProperty("children");
    }
  });

  it("has no children on any row with the switch off", () => {
    const rows = leagueRailRows({ sleeperLeagueId: "55", viewer: null, jobs: false, guest: false });
    for (const row of rows) expect(row, row.id).not.toHaveProperty("children");
  });

  it("says free account to a guest on a locked job", () => {
    const rows = leagueRailRows({ sleeperLeagueId: "55", viewer: null, jobs: true, guest: true });
    const labels = rows.map((r) => r.label);
    expect(labels.some((l) => l.endsWith(", free account"))).toBe(true);
    expect(labels).toContain("My League");
  });

  it("marks the job of every section active", () => {
    const expected: Record<string, string> = {
      matchups: "week",
      lineups: "week",
      waivers: "waivers",
      "trade-ideas": "trades",
      trade: "trades",
      overview: "league",
      teams: "league",
      "power-pulse": "league",
      leaderboards: "league",
      "positional-war": "league",
      decisions: "league",
      transactions: "league",
      blueprint: "team",
    };
    expect(Object.keys(expected).sort()).toEqual([...LEAGUE_TAB_IDS].sort());
    for (const id of LEAGUE_TAB_IDS) {
      expect(leagueRailActiveChildId(id, true)).toBe(`league-job-${expected[id]}`);
    }
  });
});
