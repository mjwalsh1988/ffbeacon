/**
 * The league in the share image address: scored with its own settings when the
 * stored row is found, ignored when the id is malformed or unknown.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const scoring = { rec: 0.5, rec_yd: 0.1, rec_td: 6 };
const state = vi.hoisted(() => ({
  row: null as unknown,
  error: null as unknown,
  leagueReads: [] as string[],
  boardParams: [] as Array<Record<string, unknown>>,
}));

vi.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(_element: unknown, init?: ResponseInit) {
      super("image", init);
    }
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => ({
    rpc: async () => ({ data: true, error: null }),
    from: () => ({
      select: () => ({
        eq: (_column: string, id: string) => ({
          maybeSingle: async () => {
            state.leagueReads.push(id);
            return { data: state.row, error: state.error };
          },
        }),
      }),
    }),
  }),
}));
vi.mock("@/lib/rate-limit-actor", () => ({ resolveRateLimitActorKey: async () => "actor" }));
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async () => ({ coverage: "fallback", formatSlug: "redraft-ppr-tep" }),
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async () => ({ opponent: { positionReliability: {} } }),
}));
vi.mock("@/lib/power-pulse/default-settings", () => ({ idpEnabledFrom: () => false }));
vi.mock("@/lib/start-sit/load", () => ({
  normalizeStartSitSlugs: (slugs: string[]) => slugs.filter(Boolean),
  unadjustedPositionsFrom: () => [],
  loadStartSitBoard: async (params: Record<string, unknown>) => {
    state.boardParams.push(params);
    // No season ends the card early: only what the loader was asked for matters here.
    return { season: null, candidates: [], projections: [] };
  },
}));
vi.mock("@/lib/og/assets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/og/assets")>()),
  OG_FONTS: [],
}));

import { GET } from "./route";

const get = (query: string) => GET(new Request(`https://x.test/api/og/start-sit?p=a,b&${query}`));

beforeEach(() => {
  state.row = { id: "row", metadata: {}, scoring_settings: scoring };
  state.error = null;
  state.leagueReads = [];
  state.boardParams = [];
});

describe("GET /api/og/start-sit with a league", () => {
  it("prices and scores the board as that league's page does", async () => {
    await get("league=1048&format=redraft-ppr-std&source=ktc");
    expect(state.leagueReads).toEqual(["1048"]);
    expect(state.boardParams[0]).toMatchObject({
      leagueScoring: scoring,
      formatSlug: "redraft-ppr-tep",
      sourceSlug: "ffbeacon",
      // Loaded with the service role and passed on, so the board does not
      // read the settings row through the reader's client.
      pulseSettings: { opponent: { positionReliability: {} } },
    });
  });

  it("ignores a malformed id without reading anything", async () => {
    await get("league=1%27%20or%201&format=redraft-ppr-std&source=ktc");
    expect(state.leagueReads).toEqual([]);
    expect(state.boardParams[0]).toMatchObject({
      leagueScoring: null,
      formatSlug: "redraft-ppr-std",
      sourceSlug: "ktc",
    });
  });

  it("ignores an unknown league", async () => {
    state.row = null;
    await get("league=999");
    expect(state.boardParams[0]).toMatchObject({
      leagueScoring: null,
      formatSlug: undefined,
      sourceSlug: undefined,
    });
  });

  it("draws the short-lived fallback card when the league read fails", async () => {
    state.row = null;
    state.error = { message: "down" };
    const response = await get("league=1048");
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toContain("s-maxage=60");
    expect(state.boardParams).toEqual([]);
  });
});
