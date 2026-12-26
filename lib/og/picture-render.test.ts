/**
 * The matchup and team pictures draw without throwing in the states with extra
 * words: a two-week round, a team alone, and a team with no stored values.
 */

import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ view: null as unknown, card: null as unknown }));

vi.mock("@/lib/og/picture-request", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/og/picture-request")>()),
  refuseOverPictureLimit: async () => null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => {
      const chain: Record<string, unknown> = {
        maybeSingle: async () => ({
          data: { id: "l1", name: "League", season: "2026", status: "in_season", metadata: {} },
          error: null,
        }),
      };
      chain.select = () => chain;
      chain.eq = () => chain;
      return chain;
    },
  }),
}));
vi.mock("@/lib/league-schedule/data", () => ({
  resolveScheduleWeek: async () => 17,
  loadMatchupDetail: async () => ({ ok: true, view: state.view }),
}));
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async () => ({
    coverage: "full",
    derived: { league_type: "dynasty" },
    formatConfigId: "f1",
    sourceSlug: "ffbeacon",
    sourceDisplay: "FF Beacon",
    formatDisplay: "Superflex",
    pickSource: null,
  }),
}));
vi.mock("@/lib/league-share-card", () => ({ loadTeamShareCard: async () => state.card }));

import { GET as matchupCard } from "@/app/api/og/matchup/[league_id]/[week]/[roster_id]/route";
import { GET as matchupShare } from "@/app/api/og/matchup/[league_id]/[week]/[roster_id]/share/route";
import { GET as teamCard } from "@/app/api/og/team/[league_id]/[roster_id]/route";

const side = (teamName: string) => ({
  sleeperRosterId: 1,
  teamName,
  ownerHandle: "owner",
  ownerAvatarId: null,
  record: { wins: 1, losses: 0, ties: 0 },
  pulseRank: 1,
  slots: [],
  projectedTotal: 100,
  scoredTotal: 101,
});

const view = (extra: Record<string, unknown>) => ({
  week: 16,
  season: 2026,
  isFinal: true,
  isCurrent: false,
  resultsVisible: true,
  homeWinProb: null,
  hasUnprojectableSlots: false,
  home: side("Night Owls"),
  away: side("Day Hawks"),
  ...extra,
});

const draw = async (route: typeof matchupCard, suffix = "") => {
  const res = await route(new Request(`http://test/api/og/matchup/1/16/1${suffix}`), {
    params: Promise.resolve({ league_id: "1", week: "16", roster_id: "1" }),
  });
  expect(res.status).toBe(200);
  expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000);
};

describe("share pictures", () => {
  it.each([
    ["the second week of a round", { round: { leg: 2, first: { home: 90, away: 80 } } }],
    ["the first week of a round", { round: { leg: 1, first: null } }],
    ["a team alone", { away: null }],
  ])("draws %s", async (_label, extra) => {
    state.view = view(extra);
    await draw(matchupCard);
    await draw(matchupShare as typeof matchupCard, "/share");
  }, 60_000);

  it("draws a team with no stored values", async () => {
    state.card = {
      teamName: "Night Owls",
      ownerHandle: null,
      record: { wins: 0, losses: 0, ties: 0 },
      teamCount: 10,
      overallRank: null,
      totalValue: null,
      starterValue: null,
      benchValue: null,
      picksValue: null,
      positions: [
        {
          position: "QB",
          value: null,
          rank: null,
          players: [
            {
              name: "Unpriced Player",
              position: "QB",
              team: null,
              value: null,
              starter: true,
              topAtPosition: false,
              dropCandidate: false,
            },
          ],
        },
      ],
      picks: [],
      defenders: [],
    };
    const res = await teamCard(new Request("http://test/api/og/team/1/1"), {
      params: Promise.resolve({ league_id: "1", roster_id: "1" }),
    });
    expect(res.status).toBe(200);
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  }, 60_000);
});
