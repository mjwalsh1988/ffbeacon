/**
 * Game Plan, Positional WAR, Power Pulse, Decisions, Lineups and Waivers when the
 * sync fails: only Sleeper saying there is no such league is a not-found.
 * Otherwise the stored league is shown, or a load error with a retry when there
 * is none.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  pulse: vi.fn(),
  derive: vi.fn(),
  stored: null as Record<string, unknown> | null,
  /** An error for the Power Pulse page's own second read of the league. */
  secondReadError: null as { message: string } | null,
  teams: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({}),
  usePathname: () => "",
  useSearchParams: () => new URLSearchParams(),
  unstable_rethrow: () => {},
}));
vi.mock("@/components/league-view-refused", () => ({ refuseLeagueView: async () => null }));
vi.mock("@/lib/supabase/server", () => {
  const client = () => ({
    from: () => {
      let columns = "";
      const b = {
        select: (c: string) => {
          columns = c;
          return b;
        },
        eq: () => b,
        maybeSingle: async () =>
          columns.includes("power_pulse_status") && m.secondReadError
            ? { data: null, error: m.secondReadError }
            : { data: m.stored, error: null },
      };
      return b;
    },
  });
  return { createAdminClient: client, createClient: async () => client() };
});
vi.mock("@/lib/league-derive-after", () => ({ deriveLeagueAfterResponse: m.derive }));
vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({ cockpit: { leagueJobs: true } }),
}));
vi.mock("@/lib/league-pulse", () => ({
  LEAGUE_CORE_COLUMNS: "*",
  pulseLeagueCore: m.pulse,
  pulseLeagueDerived: async () => {},
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({ resolveSleeperViewer: async () => null }));
vi.mock("@/lib/preferences", () => ({
  resolveSourceSlug: async () => ({ slug: null }),
  resolveFormatSlug: async () => ({ slug: "redraft-ppr" }),
}));
vi.mock("@/lib/source", () => ({
  getAvailableSources: async () => [],
  describeSource: () => "",
}));
// Reaching this means the page got past the sync and is drawing the league.
vi.mock("@/lib/league-header-data", () => ({
  loadLeagueHeaderActions: async () => {
    throw new Error("PAST_SYNC");
  },
}));
vi.mock("@/lib/league-format-resolution", () => ({ resolveLeagueContext: async () => ({}) }));
vi.mock("@/lib/power-pulse/load", () => ({ loadRosters: async () => m.teams }));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadViewerCandidates: async () => [],
  loadPositionalWarView: async () => null,
}));
vi.mock("@/lib/commerce/offer", () => ({ loadOfferState: async () => null }));
vi.mock("@/lib/membership/game-plan-reader", () => ({
  loadGamePlanReader: async () => ({ kind: "free" }),
  canOpenGamePlan: () => true,
  sharePictureFor: () => null,
}));

import { LeagueLoadError } from "@/components/league-load-error";
import GamePlanPage from "./game-plan/page";
import PositionalWarPage from "./positional-war/page";
import PowerPulsePage from "./power-pulse/page";
import DecisionsPage from "./decisions/page";
import LineupsPage from "./lineups/page";
import WaiversPage from "./waivers/page";

const props = () => ({
  params: Promise.resolve({ league_id: "123" }),
  searchParams: Promise.resolve({}),
});
const type = async (page: Promise<unknown>) => ((await page) as { type: unknown }).type;
const stored = {
  id: "L",
  name: "Home League",
  season: 2026,
  status: "in_season",
  last_pulsed_at: "2026-10-01T00:00:00Z",
};

beforeEach(() => {
  m.pulse.mockReset();
  m.derive.mockReset();
  m.stored = null;
  m.secondReadError = null;
  m.teams = [];
});

describe.each([
  ["Game Plan", GamePlanPage],
  ["Positional WAR", PositionalWarPage],
  ["Power Pulse", PowerPulsePage],
  ["Decisions", DecisionsPage],
  ["Lineups", LineupsPage],
  ["Waivers", WaiversPage],
])("%s when the sync fails", (_name, Page) => {
  it.each(["sleeper_failed", "error", "not_found_unconfirmed"])(
    "offers a retry for %s with nothing stored",
    async (reason) => {
      m.pulse.mockResolvedValue({ ok: false, reason });
      expect(await type(Page(props()))).toBe(LeagueLoadError);
    },
  );

  it("offers a retry for a row whose first sync never finished", async () => {
    m.pulse.mockResolvedValue({ ok: false, reason: "sleeper_failed" });
    m.stored = { ...stored, last_pulsed_at: null };
    m.teams = [{ sleeperRosterId: 1, id: "r1", playerSleeperIds: [] }];
    expect(await type(Page(props()))).toBe(LeagueLoadError);
  });

  it("is a not-found only when there is no such league", async () => {
    m.pulse.mockResolvedValue({ ok: false, reason: "not_found" });
    m.stored = stored;
    await expect(Page(props())).rejects.toThrow("NOT_FOUND");
  });

  it("shows the stored league", async () => {
    m.pulse.mockResolvedValue({ ok: false, reason: "sleeper_failed" });
    m.stored = stored;
    m.teams = [{ sleeperRosterId: 1, id: "r1", playerSleeperIds: [] }];
    await expect(Page(props())).rejects.toThrow("PAST_SYNC");
  });
});

it("Waivers runs no derived pass for a stored copy", async () => {
  m.pulse.mockResolvedValue({ ok: false, reason: "sleeper_failed" });
  m.stored = stored;
  await expect(WaiversPage(props())).rejects.toThrow("PAST_SYNC");
  expect(m.derive).not.toHaveBeenCalled();
});

it("Power Pulse offers a retry when its second read of the league fails", async () => {
  m.pulse.mockResolvedValue({ ok: true, cached: true, league: stored });
  m.stored = stored;
  m.secondReadError = { message: "down" };
  expect(await type(PowerPulsePage(props()))).toBe(LeagueLoadError);
});
