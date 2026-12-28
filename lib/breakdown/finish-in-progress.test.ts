/** When a player's newest finish is marked as from a season still being played. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const ref = vi.hoisted(() => ({
  season: 2026 as number | null,
  currentWeek: 3,
  finishSeason: 2026,
  clockReads: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/preferences", () => ({
  resolveFormatSlug: async () => ({ slug: "f" }),
  resolveSourceSlug: async () => ({ slug: "s" }),
}));
vi.mock("@/lib/source", async (original) => ({
  ...(await original<object>()),
  getAvailableSources: async () => [{ slug: "s" }],
  getActiveFormats: async () => [
    { id: "f1", slug: "f", display_name: "F", scoring_type: "ppr", league_type: "redraft" },
  ],
  resolveSourceForFormat: () => ({ source: "s", requested: "s", fellBack: false }),
  describeSource: () => "S",
}));
vi.mock("@/lib/start-sit/clock", async (original) => ({
  ...(await original<object>()),
  resolveSeasonClock: async () => {
    ref.clockReads += 1;
    return { season: ref.season, currentWeek: ref.currentWeek, gradedSeason: 2025 };
  },
}));
vi.mock("@/lib/projections/source", async (original) => ({
  ...(await original<object>()),
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/power-pulse/load", async (original) => ({
  ...(await original<object>()),
  loadDefenseSplits: async () => new Map(),
}));

const { loadBreakdown, loadBreakdownPair } = await import("@/lib/beacon-breakdown");

const players = ["a", "b"].map((slug) => ({
  id: slug,
  slug,
  full_name: slug,
  position: "WR",
  team: null,
  external_ids: null,
  metadata: null,
}));

function client() {
  const rows = (table: string): unknown[] => {
    if (table === "players") return players;
    if (table === "player_positional_finishes") {
      return players.map((p) => ({
        player_id: p.id,
        season: ref.finishSeason,
        scoring: "pts_ppr",
        finish: 5,
        total_points: 100,
        players_ranked: 100,
      }));
    }
    return [];
  };
  return {
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq", "in", "is", "gte", "lte", "order", "limit", "range"]) {
        q[k] = () => q;
      }
      q.maybeSingle = async () => ({ data: null, error: null });
      q.then = (resolve: (v: unknown) => unknown) => resolve({ data: rows(table), error: null });
      return q;
    },
  } as never;
}

beforeEach(() => {
  Object.assign(ref, { season: 2026, currentWeek: 3, finishSeason: 2026, clockReads: 0 });
});

describe("latestFinishInProgress", () => {
  it.each([
    ["week 18 of the finish's season", 2026, 18, 2026, true],
    ["week 19", 2026, 19, 2026, false],
    ["no clock season", null, 3, 2026, false],
    ["a new season with last season's finish", 2027, 1, 2026, false],
    ["a finish older than the clock season", 2026, 3, 2025, false],
  ])("%s", async (_name, season, currentWeek, finishSeason, expected) => {
    Object.assign(ref, { season, currentWeek, finishSeason });
    const lookup = await loadBreakdown(client(), ["a", "b"], {});
    if (!lookup.ok) throw new Error("not found");
    const [player] = lookup.result.group.sides;
    expect(player.latestFinish?.season).toBe(finishSeason);
    expect(player.latestFinishInProgress).toBe(expected);
  });

  it("is not looked up for the share image's pair loader", async () => {
    await loadBreakdownPair(client(), "a", "b", {});
    expect(ref.clockReads).toBe(0);
  });
});
