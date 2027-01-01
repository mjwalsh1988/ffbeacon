/** What the overview is told about a league that has not drafted yet. */

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: async () => ({
    season: 2026,
    status: "pre_draft",
    playoffWeekStart: 15,
    hasPlayoffs: true,
    chopped: false,
    winnersBracket: null,
    losersBracket: null,
  }),
  loadRosters: async () => [
    { sleeperRosterId: 1, teamName: "Alder", wins: 0, losses: 0, ties: 0, pointsFor: 0 },
  ],
}));
vi.mock("./data", () => ({ resolveScheduleWeek: async () => 17 }));

import { overviewStandingsView } from "./final-standings";
import { loadFinalStandingsData } from "./final-standings-data";

describe("the overview of a pre_draft league", () => {
  it("draws neither the bracket strip nor the places at week 17", async () => {
    const standings = await loadFinalStandingsData({} as never, "row");
    expect(standings.state).toBe("hidden");
    expect(overviewStandingsView(standings.state, standings.byRecord)).toBeNull();
  });
});
