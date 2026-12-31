/**
 * The league in the share image address: scored with its own settings when the
 * stored row is found, ignored when the id is malformed or unknown.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const scoring = { rec: 0.5, rec_yd: 0.1, rec_td: 6 };
const state = vi.hoisted(() => ({
  row: null as unknown,
  error: null as unknown,
  leagueReads: [] as string[],
  boardParams: [] as Array<Record<string, unknown>>,
  board: { season: null, candidates: [], projections: [] } as Record<string, unknown>,
}));

vi.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(element: ReactElement, init?: ResponseInit) {
      super(renderToStaticMarkup(element), init);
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
vi.mock("@/lib/og/share-picture-settings", () => ({
  sharePictureSettings: async (_db: unknown, url: URL) => ({
    formatSlug: url.searchParams.get("format") ?? "site-format",
    sourceSlug: url.searchParams.get("source") ?? "site-source",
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
    return state.board;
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
  // No season ends the card early: most cases only ask what the loader was asked for.
  state.board = { season: null, candidates: [], projections: [] };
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
      formatSlug: "site-format",
      sourceSlug: "site-source",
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

describe("GET /api/og/start-sit with statuses not confirmed", () => {
  const board = (tags: (string | null)[]) => ({
    season: 2026,
    week: 17,
    startCount: 1,
    scoringLabel: "PPR",
    projectionSource: "sleeper",
    candidates: tags.map((injuryStatus, i) => ({
      playerId: `p${i}`,
      slug: `p${i}`,
      sleeperId: null,
      name: `First Last${i}`,
      position: "RB",
      team: "ATL",
      injuryStatus,
    })),
    projections: tags.map((_, i) => ({
      playerId: `p${i}`,
      week: 17,
      points: 15 - i,
      sigma: 5,
      weeksGraded: 0,
      onBye: false,
      availability: "projected",
    })),
  });

  it("draws the condition and marks the points", async () => {
    state.board = board(["Out", null]);
    const html = await (await get("")).text();
    expect(html).toContain("Last0 is listed Out and not confirmed for Week 17; this assumes Last0 plays.");
    expect(html.split(">If active<")).toHaveLength(2);
  });

  it("draws the whole count form for a long list", async () => {
    state.board = board(["Out", "Questionable", null, "Questionable", "Doubtful"]);
    expect(await (await get("")).text()).toContain(
      ">4 of these players are not confirmed for Week 17; this assumes all of them play.<",
    );
  });

  it("draws neither when nobody is designated", async () => {
    state.board = board([null, null]);
    const html = await (await get("")).text();
    expect(html).toContain("START");
    expect(html).not.toContain("not confirmed");
    expect(html).not.toContain("If active");
  });
});
