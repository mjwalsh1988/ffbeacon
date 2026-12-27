/**
 * The words the two matchup pictures print for a team alone, in the playoffs
 * and in a chopped league, and before the second week of a two-week round. The
 * element handed to ImageResponse is captured and rendered as markup.
 */

import { describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({ view: null as unknown, element: null as unknown, init: null as unknown }));

vi.mock("next/og", () => ({
  ImageResponse: class {
    status = 200;
    constructor(element: unknown, init: unknown) {
      state.element = element;
      state.init = init;
    }
  },
}));
vi.mock("@/lib/og/picture-request", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/og/picture-request")>()),
  refuseOverPictureLimit: async () => null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => {
      const chain: Record<string, unknown> = {
        maybeSingle: async () => ({
          data: {
            id: "l1",
            name: "League",
            season: "2026",
            status: "in_season",
            metadata: { settings: { playoff_week_start: 15 } },
          },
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
  resolveScheduleWeek: async () => 16,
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

import { GET as matchupCard } from "@/app/api/og/matchup/[league_id]/[week]/[roster_id]/route";
import { GET as matchupShare } from "@/app/api/og/matchup/[league_id]/[week]/[roster_id]/share/route";

const BYE = "This team has a bye or is out of the bracket this week.";
const NOBODY = "Sleeper paired this roster with nobody this week.";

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
  isFinal: false,
  isCurrent: true,
  resultsVisible: false,
  homeWinProb: null,
  hasUnprojectableSlots: false,
  home: side("Night Owls"),
  away: null,
  ...extra,
});

const text = async (route: typeof matchupCard, suffix: string) => {
  await route(new Request(`http://test/api/og/matchup/1/16/1${suffix}`), {
    params: Promise.resolve({ league_id: "1", week: "16", roster_id: "1" }),
  });
  return renderToStaticMarkup(state.element as ReactElement).replace(/&#x27;/g, "'");
};

describe.each([
  ["the matchup picture", matchupCard, ""],
  ["the tall picture", matchupShare as typeof matchupCard, "/share"],
])("%s", (_name, route, suffix) => {
  it("gives a playoff team alone the bracket reason, and a chopped one the other", async () => {
    state.view = view({});
    const playoff = await text(route, suffix);
    expect(playoff).toContain(BYE);
    expect(playoff).not.toContain(NOBODY);

    state.view = view({ chopped: true });
    const chopped = await text(route, suffix);
    expect(chopped).toContain(NOBODY);
    expect(chopped).not.toContain(BYE);
  });

  it("keeps a picture built on a failed schedule read for one minute", async () => {
    state.view = view({ scheduleUnread: true });
    await text(route, suffix);
    const init = state.init as { headers: Record<string, string> };
    expect(init.headers["cache-control"]).toBe("public, max-age=0, s-maxage=60");
  });

  it("calls the sum of both weeks projected before the second one starts", async () => {
    state.view = view({
      away: side("Day Hawks"),
      round: { leg: 2, first: { home: 90, away: 80 }, firstPending: false },
    });
    expect(await text(route, suffix)).toContain("projected over both weeks");
  });
});
