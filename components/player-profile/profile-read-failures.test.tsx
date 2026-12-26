/**
 * A section whose read failed says so and the rest of the profile still renders.
 * The tabs are async server components, so each is called and its element tree
 * is read without rendering it.
 */
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ down: new Set<string>() }));

function read<T>(name: string, value: T): Promise<T> {
  return state.down.has(name) ? Promise.reject(new Error("timeout")) : Promise.resolve(value);
}

vi.mock("@/lib/player-profile-cache", () => ({
  loadWeeklyProjectionsCached: () => read("projections", { season: null, rows: [], seasonStarted: false }),
  resolveProfileProjectionSourceCached: async () => "sleeper",
  loadPositionalFinishesCached: () => read("finishes", []),
  loadWeeklyStatsCached: () => read("stats", []),
  loadProjectionsMapCached: () => read("past", new Map()),
  loadValueSeriesCached: () => read("series", { points: [], windowed: false }),
  loadTrendsCached: () => read("trends", null),
  loadLatestValueCached: () => read("value", null),
  loadDepthChartCached: () => read("depth", null),
  loadLatestArticleCached: () => read("article", null),
  findPlayerTradesCached: async () => [],
}));
vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: async () => ({ season: 2026, currentWeek: 16, gradedSeason: 2026 }),
}));
vi.mock("@/lib/season-schedule", async (original) => ({
  ...(await original<object>()),
  loadSeasonScheduleCached: async () => ({ kickoffs: {}, weeksCovered: [] }),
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
const { OverviewGameLog } = await import("./overview-game-log");
const { OverviewSidebar } = await import("./overview-sidebar");
const { LoadFailed } = await import("./load-failed");
const { QuickNews } = await import("./quick-news");
const { Panel } = await import("@/components/dashboard-panel");

type Props = Record<string, unknown>;

function all(node: ReactNode, type: unknown): Props[] {
  if (Array.isArray(node)) return node.flatMap((child) => all(child, type));
  if (!isValidElement(node)) return [];
  const props = node.props as Props;
  return [
    ...(node.type === type ? [props] : []),
    ...all(props.children as ReactNode, type),
  ];
}

const player = {
  id: "p1",
  slug: "test-back",
  full_name: "Test Back",
  first_name: "Test",
  last_name: "Back",
  position: "RB",
  team: "PHI",
} as never;
const context = {
  scoringKey: "pts_ppr",
  tePremiumBonus: 0,
  formatConfigId: "f",
  registry: [{}],
} as never;

const overview = () => OverviewTab({ player, sleeperId: null, context, finishesLast3: null });
const stats = () => StatsTab({ player, scoringKey: "pts_ppr", scoringLabel: "PPR" });
const said = (tree: ReactNode) => all(tree, LoadFailed).map((p) => p.what);

beforeEach(() => {
  state.down = new Set();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("overview with failed reads", () => {
  it("says the headline and depth chart could not be loaded, not that there are none", async () => {
    state.down = new Set(["article", "depth"]);
    const tree = await overview();
    expect(said(tree)).toEqual(["The depth chart"]);
    const [news] = all(tree, QuickNews);
    expect(news).toMatchObject({ loadFailed: true });
    const inside = QuickNews(news as never);
    expect(said(inside)).toEqual(["The latest headline"]);
    expect(renderToStaticMarkup(inside)).toContain("Latest headline");
    expect(renderToStaticMarkup(inside)).not.toContain("No recent headlines");
  });

  it("tells the sidebar about the value, projection and finish failures", async () => {
    state.down = new Set(["value", "projections"]);
    const [sidebar] = all(await overview(), OverviewSidebar);
    expect(sidebar).toMatchObject({ valueFailed: true, projectionsFailed: true, finishes: null });
    const inside = OverviewSidebar(sidebar as never);
    expect(said(inside)).toEqual(["The value trend", "Projections"]);
  });

  it("keeps the depth chart heading over its sentence", async () => {
    state.down = new Set(["depth"]);
    expect(all(await overview(), Panel).map((p) => p.title)).toContain("Depth chart");
  });

  it("never says No value when there is no format or source to read", async () => {
    const tree = await OverviewTab({
      player,
      sleeperId: null,
      context: { scoringKey: "pts_ppr", formatConfigId: null, registry: [] } as never,
      finishesLast3: [],
    });
    expect(all(tree, OverviewSidebar)[0]).toMatchObject({ valueFailed: true });
  });

  it("claims nothing failed when every read answers", async () => {
    const tree = await overview();
    expect(said(tree)).toEqual([]);
    expect(all(tree, OverviewSidebar)[0]).toMatchObject({ valueFailed: false });
  });

  it("game log says so when the stats or past projections are unread", async () => {
    const base = {
      player,
      playerName: "Test Back",
      scoringKey: "pts_ppr" as const,
      scoringLabel: "PPR",
      tePremiumBonus: 0,
      projections: { season: null, rows: [], seasonStarted: false },
    };
    for (const name of ["stats", "past"]) {
      state.down = new Set([name]);
      expect(said(await OverviewGameLog(base))).toEqual(["The game log"]);
    }
    state.down = new Set();
    expect(said(await OverviewGameLog({ ...base, projections: null }))).toEqual(["The game log"]);
  });
});

describe("statistics with failed reads", () => {
  it("says the stat tables and projections could not be loaded", async () => {
    state.down = new Set(["stats"]);
    // No projections on file, so no card to speak for.
    expect(said(await stats())).toEqual(["Career totals", "Weekly stats"]);
    state.down = new Set(["projections"]);
    expect(said(await stats())).toEqual(["Weekly projections"]);
  });

  it("claims nothing failed when every read answers", async () => {
    expect(said(await stats())).toEqual([]);
  });
});
