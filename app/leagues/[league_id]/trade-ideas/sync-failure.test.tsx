/**
 * Trade Ideas when the sync fails: only Sleeper saying there is no such league
 * is a not-found. Anything else is the retry state, even with a stored copy,
 * because a trade is never suggested or built from old rosters.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  pulse: vi.fn(),
  stored: null as Record<string, unknown> | null,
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
vi.mock("@/lib/league-reader", () => ({
  lockedLeagueMetadata: async () => null,
  storedLeagueForMetadata: async () => m.stored,
  leagueReaderId: async () => "u",
}));
vi.mock("@/lib/supabase/server", () => {
  const b = {
    select: () => b,
    eq: () => b,
    maybeSingle: async () => ({ data: m.stored, error: null }),
  };
  const client = () => ({ from: () => b });
  return { createAdminClient: client, createClient: async () => client() };
});
vi.mock("@/lib/league-pulse", () => ({
  LEAGUE_CORE_COLUMNS: "*",
  pulseLeagueCore: m.pulse,
  pulseLeagueDerived: async () => {},
}));
// Reaching this means the page got past the sync and is drawing the league.
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveSleeperViewer: async () => {
    throw new Error("PAST_SYNC");
  },
}));

import { LeagueLoadError } from "@/components/league-load-error";
import TradeIdeasPage from "./page";

const STORED = {
  id: "L",
  name: "Home League",
  season: 2026,
  status: "in_season",
  last_pulsed_at: "2026-10-01T00:00:00Z",
  settings: {},
};
const page = () =>
  TradeIdeasPage({
    params: Promise.resolve({ league_id: "123" }),
    searchParams: Promise.resolve({ mode: "build" }),
  });

beforeEach(() => {
  m.pulse.mockReset();
  m.stored = null;
});

describe("Trade Ideas when the sync fails", () => {
  it.each(["sleeper_failed", "error", "not_found_unconfirmed"])(
    "offers a retry for %s, with or without a stored league",
    async (reason) => {
      m.pulse.mockResolvedValue({ ok: false, reason });
      expect(((await page()) as { type: unknown }).type).toBe(LeagueLoadError);
      m.stored = STORED;
      expect(((await page()) as { type: unknown }).type).toBe(LeagueLoadError);
    },
  );

  it("is a not-found only when there is no such league", async () => {
    m.pulse.mockResolvedValue({ ok: false, reason: "not_found" });
    m.stored = STORED;
    await expect(page()).rejects.toThrow("NOT_FOUND");
  });

  it("draws the league after a good sync", async () => {
    m.pulse.mockResolvedValue({ ok: true, cached: true, league: STORED });
    await expect(page()).rejects.toThrow("PAST_SYNC");
  });
});
