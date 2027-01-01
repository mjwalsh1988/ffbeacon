import { describe, expect, it, vi } from "vitest";
import {
  boardCacheKey,
  loadLeaderboardView,
  mapRows,
  queryBoardPage,
  queryBoardRows,
  type Board,
} from "./leaderboards";
import type { LongShotSettings } from "./types";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const roleRead = vi.hoisted(() => ({ failing: false }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({
        in: () => {
          if (table !== "user_roles") return { eq: async () => ({ data: [], error: null }) };
          const role = {
            slug: "mods",
            name: "Moderators",
            badge_style: "tag_lamp",
            badge_label: "Mod",
            sort_order: 1,
            role_permissions: [{ permission_key: "members.show_badge" }],
          };
          return Promise.resolve(
            roleRead.failing
              ? { data: null, error: { message: "down" } }
              : { data: [{ user_id: "me", roles: role }], error: null },
          );
        },
      }),
    }),
  }),
}));

/** A recording query builder: captures order and filters, returns no rows. */
function recorder() {
  const log: Array<{ table: string; ops: Array<[string, unknown[]]> }> = [];
  const admin = {
    from(table: string) {
      const entry = { table, ops: [] as Array<[string, unknown[]]> };
      log.push(entry);
      const api: Record<string, unknown> = {
        then: (resolve: (v: unknown) => unknown) => Promise.resolve(resolve({ data: [], error: null })),
      };
      for (const op of ["select", "eq", "gt", "order", "not", "range"]) {
        api[op] = (...args: unknown[]) => {
          entry.ops.push([op, args]);
          return api;
        };
      }
      return api;
    },
  } as never;
  return { admin, log };
}

const orders = (ops: Array<[string, unknown[]]>) => ops.filter(([op]) => op === "order").map(([, a]) => a[0]);

describe("queryBoardRows ordering", () => {
  it("orders each board by its documented tie-breaks", async () => {
    const expected: Record<Board, string[]> = {
      daily: ["total_points", "completed_at", "id"],
      all_time: ["total_points", "days_played", "first_completed_at", "user_id"],
      streak: ["current_streak", "best_streak", "first_completed_at", "user_id"],
    };
    for (const board of Object.keys(expected) as Board[]) {
      const { admin, log } = recorder();
      await queryBoardRows(admin, board, 1, "2026-11-08", []);
      expect(orders(log[0].ops)).toEqual(expected[board]);
    }
  });

  it("applies the exclusion set as a not-in filter", async () => {
    const { admin, log } = recorder();
    await queryBoardRows(admin, "daily", 2, "2026-11-08", ["a", "b"]);
    expect(log[0].ops).toContainEqual(["not", ["user_id", "in", "(a,b)"]]);
    expect(log[0].ops).toContainEqual(["range", [25, 49]]);
  });

  it("reads Hurry-Up completions only on the daily board", async () => {
    const { admin, log } = recorder();
    await queryBoardRows(admin, "daily", 1, "2026-11-08", []);
    expect(log[0].ops).toContainEqual(["eq", ["mode", "hurry_up"]]);
    expect(log[0].ops).toContainEqual(["eq", ["status", "completed"]]);
  });
});

describe("mapRows", () => {
  const identities = new Map([
    ["u1", { displayName: "Ann", avatarUrl: null }],
    ["u2", { displayName: "Bo", avatarUrl: "https://x/a.png" }],
  ]);
  const rows = mapRows(
    [
      { user_id: "u1", figure: 300, secondary: 0 },
      { user_id: "u2", figure: 250, secondary: 15 },
    ],
    [26, 27],
    "u1",
    identities,
    new Map(),
  );

  it("carries the ranks it is given and marks the reader", () => {
    expect(rows.map((r) => r.rank)).toEqual([26, 27]);
    expect(rows[0].isYou).toBe(true);
  });


  it("never carries a raw user id", () => {
    expect(JSON.stringify(rows)).not.toMatch(/u1|u2/);
  });
});

describe("queryBoardPage ranks", () => {
  const adminWith = (figures: number[], better = 0) => {
    const row = (figure: number, i: number) => ({
      user_id: `u${i}`,
      total_points: figure,
      bonus_points: 0,
      days_played: 1,
      current_streak: figure,
      best_streak: figure,
    });
    return {
      from: () => {
        const api: Record<string, unknown> = {
          range: async () => ({ data: figures.map(row), error: null }),
          then: (resolve: (v: unknown) => unknown) => Promise.resolve({ count: better, error: null }).then(resolve),
        };
        for (const op of ["select", "eq", "gt", "order", "not"]) api[op] = () => api;
        return api;
      },
    } as never;
  };
  const ranks = async (board: Board, page: number, figures: number[], better?: number) =>
    (await queryBoardPage(adminWith(figures, better), board, page, "2026-11-08", [])).ranks;

  it("gives tied rows one number on the all time and streak boards", async () => {
    expect(await ranks("all_time", 1, [90, 90, 90, 10])).toEqual([1, 1, 1, 4]);
    expect(await ranks("streak", 1, [3, 2, 2])).toEqual([1, 2, 2]);
  });

  it("keeps the rank of a tie that started on the page before", async () => {
    expect(await ranks("all_time", 2, [90, 10], 19)).toEqual([20, 27]);
  });

  it("numbers the daily board in order, since finish time already splits its ties", async () => {
    expect(await ranks("daily", 2, [90, 90])).toEqual([26, 27]);
  });
});

describe("loadLeaderboardView member badges", () => {
  const admin = () => {
    const row = {
      user_id: "me",
      total_points: 300,
      bonus_points: 0,
      completed_at: "2026-11-08T10:00:00.000Z",
    };
    return {
      from: (table: string) => {
        const data = table === "long_shot_attempts" ? [row] : [];
        const api: Record<string, unknown> = {
          range: async () => ({ data, error: null }),
          maybeSingle: async () => ({ data: data[0] ?? null, error: null }),
          then: (resolve: (v: unknown) => unknown) =>
            Promise.resolve({ data, count: 0, error: null }).then(resolve),
        };
        for (const op of ["select", "eq", "gt", "lt", "in", "not", "or", "order"]) api[op] = () => api;
        return api;
      },
      auth: { admin: { getUserById: async () => ({ data: { user: null }, error: null }) } },
    } as never;
  };
  const load = () =>
    loadLeaderboardView(
      admin(),
      { leaderboards: { hide_admin_users: false } } as LongShotSettings,
      "daily",
      1,
      "2026-11-08",
      "2026-11-08",
      "me",
    );

  it("puts the badge on the listed row and the your-rank row", async () => {
    roleRead.failing = false;
    const view = await load();
    const badge = { style: "tag_lamp", label: "Mod" };
    expect(view.rows[0].badge).toEqual(badge);
    expect(view.yourRank?.badge).toEqual(badge);
  });

  it("still loads the board, without badges, when the roles cannot be read", async () => {
    roleRead.failing = true;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const view = await load();
    expect(view.rows).toHaveLength(1);
    expect(view.rows[0].badge).toBeNull();
    expect(view.yourRank?.badge).toBeNull();
    errorSpy.mockRestore();
  });
});

describe("boardCacheKey", () => {
  it("keys the daily board on the requested date and the others on today", () => {
    expect(boardCacheKey("daily", "2026-11-07", "2026-11-08")).toContain("2026-11-07");
    expect(boardCacheKey("all_time", "2026-11-07", "2026-11-08")).toContain("2026-11-08");
  });
});
