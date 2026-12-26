/**
 * A failed read is never an empty answer: the bundle and the draft check throw,
 * and a bundle missing its game data says so and is built again next time.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  /** "table" or "table:column", matched against the read's select list. */
  fail: "",
  gameDatasets: (() => ({})) as () => unknown,
  unscored: [] as string[],
  logs: [] as string[],
}));

vi.mock("@/lib/beacon-brief/ai", () => ({
  logBeaconBrief: async (_admin: unknown, entry: { message: string }) => void state.logs.push(entry.message),
}));
vi.mock("@/lib/projections/read", () => ({ loadAdjustedProjections: async () => ({ source: "sleeper", byPlayer: new Map() }) }));
vi.mock("@/lib/projections/source", () => ({ resolveProjectionSourceForWindow: async () => "sleeper", SLEEPER_SOURCE: "sleeper" }));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));
vi.mock("@/lib/faab/settings", () => ({
  loadFaabSettings: async () => (await import("@/lib/faab/default-settings")).DEFAULT_FAAB_SETTINGS,
}));
vi.mock("@/lib/sleeper", () => ({
  getNflState: async () => ({ season: "2026", season_type: "regular", week: 3, season_start_date: "2026-09-10" }),
}));
vi.mock("@/lib/source", () => ({
  describeSource: () => "Source",
  getActiveFormatsStrict: async () => [],
  getAvailableSourcesStrict: async () => [],
  resolveSourceForFormat: () => ({ source: null }),
}));
vi.mock("./cadence", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cadence")>()),
  resolveCadence: () => ({
    reason: "",
    nextClose: null,
    period: {
      season: "2026",
      week: 2,
      phase: "regular",
      preSeasonWeek: null,
      cadence: "weekly",
      periodStart: "2026-09-15T13:00:00.000Z",
      periodEnd: "2026-09-22T13:00:00.000Z",
      suggestedSlug: "s",
      suggestedTitle: "t",
    },
  }),
}));
vi.mock("./settings", () => ({ loadBriefDeskSettings: async () => ({ enabled: true, briefInstructions: "i", minRelays: 0 }) }));
vi.mock("./game-data", () => ({ PPR_STORED_SCORING: { rec: 1 }, loadGameDatasets: async () => state.gameDatasets() }));

import { bustMemo } from "@/lib/memo-ttl";
import { BUNDLE_MEMO_PREFIX, buildBundle } from "./bundle";
import { buildValidationContext } from "./edition-write";
import { loadWeekResults } from "./week-results";

const ROWS: Record<string, unknown[]> = {
  player_stats: [{ player_id: "p", week: 2, gp: 1, pts_ppr: 10 }],
};

function fakeAdmin() {
  return {
    from(table: string) {
      let columns = "";
      const run = () => {
        const failed = state.fail === table || state.fail === `${table}:${columns.split(",")[0]}`;
        return failed
          ? { data: null, count: null, error: { message: "database error" } }
          : { data: ROWS[table] ?? [], count: 0, error: null };
      };
      const query: Record<string, unknown> = {
        select: (c: string) => ((columns = c), query),
        maybeSingle: async () => ({ ...run(), data: null }),
        then: (resolve: (v: unknown) => unknown) => resolve(run()),
      };
      for (const name of ["eq", "in", "gte", "lte", "lt", "order", "limit", "range"]) query[name] = () => query;
      return query;
    },
  } as never;
}

const build = () => buildBundle(fakeAdmin(), new Date("2026-09-23T00:00:00Z"));

beforeEach(() => {
  state.fail = "";
  state.logs = [];
  state.gameDatasets = () => ({ datasets: {}, index: [], unscoredGames: [] });
  bustMemo(BUNDLE_MEMO_PREFIX);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the bundle", () => {
  it.each(["brief_editions", "relays", "players", "player_stats", "articles"])(
    "throws when the %s read fails",
    async (table) => {
      state.fail = table;
      // With no edition rows the article status read is never made.
      if (table === "articles") state.fail = "articles:slug";
      await expect(build()).rejects.toThrow("database error");
    },
  );

  it("is built and memoised when every read answers", async () => {
    const first = await build();
    expect(first).toMatchObject({ due: true });
    expect(first).not.toHaveProperty("failed_datasets");
    state.gameDatasets = () => {
      throw new Error("not called again");
    };
    await build();
    expect(state.logs).toEqual([]);
  });

  it("names, logs and does not keep a bundle whose game data failed", async () => {
    state.gameDatasets = () => {
      throw new Error("lines down");
    };
    expect(await build()).toMatchObject({ failed_datasets: ["games"] });
    expect(state.logs[0]).toContain("lines down");
    state.gameDatasets = () => ({ datasets: {}, index: [], unscoredGames: [] });
    expect(await build()).not.toHaveProperty("failed_datasets");
  });

  it("names a failed bench read", async () => {
    state.gameDatasets = () => ({ datasets: {}, index: [], unscoredGames: [], benchFailed: "timeout" });
    expect(await build()).toMatchObject({ failed_datasets: ["bench"] });
  });
});

describe("the other desk reads", () => {
  it("throws for a failed defense read", async () => {
    state.fail = "players";
    await expect(loadWeekResults(fakeAdmin(), 2026, "regular", 2)).rejects.toThrow("database error");
  });

  it("throws when the taken slugs cannot be read", async () => {
    state.fail = "relays";
    await expect(buildValidationContext(fakeAdmin(), {} as never, { slug: "s" } as never)).rejects.toThrow("database error");
  });
});
