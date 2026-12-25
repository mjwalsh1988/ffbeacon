import { describe, it, expect, vi } from "vitest";

const state = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (read: () => unknown) => read }));
vi.mock("@/lib/supabase/server", () => {
  const query = {
    select: () => query,
    eq: () => query,
    gt: () => query,
    in: () => query,
    order: () => query,
    range: (from: number, to: number) => Promise.resolve({ data: state.rows.slice(from, to + 1), error: null }),
  };
  return { createAdminClient: () => ({}), createCachedReadClient: () => ({ from: () => query }) };
});

import { buildSeasonBoard, scoringFor } from "./board";
import { loadWeekRowsCached } from "./load";

function stored(week: number, points: number | null) {
  return {
    id: `row-${week}`,
    player_id: "wr1",
    week,
    pts_ppr: points,
    pts_half_ppr: points,
    pts_std: points,
    opponent: "NE",
    team: "BUF",
    snap_pct: null,
    players: { position: "WR" },
  };
}

describe("loadWeekRowsCached", () => {
  it("counts a played game with blank points as a game worth zero", async () => {
    state.rows = [stored(1, null)];
    const blank = await loadWeekRowsCached(2026, 1);
    expect(blank[0]).toMatchObject({ ppr: 0, half: 0, std: 0 });

    state.rows = [stored(2, 20)];
    const scored = await loadWeekRowsCached(2026, 2);

    const board = buildSeasonBoard({
      season: 2026,
      throughWeek: 2,
      lastCompletedWeek: 2,
      scoring: scoringFor({ scoring_type: "ppr", te_premium_bonus: null }),
      rows: [...blank, ...scored],
      players: new Map([
        ["wr1", { id: "wr1", slug: "wr1", name: "Player wr1", position: "WR", team: "BUF", sleeperId: null }],
      ]),
      computedAt: "2026-10-03T00:00:00.000Z",
    });
    expect(board.players[0]).toMatchObject({ games: 2, total: 20, perGame: 10, worst: 0, weeks: [0, 20] });
  });
});
