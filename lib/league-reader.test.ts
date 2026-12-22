/**
 * What a locked league page's generateMetadata does for each kind of reader.
 * Run through the Waivers page, so "no sync starts" is checked at the loader
 * and not only at the shared helper.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  userId: null as string | null,
  suspended: false,
  accessFails: false,
  sync: vi.fn(),
  leagueJobs: true,
  /** What the leagues select answers. An Error is thrown. */
  row: null as unknown,
  reads: 0,
  /** The next-router-prefetch header. */
  prefetch: null as string | null,
  lookup: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => ({ get: () => m.prefetch }),
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => {
    if (m.accessFails) throw new Error("check failed");
    return { state: m.suspended ? "suspended" : "ok" };
  },
}));
vi.mock("@/lib/sleeper", async (original) => ({
  ...(await original<typeof import("@/lib/sleeper")>()),
  lookupSleeperLeague: m.lookup,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: () => {},
}));
vi.mock("@/lib/account-tracking/suspension", () => ({
  isAccountSuspended: async () => m.suspended,
}));
vi.mock("@/lib/league-read-cache", () => ({ allowLeagueReadCache: () => {} }));
vi.mock("@/lib/supabase/server", () => {
  const client = {
    auth: {
      getClaims: async () => ({ data: m.userId ? { claims: { sub: m.userId } } : null }),
    },
    from: () => ({
      select: () => ({
        eq: () => {
          const maybeSingle = async () => {
            m.reads += 1;
            if (m.row instanceof Error) throw m.row;
            return { data: m.row };
          };
          return { maybeSingle, limit: () => ({ maybeSingle }) };
        },
      }),
    }),
  };
  return {
    createClient: async () => client,
    createCachedReadClient: () => client,
    createAdminClient: () => ({}),
  };
});
vi.mock("@/lib/league-pulse", async (original) => ({
  ...(await original<typeof import("@/lib/league-pulse")>()),
  pulseLeagueCore: m.sync,
}));
vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({ cockpit: { leagueJobs: m.leagueJobs } }),
}));

import { generateMetadata } from "@/app/leagues/[league_id]/waivers/page";
import { leagueKnownMissing, storedLeagueForMetadata } from "@/lib/league-reader";

const metadata = () => generateMetadata({ params: Promise.resolve({ league_id: "123" }) });

const STORED = { id: "row-1", name: "Stored League", season: 2026, settings: { type: 2 } };
m.row = STORED;

afterEach(() => {
  m.userId = null;
  m.suspended = false;
  m.accessFails = false;
  m.leagueJobs = true;
  m.row = STORED;
  m.reads = 0;
  m.sync.mockClear();
  m.prefetch = null;
  m.lookup.mockReset();
  m.lookup.mockResolvedValue({ status: "failed" });
});
m.lookup.mockResolvedValue({ status: "failed" });

describe("storedLeagueForMetadata", () => {
  it("gives the stored row, with one read and no sync", async () => {
    expect(await storedLeagueForMetadata("123")).toEqual(STORED);
    expect(m.reads).toBe(1);
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("is null when we hold no row", async () => {
    m.row = null;

    expect(await storedLeagueForMetadata("123")).toBeNull();
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("is null when the read fails", async () => {
    m.row = new Error("database away");

    expect(await storedLeagueForMetadata("123")).toBeNull();
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("reads nothing for an id that is not an id", async () => {
    for (const id of ["", "abc", "12;drop", "1".repeat(33)]) {
      expect(await storedLeagueForMetadata(id)).toBeNull();
    }
    expect(m.reads).toBe(0);
  });
});

describe("locked league page metadata", () => {
  it("titles the switched-off page like the not-found page, with no sync", async () => {
    m.leagueJobs = false;
    m.userId = "user-1";

    expect(await metadata()).toEqual({
      title: "League not found",
      robots: { index: false, follow: true },
    });
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("answers a signed-out reader from the stored row with no sync", async () => {
    const result = await metadata();

    expect(result.title).toBe("Stored League Waivers");
    expect(result.description).toContain("Sign in with a free FF Beacon account");
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("titles a suspended account's page without the league name, with no sync", async () => {
    m.userId = "user-1";
    m.suspended = true;

    expect(await metadata()).toEqual({
      title: "Account suspended",
      robots: { index: false, follow: true },
    });
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("keeps the stored-row answer when the title's suspension check fails", async () => {
    m.userId = "user-1";
    m.accessFails = true;

    expect((await metadata()).title).toBe("Stored League Waivers");
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("builds the page's own metadata from the stored row, with no sync", async () => {
    m.userId = "user-1";
    const result = await metadata();

    expect(result.title).toBe("Stored League Waivers");
    expect(result.description).not.toContain("Sign in");
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("uses a plain title for a league we hold no row for", async () => {
    m.userId = "user-1";
    m.row = null;

    expect(await metadata()).toEqual({
      title: "Waivers",
      robots: { index: false, follow: true },
    });
    expect(m.sync).not.toHaveBeenCalled();
  });
});

describe("a league that does not exist", () => {
  it.each([null, "user-1"])("is titled League not found for reader %s", async (userId) => {
    m.userId = userId;
    m.row = null;
    m.lookup.mockResolvedValue({ status: "not_found" });

    expect(await metadata()).toEqual({
      title: "League not found",
      robots: { index: false, follow: true },
    });
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("is never said of a stored league, and asks Sleeper nothing", async () => {
    expect(await leagueKnownMissing("123")).toBe(false);
    expect(m.lookup).not.toHaveBeenCalled();
  });

  it("is never said on a failed read, a prefetch or a suspended account", async () => {
    m.lookup.mockResolvedValue({ status: "not_found" });
    m.row = new Error("database away");
    expect(await leagueKnownMissing("123")).toBe(false);
    m.row = null;
    m.prefetch = "1";
    expect(await leagueKnownMissing("123")).toBe(false);
    m.prefetch = null;
    m.suspended = true;
    expect(await leagueKnownMissing("123")).toBe(false);
    expect(m.lookup).not.toHaveBeenCalled();
  });

  it.each(["found", "failed"])("is not said when Sleeper answers %s", async (status) => {
    m.row = null;
    m.lookup.mockResolvedValue({ status });
    expect(await leagueKnownMissing("123")).toBe(false);
  });
});
