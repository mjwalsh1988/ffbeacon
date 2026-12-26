import { beforeEach, describe, expect, it, vi } from "vitest";

const cache = new Map<string, unknown>();
const cacheTags = new Map<string, string[]>();

vi.mock("next/cache", () => ({
  // Stores only what resolved, keyed like the real one.
  unstable_cache: (
    fn: () => Promise<unknown>,
    keys: string[],
    options: { tags?: string[] },
  ) => async () => {
    const key = keys.join("|");
    cacheTags.set(key, options.tags ?? []);
    if (!cache.has(key)) cache.set(key, await fn());
    return cache.get(key);
  },
}));

/** The week's games as stored, or a failed read. */
const schedule = vi.hoisted(() => ({
  games: [] as { home_team: string; away_team: string }[],
  error: null as { message: string } | null,
}));
/** Tables whose reads fail. */
const failing = new Set<string>();

/** The window_days column of the stored rates; undefined before it exists. */
const rateWindow = vi.hoisted(() => ({ days: undefined as number | null | undefined }));

/** Every read the loader makes directly returns these rows, on any chain. */
function fakeClient() {
  const rates = [
    {
      window_days: rateWindow.days,
      sleeper_player_id: "nobody",
      leagues_rostered: 1,
      leagues_total: 10,
      dynasty_rostered: 0,
      dynasty_total: 0,
      redraft_rostered: 1,
      redraft_total: 10,
      computed_at: "2026-12-22T00:00:00Z",
    },
  ];
  return {
    from(table: string) {
      const games = table === "nfl_game_odds";
      const data = games ? schedule.games : table === "player_roster_rates" ? rates : [];
      const error = failing.has(table) ? { message: `${table} down` } : games ? schedule.error : null;
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "gte", "lte", "in", "order", "range"]) {
        chain[method] = () => chain;
      }
      chain.then = (resolve: (v: unknown) => unknown) => resolve({ data: error ? null : data, error });
      return chain;
    },
  };
}

const clients = vi.hoisted(() => ({ admin: null as unknown, settingsReader: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => fakeClient(),
  createAdminClient: () => (clients.admin = fakeClient()),
}));
vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: async () => ({ season: 2026, currentWeek: 16, gradedSeason: 2026 }),
}));
vi.mock("@/lib/faab/player-list", () => ({ loadRankedUniverseCached: vi.fn() }));
vi.mock("@/lib/faab/priors-read", () => ({ loadPriorCellsCached: vi.fn() }));
vi.mock("./claim-market", () => ({
  claimWindowFor: () => ({ from: 13, to: 15 }),
  loadClaimMarketCached: vi.fn(),
  loadClaimMarketFresh: freshMarket,
}));
vi.mock("@/lib/start-sit/load", () => ({ MIN_COMPLETE_SLATE_TEAMS: 4 }));
vi.mock("@/lib/projections/read", () => ({ loadAdjustedProjections: vi.fn() }));
const engine = vi.hoisted(() => ({ countFails: false }));
vi.mock("@/lib/projections/source", () => ({
  // As the real one: a failed count answers Sleeper unless strict.
  resolveProjectionSourceForWindow: async ({ strict }: { strict?: boolean }) => {
    if (engine.countFails && strict) throw new Error("coverage count failed");
    return "sleeper";
  },
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async (client: unknown) => {
    clients.settingsReader = client;
    return { saved: true };
  },
}));

const savedRead = vi.hoisted(() =>
  vi.fn(async (): Promise<unknown> => ({ board: null, failed: false })),
);
vi.mock("./saved-boards", () => ({ readSavedBoard: savedRead }));
const freshMarket = vi.hoisted(() => vi.fn());

import { CACHE_TAGS } from "@/lib/cache-tags";
import { loadPriorCellsCached } from "@/lib/faab/priors-read";
import {
  loadBoardToSave,
  loadWaiverBoardCached,
  loadWaiverBoardForPage,
  type LoadBoardParams,
} from "./load";
import { loadClaimMarketCached } from "./claim-market";
import { opponentText } from "./opponent";
import { loadRankedUniverseCached } from "@/lib/faab/player-list";
import { loadAdjustedProjections } from "@/lib/projections/read";
import { DEFAULT_FAAB_SETTINGS } from "@/lib/faab/default-settings";
import { DEFAULT_POWER_PULSE_SETTINGS } from "@/lib/power-pulse/default-settings";

/** The first three players are on injured reserve; the third is expected back. */
const universe: {
  playerId: string;
  slug: string;
  name: string;
  position: string;
  team: string | null;
  sleeperId: string;
  injuryStatus: string | null;
  overallRank: number;
  positionRank: number;
}[] = Array.from({ length: 200 }, (_, i) => ({
  playerId: `p${i + 1}`,
  slug: `p${i + 1}`,
  name: `Player ${i + 1}`,
  position: "RB",
  team: "NYG",
  sleeperId: String(i + 1),
  injuryStatus: i < 3 ? "IR" : i === 3 ? "Questionable" : null,
  overallRank: i + 1,
  positionRank: i + 1,
}));

const market = {
  auctions: 9,
  leagues: 9,
  avgBidders: 2,
  contestedShare: 0.5,
  p25: 5,
  p50: 10,
  p75: 15,
  p90: 20,
  latestWeek: 15,
};

function params(week: number): LoadBoardParams {
  return {
    week,
    format: {
      id: "f1",
      slug: "redraft-ppr",
      display_name: "Redraft PPR",
      scoring_type: "ppr",
      te_premium_bonus: 0,
      league_type: "redraft",
      is_superflex: false,
    },
    sourceSlug: "ktc",
    sourceName: "KeepTradeCut",
    settings: DEFAULT_FAAB_SETTINGS,
  };
}

type Stored = { points: number; opponent?: string | null };

/** The team on each stored row, by week and player. NYG for everyone not named. */
let storedTeam: Record<number, Record<string, string | null>>;

const boards = () => [...cache.keys()].filter((key) => key.startsWith("waiver-board"));

/**
 * What the projection engine answers, per week and player. Everyone not named
 * projects for 5; null is no projection at all.
 */
let projected: Record<number, Record<string, Stored | null>>;
/** Weeks with no projections for anybody. */
let unpublished: Set<number>;

const ids = (rows: { playerId: string }[]) => new Set(rows.map((r) => r.playerId));

function withPlayers(overrides: Record<string, Partial<(typeof universe)[number]>>) {
  vi.mocked(loadRankedUniverseCached).mockResolvedValue(
    universe.map((p) => ({ ...p, ...overrides[p.playerId] })) as never,
  );
}

beforeEach(() => {
  cache.clear();
  failing.clear();
  storedTeam = {};
  // One cell of another league kind: the market was read and prices nobody here.
  vi.mocked(loadPriorCellsCached).mockResolvedValue([{ leagueKind: "chopped" }] as never);
  schedule.error = null;
  schedule.games = [
    { home_team: "NYG", away_team: "CHI" },
    { home_team: "DAL", away_team: "PHI" },
  ];
  unpublished = new Set();
  // p1 is stored as out, p2 has no row, p3 is expected back.
  projected = { 16: { p1: { points: 0 }, p2: null }, 17: {} };
  vi.mocked(loadRankedUniverseCached).mockResolvedValue(universe as never);
  vi.mocked(loadClaimMarketCached).mockResolvedValue(
    new Map([
      ["1", market],
      ["3", market],
      ["4", market],
    ]) as never,
  );
  vi.mocked(loadAdjustedProjections).mockReset();
  vi.mocked(loadAdjustedProjections).mockImplementation(async ({ playerIds, fromWeek }) => ({
    source: "sleeper",
    storedTeams: new Map(
      playerIds.flatMap((id) => {
        const team = storedTeam[fromWeek]?.[id];
        return team === null ? [] : [[id, new Map([[fromWeek, team ?? "NYG"]])] as const];
      }),
    ),
    byPlayer: new Map(
      playerIds.flatMap((id) => {
        const named = projected[fromWeek]?.[id];
        if (named === null || unpublished.has(fromWeek)) return [];
        const { points, opponent = null } = named ?? { points: 5 };
        return [
          [
            id,
            { byWeek: new Map([[fromWeek, { points, rawPoints: points, opponent, beatRate: null }]]) },
          ] as const,
        ];
      }),
    ) as never,
  }));
});

describe("the waiver board and injured reserve", () => {
  it("leaves out reserve players with no projection and fills their places", async () => {
    const board = await loadWaiverBoardCached(params(16));
    const listed = ids(board.rows);
    expect(listed.has("p1")).toBe(false);
    expect(listed.has("p2")).toBe(false);
    expect(listed.has("p3")).toBe(true);
    expect(board.rows).toHaveLength(160);
    expect(listed.has("p162")).toBe(true);
    expect(listed.has("p163")).toBe(false);
    expect(board.rows.find((r) => r.playerId === "p3")?.injuryStatus).toBe("IR");
    expect(board.rows.find((r) => r.playerId === "p4")?.injuryStatus).toBe("Questionable");
  });

  it("filters the most-claimed list the same way", async () => {
    const board = await loadWaiverBoardCached(params(16));
    expect(board.hotClaims.map((c) => [c.playerId, c.injuryStatus])).toEqual([
      ["p3", "IR"],
      ["p4", "Questionable"],
    ]);
  });

  it("judges a later week by that week's rows", async () => {
    const board = await loadWaiverBoardCached(params(17));
    const call = vi.mocked(loadAdjustedProjections).mock.calls[0][0];
    expect([call.season, call.fromWeek, call.toWeek]).toEqual([2026, 17, 17]);
    expect([...cache.keys()].some((key) => key.includes("|17|live|f1|ktc|sleeper|"))).toBe(true);
    // Out in week 16, projected in week 17.
    expect(ids(board.rows).has("p1")).toBe(true);
    expect(ids((await loadWaiverBoardCached(params(16))).rows).has("p1")).toBe(false);
  });

  it("hides nobody for injury and carries no status on a past week", async () => {
    projected[15] = projected[16];
    const board = await loadWaiverBoardCached(params(15));
    const listed = ids(board.rows);
    expect([listed.has("p1"), listed.has("p2"), listed.has("p3")]).toEqual([true, true, true]);
    expect(board.rows.every((r) => r.injuryStatus === null)).toBe(true);
    expect(board.hotClaims.map((c) => [c.playerId, c.injuryStatus])).toEqual([
      ["p1", null],
      ["p3", null],
      ["p4", null],
    ]);
  });

  it("reads the settings with the service role and projects with them", async () => {
    await loadWaiverBoardCached(params(16));
    expect(clients.settingsReader).toBe(clients.admin);
    expect(vi.mocked(loadAdjustedProjections).mock.calls[0][0].pulseSettings).toEqual({
      saved: true,
    });
  });

  it("throws and caches no board when the projections read fails", async () => {
    vi.mocked(loadAdjustedProjections).mockRejectedValueOnce(new Error("read failed"));
    await expect(loadWaiverBoardCached(params(16))).rejects.toThrow("read failed");
    expect(boards()).toEqual([]);
    const board = await loadWaiverBoardCached(params(16));
    expect(board.rows).toHaveLength(160);
  });
});

describe("the waiver board and players who will not play", () => {
  it("leaves out everyone not projected to score and fills their places", async () => {
    withPlayers({
      p5: { injuryStatus: "Sus", team: null },
      p6: { injuryStatus: "Out" },
      p7: { injuryStatus: null },
      p8: { injuryStatus: "Questionable" },
    });
    Object.assign(projected[16], {
      p5: null, // Suspended, no team, no row.
      p6: { points: 0 }, // Out with a stored zero.
      p7: null, // Healthy and unprojected.
      p8: { points: 0 }, // Questionable, and the row says out.
      p9: { points: 0.04 }, // Would print as 0.0.
    });
    const board = await loadWaiverBoardCached(params(16));
    const listed = ids(board.rows);
    for (const id of ["p5", "p6", "p7", "p8", "p9"]) expect(listed.has(id)).toBe(false);
    expect(board.rows).toHaveLength(160);
    expect(listed.has("p167")).toBe(true);
    expect(listed.has("p168")).toBe(false);
    expect(board.rows.every((r) => (r.projection?.points ?? 0) > 0)).toBe(true);
  });

  it("holds the most-claimed list to the same rule", async () => {
    withPlayers({ p4: { injuryStatus: "Out" } });
    projected[16].p4 = { points: 0 };
    const board = await loadWaiverBoardCached(params(16));
    expect(board.hotClaims.map((c) => c.playerId)).toEqual(["p3"]);
  });

  it("keeps a kicker and a defense who are projected to score", async () => {
    withPlayers({ p20: { position: "K" }, p21: { position: "DEF" }, p22: { position: "DEF" } });
    projected[16].p22 = { points: 0 };
    const rows = (await loadWaiverBoardCached(params(16))).rows;
    expect(rows.find((r) => r.playerId === "p20")?.position).toBe("K");
    expect(rows.find((r) => r.playerId === "p21")?.position).toBe("DEF");
    expect(ids(rows).has("p22")).toBe(false);
  });

  it("says the projections have not landed when the week has none", async () => {
    unpublished.add(17);
    const board = await loadWaiverBoardCached(params(17));
    expect([board.emptyReason, board.rows, board.hotClaims]).toEqual(["no-projections", [], []]);
  });
});

describe("the waiver board's opponent", () => {
  const opponentOf = async (week: number, id: string) =>
    (await loadWaiverBoardCached(params(week))).rows.find((r) => r.playerId === id)?.opponent;

  it("fills a blank from the schedule, home and away, and names a bye", async () => {
    withPlayers({ p10: { team: "CHI" }, p11: { team: "SEA" }, p12: { team: null } });
    const board = await loadWaiverBoardCached(params(16));
    const row = (id: string) => board.rows.find((r) => r.playerId === id)!;
    expect(opponentText(row("p4").opponent)).toBe("vs CHI");
    expect(opponentText(row("p10").opponent)).toBe("at NYG");
    expect(opponentText(row("p11").opponent)).toBe("Bye");
    expect(opponentText(row("p12").opponent)).toBe("No team");
    expect(row("p10").reason).toContain("points at NYG");
  });

  it("names the game of an out player on a past week", async () => {
    projected[15] = { p1: { points: 0 } };
    expect(await opponentOf(15, "p1")).toEqual({ kind: "game", team: "CHI", isHome: true });
  });

  it("keeps the projection's own opponent, with a venue only when the schedule agrees", async () => {
    projected[16].p4 = { points: 5, opponent: "CHI" };
    projected[16].p5 = { points: 5, opponent: "DAL" };
    expect(await opponentOf(16, "p4")).toEqual({ kind: "game", team: "CHI", isHome: true });
    expect(await opponentOf(16, "p5")).toEqual({ kind: "game", team: "DAL", isHome: null });
  });

  it("judges a past week by the team he was on then", async () => {
    // Traded since: on CHI in week 15, on SEA (idle that week) today.
    withPlayers({ p10: { team: "SEA" }, p11: { team: null }, p12: { team: "SEA" } });
    projected[15] = { p10: null, p11: null, p12: null };
    storedTeam[15] = { p10: "CHI", p11: "DAL", p12: null };
    const rows = (await loadWaiverBoardCached(params(15))).rows;
    const row = (id: string) => rows.find((r) => r.playerId === id)!;
    expect([row("p10").team, opponentText(row("p10").opponent)]).toEqual(["CHI", "at NYG"]);
    expect([row("p11").team, opponentText(row("p11").opponent)]).toEqual(["DAL", "vs PHI"]);
    // No team stored for that week: never today's bye, never "No team".
    expect(opponentText(row("p12").opponent)).toBe("Opponent not available");
  });

  it("claims no bye from part of a slate", async () => {
    withPlayers({ p11: { team: "SEA" } });
    schedule.games = schedule.games.slice(0, 1);
    expect(await opponentOf(16, "p11")).toEqual({ kind: "unknown" });
  });

  it("says so when the schedule cannot be read, and recovers with it", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    schedule.error = { message: "down" };
    const opponent = await opponentOf(16, "p4");
    expect(opponent && opponentText(opponent)).toBe("Opponent not available");
    schedule.error = null;
    expect(await opponentOf(16, "p4")).toEqual({ kind: "game", team: "CHI", isHome: true });
    logged.mockRestore();
  });
});

describe("the waiver board's rostered window", () => {
  it.each([
    [21, 21],
    [null, null],
    // Before the column exists.
    [undefined, null],
  ])("carries a stored window of %s to the page as %s", async (stored, shown) => {
    rateWindow.days = stored;
    const board = await loadWaiverBoardCached(params(16));
    expect(board.rosterRatesWindowDays).toBe(shown);
  });
});

describe("the waiver board's failed reads", () => {
  it.each(["player_roster_rates", "player_value_trends", "player_stats"])(
    "throws and caches no board when %s cannot be read",
    async (table) => {
      failing.add(table);
      await expect(loadWaiverBoardCached(params(16))).rejects.toThrow();
      expect(boards()).toEqual([]);
      failing.clear();
      expect((await loadWaiverBoardCached(params(16))).rows).toHaveLength(160);
      expect(boards()).toHaveLength(1);
    },
  );

  it("shows a board built without the claim market or the cells, and does not keep it", async () => {
    vi.mocked(loadClaimMarketCached).mockResolvedValueOnce(null);
    expect((await loadWaiverBoardCached(params(16))).rows).toHaveLength(160);
    expect(boards()).toEqual([]);
    vi.mocked(loadPriorCellsCached).mockResolvedValueOnce([]);
    expect((await loadWaiverBoardCached(params(16))).rows).toHaveLength(160);
    expect(boards()).toEqual([]);
    await loadWaiverBoardCached(params(16));
    expect(boards()).toHaveLength(1);
  });

  it("gives a page an empty board that says the read failed", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(loadRankedUniverseCached).mockRejectedValueOnce(new Error("rankings down"));
    const page = () => loadWaiverBoardForPage({ ...params(16), season: 2026, currentWeek: 16 });
    const board = await page();
    expect([board.emptyReason, board.week, board.rows]).toEqual(["read-failed", 16, []]);
    expect(boards()).toEqual([]);
    expect((await page()).emptyReason).toBeNull();
    logged.mockRestore();
  });

  it("is refreshed by a values sync and by a projections sync", async () => {
    await loadWaiverBoardCached(params(16));
    expect(cacheTags.get(boards()[0])).toEqual([
      CACHE_TAGS.playerValues,
      CACHE_TAGS.playerProjections,
    ]);
  });
});

describe("a past week's saved board", () => {
  it("is shown in place of a rebuild, and never asked for on the live week", async () => {
    const saved = { week: 15, rows: [], savedAt: "2026-12-15T10:00:00Z" };
    savedRead.mockClear();
    savedRead.mockResolvedValueOnce({ board: saved, failed: false });
    expect(await loadWaiverBoardCached(params(15))).toBe(saved);
    expect(boards()).toHaveLength(0);
    await loadWaiverBoardCached(params(16));
    expect(savedRead).toHaveBeenCalledTimes(1);
  });

  it("marks a rebuild whose saved copy could not be read", async () => {
    savedRead.mockResolvedValueOnce({ board: null, failed: true });
    expect((await loadWaiverBoardCached(params(15))).savedCopyUnread).toBe(true);
    expect((await loadWaiverBoardCached(params(15))).savedCopyUnread).toBeUndefined();
  });
});

describe("the board built to be saved", () => {
  beforeEach(() => {
    freshMarket.mockResolvedValue(new Map([["3", market]]));
  });

  it("reads the claim market past the cache", async () => {
    vi.mocked(loadClaimMarketCached).mockClear();
    const board = await loadBoardToSave(params(16), DEFAULT_POWER_PULSE_SETTINGS);
    expect(board?.rows.length).toBeGreaterThan(0);
    expect(freshMarket).toHaveBeenCalled();
    expect(loadClaimMarketCached).not.toHaveBeenCalled();
  });

  it("is null when empty or built without its market reads", async () => {
    freshMarket.mockResolvedValueOnce(null);
    expect(await loadBoardToSave(params(16), DEFAULT_POWER_PULSE_SETTINGS)).toBeNull();
    vi.mocked(loadRankedUniverseCached).mockResolvedValue([] as never);
    expect(await loadBoardToSave(params(16), DEFAULT_POWER_PULSE_SETTINGS)).toBeNull();
  });

  it("is null when the week's schedule could not be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    schedule.error = { message: "down" };
    expect(await loadBoardToSave(params(16), DEFAULT_POWER_PULSE_SETTINGS)).toBeNull();
  });

  it("throws when the projection source cannot be counted, but the live page does not", async () => {
    engine.countFails = true;
    await expect(loadBoardToSave(params(16), DEFAULT_POWER_PULSE_SETTINGS)).rejects.toThrow(
      "coverage count failed",
    );
    expect((await loadWaiverBoardCached(params(16))).rows.length).toBeGreaterThan(0);
    engine.countFails = false;
  });

  it("builds the saved board on the source it resolved", async () => {
    await loadBoardToSave(params(16), DEFAULT_POWER_PULSE_SETTINGS);
    expect(vi.mocked(loadAdjustedProjections).mock.lastCall?.[0]).toMatchObject({
      projectionSource: "sleeper",
    });
  });

  it("throws on a failed read, so no empty board is kept", async () => {
    failing.add("player_roster_rates");
    await expect(loadBoardToSave(params(16), DEFAULT_POWER_PULSE_SETTINGS)).rejects.toThrow();
  });
});
