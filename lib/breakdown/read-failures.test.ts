/** A comparison read that fails is named, and never passed off as no data. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const failing = vi.hoisted(() => new Set<string>());
const ref = vi.hoisted(() => ({
  sources: true,
  formats: true,
  season: 2026 as number | null,
  graded: 2025 as number | null,
  matchups: true,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/preferences", () => ({
  resolveFormatSlug: async () => ({ slug: "f" }),
  resolveSourceSlug: async () => ({ slug: "s" }),
}));
vi.mock("@/lib/source", async (original) => ({
  ...(await original<object>()),
  getAvailableSources: async () => (ref.sources ? [{ slug: "s" }] : []),
  getActiveFormats: async () =>
    ref.formats
      ? [{ id: "f1", slug: "f", display_name: "F", scoring_type: "ppr", league_type: "redraft" }]
      : [],
  resolveSourceForFormat: () => ({ source: "s", requested: "s", fellBack: false }),
  describeSource: () => "S",
}));
vi.mock("@/lib/start-sit/clock", async (original) => ({
  ...(await original<object>()),
  resolveSeasonClock: async () => ({
    season: ref.season,
    currentWeek: 3,
    gradedSeason: ref.graded,
  }),
}));
vi.mock("@/lib/projections/source", async (original) => ({
  ...(await original<object>()),
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/power-pulse/load", async (original) => ({
  ...(await original<object>()),
  loadDefenseSplits: async () => {
    if (!ref.matchups) throw new Error("down");
    return new Map();
  },
}));

const { loadBreakdown, loadBreakdownPair } = await import("@/lib/beacon-breakdown");
const { affectsEdge } = await import("@/lib/breakdown/types");

const players = ["a", "b"].map((slug) => ({
  id: slug,
  slug,
  full_name: slug,
  position: "WR",
  team: null,
  external_ids: null,
  metadata: null,
}));

/** Every query answers its rows, or an error when its table is in `failing`. */
function client() {
  return {
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq", "in", "is", "gte", "lte", "order", "limit", "range"]) {
        q[k] = () => q;
      }
      q.maybeSingle = async () => ({ data: null, error: null });
      q.then = (resolve: (v: unknown) => unknown) =>
        resolve(
          failing.has(table)
            ? { data: null, error: { message: "down" } }
            : { data: table === "players" ? players : [], error: null },
        );
      return q;
    },
  } as never;
}

beforeEach(() => {
  failing.clear();
  Object.assign(ref, { sources: true, formats: true, season: 2026, graded: 2025, matchups: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const group = async () => {
  const lookup = await loadBreakdown(client(), ["a", "b"], {});
  if (!lookup.ok) throw new Error("not found");
  return lookup.result.failedReads;
};

describe("comparison reads", () => {
  it("names nothing when every read answers, empty or not", async () => {
    expect(await group()).toEqual([]);
  });

  it("throws on a failed players read in place of calling them missing", async () => {
    failing.add("players");
    await expect(loadBreakdown(client(), ["a", "b"], {})).rejects.toThrow("players read failed");
    await expect(loadBreakdownPair(client(), "a", "b", {})).rejects.toThrow("players read failed");
  });

  it.each([
    ["player_value_history", ["value-history", "values"]],
    ["player_value_trends", ["trends"]],
    ["rankings", ["ranks"]],
    ["player_positional_finishes", ["finishes"]],
    ["player_weekly_projections", ["projections", "reliability"]],
    ["player_projection_accuracy", ["reliability"]],
    ["player_stats", ["reliability"]],
    ["player_market_latest", ["adp"]],
    ["nfl_game_odds", ["projections"]],
  ])("names a failed %s read", async (table, reads) => {
    failing.add(table);
    expect([...(await group())!].sort()).toEqual(reads);
  });

  it.each(["sources", "formats"] as const)(
    "takes an empty list of %s for a failed read",
    async (list) => {
      ref[list] = false;
      expect([...(await group())!].sort()).toEqual(["ranks", "trends", "value-history", "values"]);
    },
  );

  it.each([
    ["season", { season: null }, "projections"],
    ["graded season", { graded: null }, "reliability"],
  ])("names what a clock with no %s skips", async (_name, clock, read) => {
    Object.assign(ref, clock);
    expect(await group()).toEqual([read]);
  });

  it("names projections when the matchup read throws, and keeps the comparison", async () => {
    ref.matchups = false;
    expect(await group()).toEqual(["projections"]);
  });

  it("still names a leader when only draft position or value history failed", () => {
    expect(affectsEdge([])).toBe(false);
    expect(affectsEdge(["adp", "value-history"])).toBe(false);
    expect(affectsEdge(["adp", "trends"])).toBe(true);
  });

  it("carries a failed figure read on the pair loader the share image uses", async () => {
    failing.add("player_value_trends");
    expect(await loadBreakdownPair(client(), "a", "b", {})).toMatchObject({
      ok: true,
      failedReads: ["trends"],
    });
  });
});
