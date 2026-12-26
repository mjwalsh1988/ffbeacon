import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  answer: { data: null as unknown, error: null as { message: string } | null },
  cached: new Map<string, unknown>(),
}));

// Like the real one: a resolved value is kept, a throw is not.
vi.mock("next/cache", () => ({
  unstable_cache:
    (load: () => Promise<unknown>, keys: string[]) => async () => {
      const key = keys.join("|");
      if (db.cached.has(key)) return db.cached.get(key);
      const value = await load();
      db.cached.set(key, value);
      return value;
    },
}));

vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => {
    const query = {
      select: () => query,
      eq: () => query,
      not: async () => db.answer,
    };
    return { from: () => query };
  },
}));

import { loadSeasonScheduleCached } from "./season-schedule";

describe("loadSeasonScheduleCached", () => {
  beforeEach(() => {
    db.cached.clear();
  });

  it("answers a failed read with an empty schedule and does not cache it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.answer = { data: null, error: { message: "timeout" } };
    expect(await loadSeasonScheduleCached(2026)).toEqual({
      kickoffs: {},
      weeksCovered: [],
      failed: true,
    });
    expect(db.cached.size).toBe(0);
    expect(log).toHaveBeenCalled();
    log.mockRestore();

    db.answer = {
      data: [
        {
          week: 1,
          home_team: "KC",
          away_team: "BUF",
          kickoff_at: "2026-09-11T00:20:00Z",
        },
      ],
      error: null,
    };
    expect(await loadSeasonScheduleCached(2026)).toEqual({
      kickoffs: {
        "1|KC": "2026-09-11T00:20:00Z",
        "1|BUF": "2026-09-11T00:20:00Z",
      },
      opponents: { "1|KC": "BUF", "1|BUF": "KC" },
      weeksCovered: [1],
    });
    expect(db.cached.size).toBe(1);
  });
});
