import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PowerPulseView, PulseTeam } from "@/lib/league-power-pulse-data";

const state = vi.hoisted(() => ({
  league: null as null | { id: string; name: string; season: number | null; status: string | null },
  view: null as unknown,
  viewError: false,
  preDraft: false,
  viewCalls: 0,
}));

// The limit has its own tests (lib/og/picture-limit.test.ts).
vi.mock("@/lib/og/picture-request", () => ({ refuseOverPictureLimit: async () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from(table: string) {
      if (table !== "leagues") throw new Error(`Unexpected table in test: ${table}`);
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: state.league, error: null }) }),
        }),
      };
    },
  }),
}));

vi.mock("@/lib/league-readiness", () => ({
  loadLeagueReadiness: async () => ({ preDraft: state.preDraft }),
}));

vi.mock("@/lib/league-power-pulse-data", () => ({
  loadPowerPulseView: async () => {
    state.viewCalls += 1;
    if (state.viewError) throw new Error("read failed");
    return state.view;
  },
}));

import { GET } from "./route";

const LONG = "public, s-maxage=600, stale-while-revalidate=600";
const SHORT = "public, s-maxage=300, stale-while-revalidate=600";
const LEAGUE_ID = "111111111111111111";

function team(n: number): PulseTeam {
  return {
    rosterRowId: `roster-${n}`,
    sleeperRosterId: n,
    teamName: n === 1 ? "Dominion Division Champions Of The World" : `Team ${n}`,
    ownerHandle: `owner${n}`,
    record: { wins: 8 - n, losses: n, ties: 0 },
    powerPulse: 95 - n * 5,
    pulseRank: n,
    projectedRecord: { wins: 11 - n, losses: 3 + n, ties: 0 },
    projectedWins: 11 - n,
    projectedLosses: 3 + n,
    playoffOdds: 0.9 - n * 0.1,
    titleOdds: 0.3 - n * 0.04,
    chopped: false,
    chopOddsThisWeek: null,
    surviveAllOdds: null,
    expectedWeeksAlive: null,
    playoff: null,
  } as PulseTeam;
}

function view(): PowerPulseView {
  return {
    teams: [1, 2, 3, 4, 5, 6].map(team),
    season: 2026,
    throughWeek: 6,
    generatedAt: "2026-10-20T12:00:00Z",
    modelVersion: "test",
    preseason: false,
    chopped: false,
    playoffPhase: "regular",
    championRosterId: null,
  };
}

function call(leagueId: string, qs = "") {
  return GET(new Request(`http://test/api/og/power-pulse/${leagueId}${qs}`), {
    params: Promise.resolve({ league_id: leagueId }),
  });
}

beforeEach(() => {
  state.league = { id: "lg-1", name: "Test League", season: 2026, status: "in_season" };
  state.view = view();
  state.viewError = false;
  state.preDraft = false;
  state.viewCalls = 0;
});

describe("GET /api/og/power-pulse/[league_id]", () => {
  it("returns 400 for an id that is not a Sleeper league id", async () => {
    const res = await call("not-a-league");
    expect(res.status).toBe(400);
  });

  it("redirects any query string to the bare path", async () => {
    const res = await call(LEAGUE_ID, "?source=anything");
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe(`http://test/api/og/power-pulse/${LEAGUE_ID}`);
    expect(state.viewCalls).toBe(0);
  });

  it("draws the card from the stored view with the long cache", async () => {
    const res = await call(LEAGUE_ID);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe(LONG);
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it("draws a waiting card with the short cache when no result is stored", async () => {
    state.view = null;
    const res = await call(LEAGUE_ID);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe(SHORT);
  });

  it("draws the waiting card for a league that has not drafted, without reading the view", async () => {
    state.preDraft = true;
    const res = await call(LEAGUE_ID);
    expect(res.headers.get("cache-control")).toBe(SHORT);
    expect(state.viewCalls).toBe(0);
  });

  it("never caches a failed read as a real card", async () => {
    state.viewError = true;
    const res = await call(LEAGUE_ID);
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("draws a short-cached card for a league that is not stored", async () => {
    state.league = null;
    const res = await call(LEAGUE_ID);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe(SHORT);
    expect(state.viewCalls).toBe(0);
  });

  it("never imports the code that syncs a league or computes the model", () => {
    const source = readFileSync(join(__dirname, "route.tsx"), "utf8");
    const imports = source.split("\n").filter((line) => line.includes(' from "'));
    expect(imports.length).toBeGreaterThan(0);
    for (const forbidden of ["league-pulse\"", "league-power-pulse\"", "power-pulse/engine", "lib/sleeper\""]) {
      expect(imports.some((line) => line.includes(forbidden))).toBe(false);
    }
  });
});
