import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LedgerView, LedgerViewTeam } from "@/lib/league-manager-ledger-data";

const state = vi.hoisted(() => ({
  league: null as null | {
    id: string;
    name: string;
    season: number | null;
    metadata: unknown;
    manager_ledger_status: string | null;
  },
  view: null as unknown,
  viewError: false,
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

vi.mock("@/lib/league-manager-ledger-data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/league-manager-ledger-data")>();
  return {
    ...actual,
    loadManagerLedgerView: async () => {
      state.viewCalls += 1;
      if (state.viewError) throw new Error("read failed");
      return state.view;
    },
  };
});

import { GET } from "./route";

const LONG = "public, s-maxage=600, stale-while-revalidate=600";
const SHORT = "public, s-maxage=300, stale-while-revalidate=600";
const LEAGUE_ID = "111111111111111111";

function team(n: number): LedgerViewTeam {
  return {
    sleeperRosterId: n,
    teamName: n === 1 ? "Dominion Division Champions Of The World" : `Team ${n}`,
    ownerLabel: `@owner${n}`,
    pointsLeft: 10 * n,
    efficiency: n === 6 ? null : 0.96 - n * 0.02,
    efficiencyRank: n === 6 ? null : n,
    scoringRank: n === 6 ? null : 7 - n,
    actualRecord: { wins: 6 - (n % 4), losses: n % 4, ties: 0 },
    winsLeftOnBench: n % 2,
    waiverPointsStarted: 12.5 * n,
    tradeCount: 1,
    tradeNet: 8,
  } as LedgerViewTeam;
}

function view(): LedgerView {
  return {
    season: 2026,
    gradedWeeks: [1, 2, 3, 4, 5, 6],
    gradableSlots: [],
    ungradableSlots: [],
    generatedAt: "2026-10-20T12:00:00Z",
    teams: [1, 2, 3, 4, 5, 6].map(team),
  };
}

function call(leagueId: string, qs = "") {
  return GET(new Request(`http://test/api/og/decisions/${leagueId}${qs}`), {
    params: Promise.resolve({ league_id: leagueId }),
  });
}

beforeEach(() => {
  state.league = {
    id: "lg-1",
    name: "Test League",
    season: 2026,
    metadata: { settings: { type: 0 } },
    manager_ledger_status: "ok",
  };
  state.view = view();
  state.viewError = false;
  state.viewCalls = 0;
});

describe("GET /api/og/decisions/[league_id]", () => {
  it("returns 400 for an id that is not a Sleeper league id", async () => {
    const res = await call("not-a-league");
    expect(res.status).toBe(400);
  });

  it("redirects any query string to the bare path", async () => {
    const res = await call(LEAGUE_ID, "?source=anything");
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe(`http://test/api/og/decisions/${LEAGUE_ID}`);
    expect(state.viewCalls).toBe(0);
  });

  it("draws the card from the stored ledger with the long cache", async () => {
    const res = await call(LEAGUE_ID);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe(LONG);
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it("draws the best ball card without the lineup figures", async () => {
    state.league = { ...state.league!, metadata: { settings: { type: 0, best_ball: 1 } } };
    const res = await call(LEAGUE_ID);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(LONG);
  });

  it("draws a waiting card with the short cache when no ledger is stored", async () => {
    state.view = null;
    const res = await call(LEAGUE_ID);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe(SHORT);
  });

  it("draws the waiting card when no week has been graded", async () => {
    state.view = { ...view(), gradedWeeks: [] };
    const res = await call(LEAGUE_ID);
    expect(res.headers.get("cache-control")).toBe(SHORT);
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

  it("never imports the code that syncs a league or grades a season", () => {
    const source = readFileSync(join(__dirname, "route.tsx"), "utf8");
    const imports = source.split("\n").filter((line) => line.includes(' from "'));
    expect(imports.length).toBeGreaterThan(0);
    for (const forbidden of ["league-pulse\"", "league-manager-ledger\"", "manager-ledger/engine", "lib/sleeper\""]) {
      expect(imports.some((line) => line.includes(forbidden))).toBe(false);
    }
  });
});
