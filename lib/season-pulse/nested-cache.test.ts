import { AsyncLocalStorage } from "node:async_hooks";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * unstable_cache here behaves as Next's does: a cached reader called inside
 * another one skips its lookup and always runs (audit 1037).
 */
const state = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  memos: [] as Map<string, unknown>[],
  weekReads: [] as number[],
  projectionReads: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: (fn: (...args: unknown[]) => unknown) => {
    const memo = new Map<string, unknown>();
    state.memos.push(memo);
    return (...args: unknown[]) => {
      const key = JSON.stringify(args);
      if (!memo.has(key)) memo.set(key, fn(...args));
      return memo.get(key);
    };
  },
}));
vi.mock("next/cache", () => {
  const inside = new AsyncLocalStorage<true>();
  return {
    unstable_cache: (read: () => Promise<unknown>, keys: string[]) => async () => {
      const key = keys.join("|");
      if (!inside.getStore() && state.store.has(key)) return state.store.get(key);
      const value = await inside.run(true, read);
      state.store.set(key, value);
      return value;
    },
  };
});
vi.mock("@/lib/projections/read", () => ({
  loadAdjustedProjections: async ({ playerIds }: { playerIds: string[] }) => {
    state.projectionReads += 1;
    const byWeek = new Map([1, 2, 3].map((week) => [week, { rawPoints: 10, points: 10 }]));
    return { source: "sleeper", byPlayer: new Map(playerIds.map((id) => [id, { byWeek }])) };
  },
}));
vi.mock("@/lib/supabase/server", () => {
  const from = (table: string) => {
    let week = 0;
    const query = {
      select: () => query,
      eq: (column: string, value: number) => {
        if (column === "week") week = value;
        return query;
      },
      gt: () => query,
      order: () => query,
      in: () =>
        table === "players"
          ? Promise.resolve({
              data: [{ id: "wr1", slug: "wr1", full_name: "Player One", position: "WR", team: "BUF", external_ids: {} }],
              error: null,
            })
          : query,
      range: () => {
        state.weekReads.push(week);
        const row = { id: `r${week}`, player_id: "wr1", week, pts_ppr: 12, opponent: "NE", team: "BUF", players: { position: "WR" } };
        return Promise.resolve({ data: [row], error: null });
      },
    };
    return query;
  };
  return { createAdminClient: () => ({ from }), createCachedReadClient: () => ({ from }), createClient: () => ({ from }) };
});

import { scoringFor } from "./board";
import { loadProjectionReport, loadSeasonBoard, loadWeekReport, type SeasonPulseContext } from "./data";

const context: SeasonPulseContext = {
  season: 2026,
  currentWeek: 3,
  throughWeek: 3,
  lastCompletedWeek: 2,
  scoring: scoringFor({ scoring_type: "ppr", te_premium_bonus: null }),
  formatName: "PPR",
  projectionSource: "sleeper",
  projectionKey: "sleeper|sleeper",
};

/** What one request has remembered is gone in the next; stored entries are not. */
function nextRequest() {
  for (const memo of state.memos) memo.clear();
  state.weekReads = [];
  state.projectionReads = 0;
}

function expire(name: string) {
  for (const key of [...state.store.keys()]) if (key.startsWith(name)) state.store.delete(key);
}

beforeEach(() => {
  state.store.clear();
  nextRequest();
});

describe("season stat reads", () => {
  it("reads each week once when a whole page is rebuilt together", async () => {
    const [board, week, report] = await Promise.all([
      loadSeasonBoard(context),
      loadWeekReport(context, 2),
      loadProjectionReport(context),
    ]);
    expect(board?.players[0]).toMatchObject({ games: 3, total: 36 });
    expect(week).not.toBeNull();
    expect(report).not.toBeNull();
    expect(state.weekReads.sort()).toEqual([1, 2, 3]);
  });

  it("does not read the season's stats again when only the projections expire", async () => {
    await loadWeekReport(context, 2);
    nextRequest();
    expire("season-pulse-projections");
    expect(await loadWeekReport(context, 2)).not.toBeNull();
    expect(state.projectionReads).toBeGreaterThan(0);
    expect(state.weekReads).toEqual([]);
  });

  it("answers a second visitor from the stored entries", async () => {
    await loadWeekReport(context, 2);
    nextRequest();
    await loadWeekReport(context, 1);
    expect(state.weekReads).toEqual([]);
    expect(state.projectionReads).toBe(0);
  });

  it("reads the season again after the nightly sync clears it", async () => {
    await loadSeasonBoard(context);
    nextRequest();
    state.store.clear();
    await loadSeasonBoard(context);
    expect(state.weekReads.sort()).toEqual([1, 2, 3]);
  });
});
