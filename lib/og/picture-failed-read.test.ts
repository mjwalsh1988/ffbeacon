/**
 * A picture built on a failed read is never stored. A read that answered with
 * nothing is a real answer and keeps its cache.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  /** The table whose read fails, or "" for none. */
  broken: "",
  /** Whether the format and source lists can be read. */
  listsUnread: false,
  drawn: "",
  /** What a table answers with when it can be read. */
  rows: {} as Record<string, unknown>,
  /** The week the leaderboards view was built for; undefined is no view. */
  viewWeek: undefined as number | null | undefined,
  /** The Game Plan is part of Beacon Plus. */
  premium: false,
}));

vi.mock("@/lib/og/picture-request", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/og/picture-request")>()),
  refuseOverPictureLimit: async () => null,
}));
vi.mock("@/lib/supabase/server", () => {
  const client = () => ({
    from: (table: string) => {
      const result =
        table === state.broken
          ? { data: null, error: { message: "down" } }
          : { data: state.rows[table] ?? null, error: null };
      const chain: Record<string, unknown> = {
        maybeSingle: () => chain,
        overrideTypes: () => chain,
        then: (resolve: (value: unknown) => unknown) => resolve(result),
      };
      for (const name of ["select", "eq", "is", "not", "ilike", "order", "limit"]) chain[name] = () => chain;
      return chain;
    },
  });
  return { createAdminClient: client, createCachedReadClient: client };
});
vi.mock("@/lib/source", async (importOriginal) => {
  const read = <T,>(rows: T) => async () => {
    if (state.listsUnread) throw new Error("down");
    return rows;
  };
  return {
    ...(await importOriginal<typeof import("@/lib/source")>()),
    getActiveFormatsStrict: read([{ id: "f1", slug: "redraft-ppr" }]),
    getAvailableSourcesStrict: read([
      { slug: "ffbeacon", is_default: true, priority: 1, supported_format_slugs: null, data_type: ["rankings"] },
    ]),
  };
});
vi.mock("@/lib/og/headline-card", () => ({
  renderHeadlineCard: (card: unknown, cache = "kept") => {
    state.drawn = JSON.stringify(card);
    return new Response("img", { headers: { "cache-control": cache } });
  },
}));
// The stored view each league card draws from, which throws on a failed read.
const view = vi.hoisted(() => async () => {
  if (state.broken === "view") throw new Error("down");
  return null;
});
vi.mock("@/lib/league-manager-ledger-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/league-manager-ledger-data")>()),
  loadManagerLedgerView: view,
}));
vi.mock("@/lib/league-power-pulse-data", () => ({ loadPowerPulseView: view }));
vi.mock("@/lib/league-leaderboards/load", () => ({
  loadLeaderboardsCached: async () => {
    await view();
    return state.viewWeek === undefined
      ? null
      : { week: state.viewWeek, settledWeeks: [1], boards: { all: [{}] }, teams: {} };
  },
  isWeekSettled: async () => true,
}));
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async () => ({ coverage: "exact", sourceSlug: "ffbeacon", formatConfigId: "f1" }),
}));
vi.mock("@/lib/membership/game-plan-gate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/membership/game-plan-gate")>()),
  loadGamePlanPaywall: async () => ({ premium: state.premium, startsAt: new Date(0) }),
}));
// The other fallbacks are drawn by ImageResponse itself.
vi.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(_element: unknown, options: { status?: number; headers?: Record<string, string> } = {}) {
      super("img", { status: options.status ?? 200, headers: options.headers });
    }
  },
}));

import { GET as brief } from "@/app/api/og/brief/[slug]/route";
import { GET as player } from "@/app/api/og/player/[slug]/route";
import { GET as rankings } from "@/app/api/og/rankings/[format]/route";
import { GET as signalCheck } from "@/app/api/og/signal-check/[shareId]/route";
import { GET as managerPulse } from "@/app/api/og/manager-pulse/[handle]/route";
import { GET as war } from "@/app/api/og/war/[league_id]/route";
import { GET as blueprint } from "@/app/api/og/blueprint/[league_id]/[roster_id]/route";
import { GET as decisions } from "@/app/api/og/decisions/[league_id]/route";
import { GET as powerPulse } from "@/app/api/og/power-pulse/[league_id]/route";
import { GET as leaderboards } from "@/app/api/og/leaderboards/[league_id]/route";
import { GET as board } from "@/app/api/og/leaderboards/[league_id]/[board]/route";
import { GET as league } from "@/app/api/og/league/[league_id]/route";
import { GET as matchup } from "@/app/api/og/matchup/[league_id]/[week]/[roster_id]/route";
import { GET as matchupShare } from "@/app/api/og/matchup/[league_id]/[week]/[roster_id]/share/route";

type Route<T> = (request: Request, context: { params: Promise<T> }) => Promise<Response>;
const call = <T,>(route: Route<T>, path: string, params: T) => () =>
  route(new Request(`http://test/api/og/${path}`), { params: Promise.resolve(params) });

beforeEach(() => {
  state.broken = "";
  state.listsUnread = false;
  state.rows = {};
  state.premium = false;
  state.viewWeek = undefined;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const rankingsCard = call(rankings, "rankings/redraft-ppr", { format: "redraft-ppr" });

/** route, the table it reads, the status on a failed read, the status for nothing there. */
const CASES = [
  ["Brief", call(brief, "brief/a-story", { slug: "a-story" }), "articles", 200, 404],
  ["Brief 4x3", call(brief, "brief/a-story?ratio=4x3", { slug: "a-story" }), "articles", 503, 404],
  ["player", call(player, "player/a-player", { slug: "a-player" }), "players", 200, 404],
  ["Signal Check", call(signalCheck, "signal-check/abc", { shareId: "abc" }), "signal_check_analyses", 200, 404],
  ["Manager Pulse", call(managerPulse, "manager-pulse/someone", { handle: "someone" }), "manager_pulse_cache", 200, 200],
  ["rankings", rankingsCard, "rankings", 200, 200],
  ["Positional WAR", call(war, "war/1", { league_id: "1" }), "leagues", 503, 404],
  ["Game Plan", call(blueprint, "blueprint/1/1", { league_id: "1", roster_id: "1" }), "leagues", 503, 404],
  ["Manager Decisions", call(decisions, "decisions/1", { league_id: "1" }), "leagues", 503, 200],
  ["Power Pulse", call(powerPulse, "power-pulse/1", { league_id: "1" }), "leagues", 503, 200],
  ["Leaderboards", call(leaderboards, "leaderboards/1", { league_id: "1" }), "leagues", 503, 200],
  ["one leaderboard", call(board, "leaderboards/1/points", { league_id: "1", board: "points" }), "leagues", 503, 200],
  ["league", call(league, "league/1", { league_id: "1" }), "leagues", 503, 404],
  ["matchup", call(matchup, "matchup/1/2/3", { league_id: "1", week: "2", roster_id: "3" }), "leagues", 503, 404],
  ["tall matchup", call(matchupShare, "matchup/1/2/3/share", { league_id: "1", week: "2", roster_id: "3" }), "leagues", 503, 404],
] as const;

describe("a failed read", () => {
  it.each(CASES)("is not stored by the %s picture", async (_label, run, table, status) => {
    state.broken = table;
    const res = await run();
    expect(res.status).toBe(status);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("is not stored by the rankings picture when the format list cannot be read", async () => {
    state.listsUnread = true;
    expect((await rankingsCard()).headers.get("cache-control")).toBe("no-store");
  });

  it.each(CASES)("is told apart from nothing there by the %s picture", async (_label, run, _table, _status, empty) => {
    const res = await run();
    expect(res.status).toBe(empty);
    expect(res.headers.get("cache-control")).toMatch(/s-maxage=|kept/);
  });
});

const LEAGUE = { id: "L", name: "League", season: 2026, status: "in_season", metadata: {} };

describe("a failed read behind a stored league", () => {
  it.each([
    ["Manager Decisions", call(decisions, "decisions/1", { league_id: "1" })],
    ["Power Pulse", call(powerPulse, "power-pulse/1", { league_id: "1" })],
    ["Leaderboards", call(leaderboards, "leaderboards/1", { league_id: "1" })],
    ["one leaderboard", call(board, "leaderboards/1/points", { league_id: "1", board: "points" })],
  ])("of the stored view is not kept by the %s picture", async (_label, run) => {
    state.rows = { leagues: LEAGUE };
    const waiting = await run();
    expect(waiting.status).toBe(200);
    state.broken = "view";
    const res = await run();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it.each(["rosters", "league_matchups"])("of %s is not taken for a league still to draft", async (table) => {
    state.rows = { leagues: { ...LEAGUE, status: "pre_draft" } };
    state.broken = table;
    const res = await call(powerPulse, "power-pulse/1", { league_id: "1" })();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    ["the stored plan", "league_blueprint_cache", false],
    ["the grade", "league_blueprint_cache", true],
    ["the roster", "rosters", false],
    ["the team name", "league_users", false],
  ])("of %s is not kept by the Game Plan picture", async (_what, table, premium) => {
    state.rows = { leagues: LEAGUE, rosters: { owner_user_id: "u" } };
    state.premium = premium;
    state.broken = table;
    const res = await call(blueprint, "blueprint/1/1", { league_id: "1", roster_id: "1" })();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    ["the rankings", "league_power_rankings_cache"],
    ["the rosters", "rosters"],
    ["the team names", "league_users"],
  ])("of %s is not kept by the league picture", async (_what, table) => {
    state.rows = { leagues: LEAGUE, league_power_rankings_cache: [{ roster_id: "r", overall_rank: 1, total_value: 1 }] };
    state.broken = table;
    const res = await call(league, "league/1", { league_id: "1" })();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    ["Leaderboards", call(leaderboards, "leaderboards/1?week=20", { league_id: "1" })],
    ["one leaderboard", call(board, "leaderboards/1/points?week=20", { league_id: "1", board: "points" })],
  ])("of the week check does not put season leaders under a week on the %s picture", async (_label, run) => {
    state.rows = { leagues: LEAGUE };
    // What the build returns for a week that has not settled: the whole season.
    state.viewWeek = null;
    const res = await run();
    expect(res.headers.get("cache-control")).toBe("public, s-maxage=300, stale-while-revalidate=600");
    expect(state.drawn).toContain("Week 20 is not final");
  });

  it("of the source list is not kept by the league picture", async () => {
    state.rows = { leagues: LEAGUE };
    state.listsUnread = true;
    expect((await call(league, "league/1", { league_id: "1" })()).status).toBe(503);
  });

  it("of the source list is not kept by the Game Plan picture", async () => {
    state.rows = { leagues: LEAGUE };
    state.listsUnread = true;
    const res = await call(blueprint, "blueprint/1/1", { league_id: "1", roster_id: "1" })();
    expect(res.status).toBe(503);
  });
});
