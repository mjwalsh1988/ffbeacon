/**
 * Only Sleeper saying there is no such league is a not-found. Any other failed
 * sync, with nothing stored to show, is a load error with a retry.
 */
import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ pulse: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({}),
  usePathname: () => "",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/league-view-refused", () => ({ refuseLeagueView: async () => null }));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: async () => false }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({}),
  // No stored row for the league.
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }),
  }),
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({ resolveSleeperViewer: async () => null }));
vi.mock("@/lib/league-pulse", async (original) => ({
  ...(await original<typeof import("@/lib/league-pulse")>()),
  pulseLeagueCore: m.pulse,
}));

import { LeagueLoadError } from "@/components/league-load-error";
import LeagueTransactionsPage from "./page";

const page = () =>
  LeagueTransactionsPage({
    params: Promise.resolve({ league_id: "123" }),
    searchParams: Promise.resolve({}),
  });

describe("the transactions page when the sync fails", () => {
  it.each(["sleeper_failed", "error", "not_found_unconfirmed"])("offers a retry for %s", async (reason) => {
    m.pulse.mockResolvedValue({ ok: false, reason });
    expect(((await page()) as { type: unknown }).type).toBe(LeagueLoadError);
  });

  it("is a not-found only when there is no such league", async () => {
    m.pulse.mockResolvedValue({ ok: false, reason: "not_found" });
    await expect(page()).rejects.toThrow("NOT_FOUND");
  });
});
