/**
 * The panel's line about the reader's players the rows do not reach, and the
 * preview table's row headers.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { WarCurvePoint } from "@/lib/positional-war/types";

const point = (rank: number): WarCurvePoint => ({
  playerId: `p${rank}`,
  sleeperId: `s${rank}`,
  slug: `p${rank}`,
  name: `Receiver ${rank}.`,
  team: "AAA",
  injuryStatus: null,
  positionRank: rank,
  war: 2 - rank / 50,
  pointsAboveReplacement: 1,
  projectedPointsPerWeek: 10,
  replacementPointsPerWeek: 5,
  weeksProjected: 6,
});

vi.mock("@/lib/league-positional-war-data", () => ({
  loadPositionalWarView: async () => ({
    curves: [
      {
        position: "WR",
        structuralDemand: 40,
        warRank1: 1.98,
        curve: Array.from({ length: 45 }, (_, i) => point(i + 1)),
      },
    ],
    fromWeek: 10,
    throughWeek: 14,
    windowClosed: false,
    shallowPositions: [],
    modelVersion: "1",
    generatedAt: "2026-11-01T12:00:00Z",
  }),
  loadViewerCandidates: async () => [{ sleeperRosterId: 1 }],
  loadLeagueOwnership: async () => new Map(),
  loadViewerOverlay: async () => ({ ownedSleeperIds: new Set(["s30", "s38", "s44"]) }),
  loadCurveTradeValues: async () => new Map(),
  loadPositionalWarStatus: async () => ({ status: null }),
  resolveUnmatchedOwnerInfo: async (_client: unknown, ids: string[]) =>
    new Map(ids.map((id) => [id, { name: `Owned ${id}`, position: "WR" }])),
}));
vi.mock("@/lib/projections/current-source", () => ({
  currentProjectionSourceCached: async () => "sleeper",
}));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));
vi.mock("@/lib/power-pulse/default-settings", async (original) => ({
  ...(await original<object>()),
  idpEnabledFrom: () => false,
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("./positional-war-chart", () => ({ PositionalWarChart: () => null }));
vi.mock("./war-axis-toggle", () => ({ WarAxisToggle: () => null }));
vi.mock("./war-dashboard", () => ({ WarDashboard: () => null }));

const { PositionalWarPanel } = await import("./positional-war-panel");

const render = async (variant: "dashboard" | "preview") =>
  renderToStaticMarkup(
    await PositionalWarPanel({
      supabase: {} as never,
      leagueRowId: "league",
      leagueName: "Home League",
      season: 2026,
      teamCount: 12,
      rosterPositions: ["WR", "BN"],
      scoringSettings: {},
      searchedUsername: null,
      viewerSleeperUserId: null,
      focusedRosterId: 1,
      axisMode: "rank",
      variant,
    }),
  );

describe("the reader's players past the rows", () => {
  it("are named as below the table on the full page", async () => {
    const html = await render("dashboard");
    expect(html).toContain("Yours, ranked below the players in the table: Owned s44.");
    expect(html).not.toContain("past the chart&#x27;s depth");
  });

  it("are all the ones past the chart in the preview, which names rows by player", async () => {
    const html = await render("preview");
    expect(html).toContain("Yours, past the chart&#x27;s depth: Owned s30, Owned s38, Owned s44.");
    expect(html).toMatch(/<th scope="row"[^>]*>Receiver 25\.<\/th>/);
  });
});
