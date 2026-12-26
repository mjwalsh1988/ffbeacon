/**
 * A blank ledger figure stays blank (audit 150): the ledger leaves the decision
 * rank null until three weeks are graded, and Number(null) is 0.
 */

import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ row: {} as Record<string, unknown> }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        order: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({
          data: table === "league_manager_ledger_cache" ? state.row : null,
          error: null,
        }),
      };
      return query;
    },
  }),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: async () => null,
  NAMING_POSITIONS: [],
}));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));

import { loadLineupSeason } from "./season-data";

const load = () =>
  loadLineupSeason({
    leagueRowId: "l",
    season: 2026,
    sleeperRosterId: 1,
    viewedWeek: 2,
    currentWeek: 2,
    teamCount: 12,
  });

describe("loadLineupSeason", () => {
  it("keeps a null rank and efficiency null, and a real figure as a number", async () => {
    state.row = {
      weeks: [],
      weeks_graded: 2,
      lineup_efficiency: null,
      efficiency_rank: null,
      scoring_rank: 4,
    };
    const { ledger } = await load();
    expect(ledger?.efficiency).toBeNull();
    expect(ledger?.efficiencyRank).toBeNull();
    expect(ledger?.scoringRank).toBe(4);
  });
});
