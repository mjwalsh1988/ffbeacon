/**
 * Both profile tabs must hand the season clock and the finished games to the
 * projection roll-up. The tabs are async server components, so each is called
 * and the props it built are read off the element tree without rendering it.
 */
import { isValidElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const row = (week: number) => ({
  season: 2026,
  week,
  opponent: "HOU",
  team: "PHI",
  ppr: 10,
  half_ppr: 10,
  std: 10,
  stats: null,
  played: false,
});

const state = vi.hoisted(() => ({
  clock: { season: 2026, currentWeek: 16, gradedSeason: 2026 },
  weekly: [] as object[],
}));

vi.mock("@/lib/player-profile-cache", () => ({
  loadWeeklyProjectionsCached: async () => ({
    season: 2026,
    rows: [row(15), row(16), row(17)],
    seasonStarted: false,
  }),
  resolveProfileProjectionSourceCached: async () => "sleeper",
  loadPositionalFinishesCached: async () => [],
  loadWeeklyStatsCached: async () => state.weekly,
  loadProjectionsMapCached: async () => new Map(),
  loadValueSeriesCached: async () => ({ points: [], windowed: false }),
  loadTrendsCached: async () => null,
  loadLatestValueCached: async () => null,
  loadDepthChartCached: async () => null,
  loadLatestArticleCached: async () => null,
  findPlayerTradesCached: async () => [],
}));
vi.mock("@/lib/start-sit/clock", () => ({ resolveSeasonClock: async () => state.clock }));
vi.mock("@/lib/season-schedule", async (original) => ({
  ...(await original<object>()),
  // Week 16 is the Thursday game, 8:15 PM Eastern on Dec 24.
  loadSeasonScheduleCached: async () => ({
    kickoffs: { "16|PHI": "2026-12-25T01:15:00Z" },
    weeksCovered: [16],
  }),
}));
vi.mock("@/lib/sleeper", async (original) => ({
  ...(await original<object>()),
  getNflState: async () => null,
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/supabase/server", () => {
  const query: Record<string, unknown> = {};
  for (const name of ["select", "eq", "is", "order", "limit"]) query[name] = () => query;
  query.maybeSingle = async () => ({ data: null });
  const client = { from: () => query };
  return { createClient: async () => client, createCachedReadClient: () => client };
});
vi.mock("@/lib/market-signals/settings", () => ({
  loadMarketSignalSettings: async () => ({ windowDays: 30, minPoints: 5 }),
}));
vi.mock("@/lib/market-signals/read", () => ({
  loadPlayerSignal: async () => null,
  loadSignalChanges: async () => [],
}));
vi.mock("@/lib/player-trade-pick-outcomes", () => ({
  loadPlayerTradePickOutcomes: async () => new Map(),
}));

const { StatsTab } = await import("./stats-tab");
const { OverviewTab } = await import("./overview-tab");
const { WeeklyProjections } = await import("./weekly-projections");
const { OverviewSidebar } = await import("./overview-sidebar");
const { WeeklyStats } = await import("./weekly-stats");
const { OverviewGameLog } = await import("./overview-game-log");
const { GameLogTable } = await import("./game-log-table");

type Props = Record<string, unknown>;

function find(node: ReactNode, type: unknown): Props | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, type);
      if (hit) return hit;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const props = node.props as Props;
  if (node.type === type) return props;
  return find(props.children as ReactNode, type);
}

const player = {
  id: "p1",
  full_name: "Test Back",
  first_name: "Test",
  last_name: "Back",
  position: "RB",
  team: "PHI",
} as never;

const context = { scoringKey: "pts_ppr", tePremiumBonus: 0, registry: [] } as never;

const statsCard = async () =>
  find(
    await StatsTab({ player, scoringKey: "pts_ppr", scoringLabel: "PPR" }),
    WeeklyProjections,
  );

const sidebarSummary = async () =>
  find(
    await OverviewTab({ player, sleeperId: null, context, finishesLast3: [] }),
    OverviewSidebar,
  )?.projectionSummary as { upcomingWeeks: number; nextGame: { week: number } | null };

beforeEach(() => {
  state.clock = { season: 2026, currentWeek: 16, gradedSeason: 2026 };
  state.weekly = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  // Friday: week 15 is over, and so is Thursday's week 16 game.
  vi.setSystemTime(new Date("2026-12-25T18:00:00Z"));
});

afterEach(() => vi.useRealTimers());

describe("profile tabs and finished weeks", () => {
  it("statistics drops the past week and the finished game", async () => {
    const card = await statsCard();
    expect((card?.cards as { week: number }[]).map((c) => c.week)).toEqual([17]);
    expect(card?.upcomingWeeks).toBe(1);
  });

  it("overview does the same", async () => {
    const summary = await sidebarSummary();
    expect(summary.nextGame?.week).toBe(17);
    expect(summary.upcomingWeeks).toBe(1);
  });

  it("marks the season over only after week 18", async () => {
    expect((await statsCard())?.seasonOver).toBe(false);
    state.clock = { season: 2026, currentWeek: 19, gradedSeason: 2026 };
    expect((await statsCard())?.seasonOver).toBe(true);
  });

  it("an earlier season gets no statistics card and no upcoming week", async () => {
    state.clock = { season: 2027, currentWeek: 1, gradedSeason: 2026 };
    expect(await statsCard()).toBeNull();
    expect((await sidebarSummary()).upcomingWeeks).toBe(0);
  });
});

/** Every named header in the tree, as [visible text, full name]. */
function namedHeaders(node: ReactNode): [unknown, unknown][] {
  if (Array.isArray(node)) return node.flatMap(namedHeaders);
  if (!isValidElement(node)) return [];
  const props = node.props as Props;
  if (node.type === "th" && props["aria-label"]) return [[props.children, props["aria-label"]]];
  return namedHeaders(props.children as ReactNode);
}

describe("career table headers", () => {
  it("names the games and points per game columns", async () => {
    state.weekly = [{ season: 2025, week: 1, gp: 1 }];
    const headers = namedHeaders(
      await StatsTab({ player, scoringKey: "pts_ppr", scoringLabel: "PPR" }),
    );
    expect(headers).toContainEqual(["G", "Games played"]);
    expect(headers).toContainEqual(["PPR/G", "PPR points per game"]);
    expect(headers).toContainEqual(["Car", "Carries"]);
  });
});

describe("profile tabs and the game log's notes", () => {
  const played = [{ season: 2026, week: 1, gp: 1, team: "DAL", opponent: "NYG" }];
  const note = "Now listed with PHI. The last stats on record with DAL are from Week 1.";

  it("statistics passes the notes and the schedule state", async () => {
    state.weekly = played;
    const log = find(
      await StatsTab({ player, scoringKey: "pts_ppr", scoringLabel: "PPR" }),
      WeeklyStats,
    );
    expect(log?.teamNotesBySeason).toEqual({ 2026: [note] });
    expect(log?.scheduleFailedSeason).toBeNull();
  });

  it("overview passes them too", async () => {
    state.weekly = played;
    const log = find(
      await OverviewGameLog({
        player,
        playerName: "Test Back",
        scoringKey: "pts_ppr",
        scoringLabel: "PPR",
        tePremiumBonus: 0,
        projections: { season: 2026, rows: [row(17)], seasonStarted: true },
      }),
      GameLogTable,
    );
    expect(log?.teamNotes).toEqual([note]);
    expect(log?.scheduleFailed).toBe(false);
  });
});
