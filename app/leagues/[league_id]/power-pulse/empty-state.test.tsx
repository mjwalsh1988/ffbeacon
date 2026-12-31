import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";

type Verdict = { power_pulse_status: string | null; power_pulse_detail: string | null };

const state = {
  /** The league row's verdict, which the derived run overwrites. */
  stored: { power_pulse_status: null, power_pulse_detail: null } as Verdict,
  written: null as Verdict | null,
  secondReadFails: false,
};

vi.mock("@/lib/supabase/server", () => {
  const client = {
    from: () => {
      let columns = "";
      const b = {
        select: (c: string) => {
          columns = c;
          return b;
        },
        eq: () => b,
        maybeSingle: async () => {
          const verdictOnly = columns === "power_pulse_status, power_pulse_detail";
          if (verdictOnly && state.secondReadFails) return { data: null, error: { message: "down" } };
          return {
            data: verdictOnly
              ? { ...state.stored }
              : { id: "L", name: "Home League", season: 2026, status: "in_season", ...state.stored },
            error: null,
          };
        },
      };
      return b;
    },
  };
  return { createAdminClient: () => client, createClient: async () => client };
});
vi.mock("@/lib/league-pulse", () => ({
  LEAGUE_CORE_COLUMNS: "*",
  pulseLeagueCore: async () => ({
    ok: true,
    cached: true,
    league: { id: "L", name: "Home League", season: 2026 },
  }),
  pulseLeagueDerived: async () => {
    if (state.written) state.stored = state.written;
  },
}));
vi.mock("@/components/league-view-refused", () => ({ refuseLeagueView: async () => null }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({ resolveSleeperViewer: async () => null }));
vi.mock("@/lib/preferences", () => ({ resolveSourceSlug: async () => ({ slug: null }) }));
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async () => ({ coverage: "none" }),
}));
vi.mock("@/lib/league-header-data", () => ({
  loadLeagueHeaderActions: async () => ({ otherLeagues: [] }),
}));
vi.mock("@/lib/league-masthead", () => ({ leagueMastheadProps: () => ({}) }));
vi.mock("@/lib/league-readiness", () => ({
  loadLeagueReadiness: async () => ({ preDraft: false }),
}));
vi.mock("@/lib/league-power-pulse-data", () => ({
  loadPowerPulseView: async () => null,
  buildPulseLeaders: () => [],
}));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));
vi.mock("@/components/league-shell", () => ({
  LeagueShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import Page from "./page";

/** The page once everything it waits for has arrived. */
const settled = (tree: ReactElement) =>
  new Promise<string>((resolve, reject) => {
    const out = new PassThrough();
    let html = "";
    out.on("data", (chunk) => (html += String(chunk)));
    out.on("end", () => resolve(html));
    const { pipe } = renderToPipeableStream(tree, {
      onAllReady: () => void pipe(out),
      onError: reject,
    });
  });
const render = async () =>
  settled(
    await Page({
      params: Promise.resolve({ league_id: "123" }),
      searchParams: Promise.resolve({}),
    }),
  );

beforeEach(() => {
  state.stored = {
    power_pulse_status: "settled",
    power_pulse_detail: "no published schedule [settled season=2026 week=1 playoffStart=15]",
  };
  state.written = { power_pulse_status: "error", power_pulse_detail: "boom" };
  state.secondReadFails = false;
});

describe("the Power Pulse empty state", () => {
  it("says what this visit's run wrote, not what was stored before it", async () => {
    const html = await render();
    expect(html).toContain("The last refresh did not complete");
    expect(html).not.toContain("No schedule to project yet");
  });

  it("does not promise a ranking to a league whose starters cannot be scored", async () => {
    state.written = {
      power_pulse_status: "skipped",
      power_pulse_detail: "no scorable starting slots",
    };
    const html = await render();
    expect(html).toContain("No starter in this league has a projection Power Pulse can score");
    expect(html).not.toContain("next sync");
  });

  it("still says data is on its way for any other skipped run", async () => {
    state.written = { power_pulse_status: "skipped", power_pulse_detail: "no rosters" };
    expect(await render()).toContain("Power Pulse needs a little more data");
  });

  it("keeps the earlier verdict when the second read fails", async () => {
    state.secondReadFails = true;
    expect(await render()).toContain("No schedule to project yet");
  });
});
