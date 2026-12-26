/**
 * A failed read is never an empty answer on the player profile: each loader
 * throws, so its cached wrapper stores nothing (audit 68 and 312).
 */
import { describe, expect, it, vi } from "vitest";
import {
  isInvalidSlugError,
  loadDepthChart,
  loadLatestArticle,
  loadLatestValue,
  loadPlayerAndContext,
  loadPositionalFinishes,
  loadProjectionsMap,
  loadTrends,
  loadValueSeries,
  loadWeeklyProjections,
  loadWeeklyStats,
} from "./player-profile";
import { buildDefenderWeeks, loadDefenderProfile } from "./player-profile/defender";

vi.mock("@/lib/preferences", () => ({
  resolveFormatSlug: async () => ({ slug: "redraft-ppr" }),
  resolveSourceSlug: async () => ({ slug: "s" }),
}));
vi.mock("@/lib/source", async (original) => ({
  ...(await original<object>()),
  getActiveFormats: async () => [],
  getAvailableSources: async () => [],
}));

type Answer = { data: unknown; error: { message: string } | null };

/** Every query on `table` answers `answers[table]`, or empty. */
function client(answers: Record<string, Answer>) {
  return {
    from: (table: string) => {
      const answer = answers[table] ?? { data: null, error: null };
      const query: unknown = new Proxy(
        {},
        {
          get: (_t, key) =>
            key === "then"
              ? (resolve: (a: Answer) => unknown) => resolve(answer)
              : () => query,
        },
      );
      return query;
    },
  } as never;
}

const down: Answer = { data: null, error: { message: "timeout" } };

describe("player profile loaders", () => {
  const player = { slug: "a-1", team: "DET", position: "WR" };

  it.each([
    ["finishes", "player_positional_finishes", (c: never) => loadPositionalFinishes(c, "p")],
    ["value series", "player_value_history", (c: never) => loadValueSeries(c, "p", "f", "s")],
    ["trends", "player_value_trends", (c: never) => loadTrends(c, "p", "f", "s")],
    ["latest value", "player_value_history", (c: never) => loadLatestValue(c, "p", "f", "s")],
    ["weekly stats", "player_stats", (c: never) => loadWeeklyStats(c, "p")],
    ["projections", "player_weekly_projections", (c: never) => loadWeeklyProjections(c, "p", "s")],
    ["past projections", "player_weekly_projections", (c: never) => loadProjectionsMap(c, "p")],
    ["depth chart", "players", (c: never) => loadDepthChart(c, player)],
    ["headline", "relay_players", (c: never) => loadLatestArticle(c, "p")],
  ])("%s: a failed read throws", async (_name, table, run) => {
    await expect(run(client({ [table]: down }))).rejects.toThrow("timeout");
    await expect(run(client({}))).resolves.toBeDefined();
  });

  it("throws when only the played-weeks read fails", async () => {
    const c = client({
      player_weekly_projections: { data: [{ season: 2026, week: 1 }], error: null },
      player_stats: down,
    });
    await expect(loadWeeklyProjections(c, "p", "s")).rejects.toThrow("played weeks");
  });
});

describe("loadDefenderProfile", () => {
  it.each([
    "player_stats",
    "player_weekly_projections",
    "player_idp_seasons",
    "player_positional_finishes",
    "player_projection_accuracy",
  ])("throws when %s cannot be read, so no week reads Did not play", async (table) => {
    await expect(
      loadDefenderProfile(client({ [table]: down }), { id: "p", team: null }, {
        season: 2026,
        projectionSource: "s",
      }),
    ).rejects.toThrow("timeout");
  });

  it("marks a result whose team slate failed, so it is not cached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let calls = 0;
    const base = client({}) as unknown as { from: (t: string) => unknown };
    const failing = client({ player_weekly_projections: down }) as unknown as typeof base;
    const c = {
      // The first projections read is his own; the second is the team slate.
      from: (table: string) =>
        table === "player_weekly_projections" && ++calls === 2 ? failing.from(table) : base.from(table),
    } as never;
    const data = await loadDefenderProfile(c, { id: "p", team: "DET" }, {
      season: 2026,
      projectionSource: "s",
    });
    expect(data.slateUnavailable).toBe(true);
  });
});

describe("a failed team slate", () => {
  const stat = (week: number) => ({
    week,
    opponent: "GB",
    snaps: 50,
    teamSnaps: 60,
    snapPct: 0.8,
    line: {},
  });

  it("does not call a past week with no row a missed game", () => {
    const weeks = buildDefenderWeeks({
      stats: [1, 2, 3, 4, 5, 6, 8, 9, 10].map(stat),
      projections: [],
      teamWeeks: new Map(),
      slateWeeks: new Set(),
      lastPlayedWeek: 10,
      slateUnknown: true,
    });
    expect(weeks[6].status).toBe("unchecked");
    expect(weeks[10].status).toBe("upcoming");
  });
});

describe("a slug the database rejects", () => {
  const rejected: Answer = { data: null, error: { code: "22021", message: "bad text" } as never };

  it("is a plain miss for the loader", async () => {
    await expect(
      loadPlayerAndContext(client({ players: rejected }), "a%00", {}),
    ).resolves.toBeNull();
  });
});

describe("isInvalidSlugError", () => {
  it("is a miss only for text the database rejects", () => {
    expect(isInvalidSlugError({ code: "22021" })).toBe(true);
    expect(isInvalidSlugError({ code: "57014" })).toBe(false);
    expect(isInvalidSlugError({})).toBe(false);
  });
});
