/**
 * What a locked league page's generateMetadata does for each kind of reader.
 * Run through the Waivers page, so "no sync starts" is checked at the loader
 * and not only at the shared helper.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  userId: null as string | null,
  suspended: false,
  sync: vi.fn(),
  leagueJobs: true,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: () => {},
}));
vi.mock("@/lib/account-tracking/suspension", () => ({
  isLeagueAccessSuspended: async () => m.suspended,
}));
vi.mock("@/lib/league-read-cache", () => ({ allowLeagueReadCache: () => {} }));
vi.mock("@/lib/supabase/server", () => {
  const client = {
    auth: {
      getClaims: async () => ({ data: m.userId ? { claims: { sub: m.userId } } : null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { name: "Stored League" } }),
        }),
      }),
    }),
  };
  return { createClient: async () => client, createAdminClient: () => ({}) };
});
vi.mock("@/lib/league-pulse", async (original) => ({
  ...(await original<typeof import("@/lib/league-pulse")>()),
  pulseLeagueCore: m.sync,
}));
vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({ cockpit: { leagueJobs: m.leagueJobs } }),
}));

import { generateMetadata } from "@/app/leagues/[league_id]/waivers/page";

const metadata = () => generateMetadata({ params: Promise.resolve({ league_id: "123" }) });

m.sync.mockResolvedValue({ ok: true, cached: true, league: { name: "Synced League" } });

afterEach(() => {
  m.userId = null;
  m.suspended = false;
  m.leagueJobs = true;
  m.sync.mockClear();
});

describe("locked league page metadata", () => {
  it("titles the switched-off page like the not-found page, with no sync", async () => {
    m.leagueJobs = false;
    m.userId = "user-1";

    expect(await metadata()).toEqual({ title: "League not found" });
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("answers a signed-out reader from the stored row with no sync", async () => {
    const result = await metadata();

    expect(result.title).toBe("Stored League Waivers");
    expect(result.description).toContain("Sign in with a free FF Beacon account");
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("gives a suspended account the signed-out answer and starts no sync", async () => {
    const signedOut = await metadata();
    m.userId = "user-1";
    m.suspended = true;

    expect(await metadata()).toEqual(signedOut);
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("syncs and builds the page's own metadata for any other signed-in reader", async () => {
    m.userId = "user-1";
    const result = await metadata();

    expect(result.title).toBe("Synced League Waivers");
    expect(m.sync).toHaveBeenCalledTimes(1);
  });
});
