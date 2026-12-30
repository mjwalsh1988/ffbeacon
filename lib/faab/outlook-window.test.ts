/** Which weeks a manual bid counts, and how each position is scored in them. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({
  week: 17,
  position: "WR",
  idp: true,
  statLine: { rec_yd: 80, rec: 5 } as Record<string, number>,
  points: 13,
  orders: [] as unknown[],
}));

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({ createCachedReadClient: () => client() }));
vi.mock("@/lib/sleeper", () => ({ getNflState: async () => ({ season: "2026" }) }));
vi.mock("@/lib/live-week", () => ({ resolveLiveWeek: async () => world.week }));
vi.mock("@/lib/power-pulse/settings", async () => {
  const { DEFAULT_POWER_PULSE_SETTINGS } = await import("@/lib/power-pulse/default-settings");
  return {
    loadPowerPulseSettings: async () => ({
      ...DEFAULT_POWER_PULSE_SETTINGS,
      idp: { ...DEFAULT_POWER_PULSE_SETTINGS.idp, enabled: world.idp },
    }),
  };
});
vi.mock("@/lib/projections/source", async (original) => ({
  ...(await original<object>()),
  resolveProjectionSourceForWindow: vi.fn(async () => "sleeper"),
}));
// The real adjusted read, watched.
vi.mock("@/lib/projections/read", async (original) => {
  const real = await original<typeof import("@/lib/projections/read")>();
  return { ...real, loadAdjustedProjections: vi.fn(real.loadAdjustedProjections) };
});
vi.mock("@/lib/power-pulse/load", () => ({
  loadAccuracy: async () => new Map(),
  loadDefenseSplits: async () => new Map(),
  loadProjections: vi.fn(
    async (_db: unknown, ids: string[], _season: number, from: number, to: number) =>
      ids.flatMap((playerId) =>
        Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => ({
          playerId,
          week: from + i,
          opponent: null,
          team: "DET",
          availability: "projected",
          statLine: world.statLine,
          ppr: world.points,
          halfPpr: world.points,
          std: world.points,
        })),
      ),
  ),
}));
vi.mock("@/lib/projections/shown-availability", () => ({
  loadShownAvailability: async () => new Map(),
}));
vi.mock("@/lib/injury-reserve-load", () => ({ loadHiddenReserveIds: async () => new Set() }));
vi.mock("./league-load", () => ({
  loadGameLogs: async () => [],
  loadPositionalFinishes: async () => [],
}));

import { canonicalScoringForFormat } from "@/lib/draft-value/default-settings";
import { IDP_PRESETS } from "@/lib/idp/scoring-presets";
import { loadProjections } from "@/lib/power-pulse/load";
import { loadAdjustedProjections } from "@/lib/projections/read";
import { resolveProjectionSourceForWindow } from "@/lib/projections/source";
import { DEFAULT_FAAB_SETTINGS } from "./default-settings";
import { lastPricedWeek, loadPlayerOutlook } from "./outlook";

/** Answers the player row and the ids at his position. */
function client() {
  return {
    from: (table: string) => {
      const one =
        table === "players"
          ? { id: "p", full_name: "Sam Test", position: world.position, team: "DET", external_ids: {}, metadata: {} }
          : { scoring_type: "ppr" };
      const many = table === "player_weekly_projections" ? [{ player_id: "p" }, { player_id: "q" }] : [];
      const chain: Record<string, unknown> = {
        maybeSingle: async () => ({ data: one, error: null }),
        then: (done: (v: unknown) => unknown) => Promise.resolve({ data: many, error: null }).then(done),
      };
      for (const key of ["select", "eq", "in", "is", "gte", "lte", "order", "range", "limit"]) {
        chain[key] = (column: unknown) => {
          if (key === "order" && table === "player_weekly_projections") world.orders.push(column);
          return chain;
        };
      }
      return chain;
    },
  } as never;
}

const outlook = async (lastRegularWeek = 14) => {
  const result = await loadPlayerOutlook(client(), {
    playerId: "p",
    formatSlug: "redraft-ppr-std",
    settings: {
      ...DEFAULT_FAAB_SETTINGS,
      userDefaults: { ...DEFAULT_FAAB_SETTINGS.userDefaults, defaultLastRegularWeek: lastRegularWeek },
    },
  });
  if (!result) throw new Error("no outlook");
  return result;
};
const adjusted = () => vi.mocked(loadAdjustedProjections).mock.calls[0][0];

beforeEach(() => {
  Object.assign(world, { week: 17, position: "WR", idp: true, statLine: { rec_yd: 80, rec: 5 }, points: 13, orders: [] });
  vi.mocked(loadAdjustedProjections).mockClear();
  vi.mocked(loadProjections).mockClear();
  vi.mocked(resolveProjectionSourceForWindow).mockClear();
});

describe("lastPricedWeek", () => {
  it.each([
    [10, 14, 14],
    [14, 14, 14],
    [15, 14, 17],
    [16, 14, 17],
    [17, 14, 17],
    [18, 14, 18],
    [19, 14, 18],
    [18, 17, 18],
  ])("in week %i with the regular season ending in week %i is week %i", (week, last, expected) => {
    expect(lastPricedWeek(week, last)).toBe(expected);
  });
});

describe("the weeks a manual bid counts", () => {
  it.each([
    [15, 17, 3, "have started, so this bid counts weeks 15 to 17."],
    [16, 17, 2, "have started, so this bid counts weeks 16 to 17."],
    [17, 17, 1, "have started, so this bid counts week 17 only."],
    [18, 18, 1, "are over, so this bid counts week 18 only."],
  ])("in week %i runs to week %i and says so", async (week, to, count, words) => {
    world.week = week;
    const result = await outlook();
    expect(adjusted()).toMatchObject({ fromWeek: week, toWeek: to });
    // The position curve, then this player's own opponents: the same window.
    for (const call of vi.mocked(loadProjections).mock.calls) {
      expect(call.slice(3, 6)).toEqual([week, to, "sleeper"]);
    }
    expect(vi.mocked(resolveProjectionSourceForWindow).mock.calls[0][0]).toMatchObject({
      fromWeek: week,
      toWeek: to,
    });
    // In index order, with the unique column last.
    expect(world.orders).toEqual(["week", "player_id", "id"]);
    expect(result.projectedPointsPerWeek).not.toBeNull();
    expect(result.positionCurve.length).toBeGreaterThan(0);
    expect(result.weeksRemaining).toBe(count);
    expect(result.weeks.map((w) => w.week)).toEqual(Array.from({ length: count }, (_, i) => week + i));
    expect(result.lastRegularWeek).toBe(14);
    expect(result.notices).toContain(`Most fantasy playoffs ${words}`);
  });

  it("stay as they were in the regular season", async () => {
    world.week = 10;
    const result = await outlook();
    expect(adjusted()).toMatchObject({ fromWeek: 10, toWeek: 14 });
    expect(result.weeksRemaining).toBe(5);
    expect(result.notices).toEqual([]);
  });

  it("are none after week 18, and nothing is read", async () => {
    world.week = 19;
    const result = await outlook();
    expect(loadAdjustedProjections).not.toHaveBeenCalled();
    expect(loadProjections).not.toHaveBeenCalled();
    expect(result.weeksRemaining).toBe(0);
    expect(result.projectedPointsPerWeek).toBeNull();
    expect(result.notices).toEqual([]);
  });
});

describe("the scoring a position is read under", () => {
  const canonical = canonicalScoringForFormat({ scoringType: "ppr", tePremiumBonus: 0 });

  it.each(["K", "DEF"])("is the stored points for a %s, never a 0 from a map with no rule for him", async (position) => {
    world.position = position;
    world.statLine = position === "K" ? { fgm: 2, xpm: 3 } : { sack: 3, int: 1, pts_allow: 17 };
    world.points = 12.51;
    const result = await outlook();
    expect(adjusted().scoringSettings).toBeNull();
    expect(result.projectedPointsPerWeek).toBeGreaterThan(0);
    expect(result.positionCurve[0]).toBeGreaterThan(0);
  });

  it.each(["WR", "TE"])("is the format's own map for a %s", async (position) => {
    world.position = position;
    await outlook();
    expect(adjusted().scoringSettings).toEqual(canonical);
  });

  it("is idp123 for a defender, off his stat line and not the stored column", async () => {
    world.position = "LB";
    world.statLine = { idp_tkl_solo: 6 };
    world.points = 99;
    const result = await outlook();
    expect(adjusted()).toMatchObject({ includeDefenders: true, scoringSettings: IDP_PRESETS.idp123 });
    expect(result.projectedPointsPerWeek).toBeGreaterThan(0);
    expect(result.projectedPointsPerWeek).toBeLessThan(30);
  });
});
