/**
 * Characterization of the trade calculator's Sleeper import actions (cockpit
 * spec Part 4.3). The league list here is the odd sibling of the FAAB and Who
 * Should I Start lists: it has no rate-limit claim, reads no stored rows, does
 * not sort, and an empty list is a success.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/tool-action-kit")).mocks.nextHeaders);
vi.mock("@/lib/supabase/server", async () => (await import("@/test/tool-action-kit")).mocks.supabaseServer);
vi.mock("@/lib/rate-limit-actor", async () => (await import("@/test/tool-action-kit")).mocks.rateLimitActor);
// getSleeperLeaguesOrNull is the fresh request. Null stands for one Sleeper did
// not answer.
vi.mock("@/lib/sleeper", async () => {
  const { mocks, step } = await import("@/test/tool-action-kit");
  return { ...mocks.sleeper, lookupSleeperUser: step("lookupSleeperUser") };
});
// The shared list has its own step, so a stored answer and a fresh one can differ.
vi.mock("@/lib/sleeper-leagues/cached-league-list", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { getMemberLeagueListOrNull: step("sharedLeagueList") };
});
vi.mock("@/lib/sleeper-handle/resolve", async () => (await import("@/test/tool-action-kit")).mocks.handleResolve);
vi.mock("@/lib/league-category", async () => (await import("@/test/tool-action-kit")).mocks.leagueCategory);
vi.mock("@/lib/site", () => ({ SITE: { url: "https://example.test" } }));
vi.mock("@/lib/team-label", () => ({ formatTeamLabel: () => "Team" }));
vi.mock("@/lib/league-pulse", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return { pulseLeague: step("pulseLeague"), normalizeDraftPicks: () => [] };
});
vi.mock("@/lib/signal-check/settings", async () => {
  const { step } = await import("@/test/tool-action-kit");
  return {
    loadSignalCheckSettings: step("loadSignalCheckSettings"),
    loadActiveRuleset: step("loadActiveRuleset"),
  };
});
vi.mock("@/lib/sleeper-to-format", () => ({
  deriveLeagueFormat: vi.fn(),
  mapToFormatSlug: vi.fn(),
  describeDerivedFormat: vi.fn(),
  pickClosestSupportedFormat: vi.fn(),
}));
vi.mock("@/lib/signal-check/format", () => ({
  resolveFormat: vi.fn(),
  supportedFormatCandidates: vi.fn(),
}));
vi.mock("@/lib/signal-check/values", () => ({ buildValueResolver: vi.fn() }));
vi.mock("@/lib/signal-check/pipeline", () => ({ runPipeline: vi.fn() }));
vi.mock("@/lib/signal-check/freeze", () => ({ freezeAnalysis: vi.fn() }));
vi.mock("@/lib/signal-check/builder-view", () => ({ toBuilderView: vi.fn() }));
vi.mock("@/lib/league-pick-position", () => ({ buildPickPositionResolver: vi.fn() }));
vi.mock("@/lib/signal-check/errors", () => ({
  SignalCheckError: class SignalCheckError extends Error {},
}));

import { claimOf, fn, kit, sleeperLeague } from "@/test/tool-action-kit";
import { resolveFormat, supportedFormatCandidates } from "@/lib/signal-check/format";
import { mapToFormatSlug } from "@/lib/sleeper-to-format";
import {
  importAndAnalyze,
  listImportLeagues,
  listLeagueTrades,
} from "./import-actions";

const SAVED = {
  username: "alice",
  sleeperUserId: "sid-1",
  displayName: "Alice",
  avatar: "face",
};

const SETTINGS_ON = { enabled: true, sleeperImportsEnabled: true };

beforeEach(() => {
  vi.restoreAllMocks();
  kit.reset();
  fn("loadSignalCheckSettings").mockResolvedValue(SETTINGS_ON);
});

describe("listImportLeagues", () => {
  it("reads the feature switch first and stops when imports are off", async () => {
    for (const settings of [
      { enabled: false, sleeperImportsEnabled: true },
      { enabled: true, sleeperImportsEnabled: false },
    ]) {
      kit.events.length = 0;
      fn("loadSignalCheckSettings").mockResolvedValue(settings);
      expect(await listImportLeagues()).toEqual({
        ok: false,
        error: "Sleeper imports are currently unavailable.",
      });
      expect(kit.events).toEqual(["loadSignalCheckSettings"]);
    }
  });

  it("asks a signed-out reader for a username, without reading a handle", async () => {
    kit.user = null;
    expect(await listImportLeagues()).toEqual({
      ok: false,
      needsUsername: true,
      error: "Save your Sleeper username first to import a trade.",
    });
    expect(kit.events).toEqual(["loadSignalCheckSettings", "session"]);
  });

  it("gives a signed-in reader with no saved handle the same answer", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue(null);
    expect(await listImportLeagues()).toEqual({
      ok: false,
      needsUsername: true,
      error: "Save your Sleeper username first to import a trade.",
    });
    expect(kit.events).toEqual(["loadSignalCheckSettings", "session", "loadSavedSleeperHandle"]);
  });

  it("reports a saved handle Sleeper cannot resolve", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    fn("ensureSleeperUserId").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    expect(await listImportLeagues()).toEqual({
      ok: false,
      error: 'No Sleeper user found for "alice".',
    });
    expect(kit.events).toEqual([
      "loadSignalCheckSettings",
      "session",
      "loadSavedSleeperHandle",
      "ensureSleeperUserId",
    ]);
  });

  it("does not say the user is missing when Sleeper did not answer", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    fn("ensureSleeperUserId").mockImplementation(
      async (_client: unknown, handle: unknown, options: { onLookupFailed: () => void }) => {
        options.onLookupFailed();
        return handle;
      },
    );
    expect(await listImportLeagues()).toEqual({
      ok: false,
      error: 'Sleeper did not answer, so we could not look up "alice". Try again in a moment.',
    });
  });

  it("returns the current season's leagues in Sleeper's order with the handle, unsorted", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue(SAVED);
    fn("sharedLeagueList").mockResolvedValue([
      sleeperLeague("L1", "beta"),
      sleeperLeague("L2", "Alpha", { avatar: "av2", season: undefined }),
      sleeperLeague("L3", undefined as unknown as string),
    ]);
    expect(await listImportLeagues()).toEqual({
      ok: true,
      handle: SAVED,
      leagues: [
        { sleeperLeagueId: "L1", name: "beta", season: "2026", avatar: null, categoryKey: "category-of-L1" },
        { sleeperLeagueId: "L2", name: "Alpha", season: "2026", avatar: "av2", categoryKey: "category-of-L2" },
        { sleeperLeagueId: "L3", name: "League", season: "2026", avatar: null, categoryKey: "category-of-L3" },
      ],
    });
    expect(fn("sharedLeagueList")).toHaveBeenCalledWith("sid-1", "2026");
  });

  it("fills a missing id once and returns it on the handle", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, sleeperUserId: null });
    fn("ensureSleeperUserId").mockResolvedValue({ ...SAVED, sleeperUserId: "sid-9" });
    fn("sharedLeagueList").mockResolvedValue([]);
    const result = await listImportLeagues();
    expect(result).toEqual({ ok: true, handle: { ...SAVED, sleeperUserId: "sid-9" }, leagues: [] });
    expect(fn("sharedLeagueList")).toHaveBeenCalledWith("sid-9", "2026");
  });

  it("makes no rate-limit claim and no stored read, and an empty list is a success", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue(SAVED);
    fn("sharedLeagueList").mockResolvedValue([]);
    expect(await listImportLeagues()).toEqual({ ok: true, handle: SAVED, leagues: [] });
    expect(kit.rpcCalls).toEqual([]);
    expect(kit.actorUrls).toEqual([]);
    expect(kit.queries).toEqual([]);
    expect(kit.events).toEqual([
      "loadSignalCheckSettings",
      "session",
      "loadSavedSleeperHandle",
      "sharedLeagueList",
    ]);
  });

  it("does not return an empty list when Sleeper did not answer", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue(SAVED);
    fn("sharedLeagueList").mockResolvedValue(null);
    expect(await listImportLeagues()).toEqual({
      ok: false,
      error: "Sleeper did not answer, so we could not load those leagues. Try again in a moment.",
    });
  });

  it("makes no claim and no stored read when there are leagues either", async () => {
    fn("loadSavedSleeperHandle").mockResolvedValue(SAVED);
    fn("sharedLeagueList").mockResolvedValue([sleeperLeague("L1", "beta")]);
    await listImportLeagues();
    expect(kit.rpcCalls).toEqual([]);
    expect(kit.queries).toEqual([]);
    expect(kit.events).toEqual([
      "loadSignalCheckSettings",
      "session",
      "loadSavedSleeperHandle",
      "sharedLeagueList",
    ]);
  });
});

describe("a looked-up username", () => {
  const FOUND = { status: "found", user: { user_id: "555", display_name: "Rival", avatar: null } };
  const lookup = { username: " Rival_1 " };

  it("lists that person's leagues and never reads or saves the reader's own account", async () => {
    fn("lookupSleeperUser").mockResolvedValue(FOUND);
    fn("sharedLeagueList").mockResolvedValue([sleeperLeague("L1", "beta")]);
    expect(await listImportLeagues(lookup)).toMatchObject({
      ok: true,
      handle: { username: "rival_1", sleeperUserId: "555" },
      leagues: [{ sleeperLeagueId: "L1" }],
    });
    expect(fn("lookupSleeperUser")).toHaveBeenCalledWith("rival_1");
    expect(fn("sharedLeagueList")).toHaveBeenCalledWith("555", "2026");
    expect(kit.events).not.toContain("loadSavedSleeperHandle");
    expect(kit.events).not.toContain("ensureSleeperUserId");
    expect(kit.queries).toEqual([]);
  });

  it("needs a session, and tells a missing user from no answer", async () => {
    fn("lookupSleeperUser").mockResolvedValue({ status: "not_found" });
    expect(await listImportLeagues(lookup)).toEqual({ ok: false, error: 'No Sleeper user found for "rival_1".' });
    fn("lookupSleeperUser").mockResolvedValue({ status: "failed" });
    expect(await listImportLeagues(lookup)).toMatchObject({ error: expect.stringContaining("did not answer") });
    fn("lookupSleeperUser").mockClear();
    kit.user = null;
    expect(await listImportLeagues(lookup)).toEqual({ ok: false, error: "Sign in to import a trade." });
    expect(await listLeagueTrades("123", "555")).toEqual({ ok: false, error: "Sign in to import a trade." });
    expect(fn("lookupSleeperUser")).not.toHaveBeenCalled();
  });

  it("checks the league against the looked-up account", async () => {
    fn("sharedLeagueList").mockResolvedValue([sleeperLeague("999", "Other")]);
    fn("getSleeperLeaguesOrNull").mockResolvedValue([sleeperLeague("999", "Other")]);
    expect(await listLeagueTrades("123", "555")).toEqual({
      ok: false,
      error: "That league is not linked to the Sleeper account you looked up.",
    });
    expect(fn("sharedLeagueList")).toHaveBeenCalledWith("555", "2026");
  });

  it("spends the reader's own limit before Sleeper is asked about any league", async () => {
    kit.rpc = { data: false, error: null };
    const slow = { ok: false, error: "Slow down a moment and try that again." };
    expect(await listLeagueTrades("123", "555")).toEqual(slow);
    expect(
      await importAndAnalyze({ sleeperLeagueId: "123", sleeperTransactionId: "4", lookupUserId: "555" }),
    ).toEqual(slow);
    expect(kit.rpcCalls).toHaveLength(2);
    expect(fn("sharedLeagueList")).not.toHaveBeenCalled();
  });

  it("refuses an id that is not digits before anything else", async () => {
    for (const bad of ["", "5 5", "../x"]) {
      expect((await listLeagueTrades("123", bad)).ok).toBe(false);
      expect(
        (await importAndAnalyze({ sleeperLeagueId: "123", sleeperTransactionId: "4", lookupUserId: bad })).ok,
      ).toBe(false);
    }
    expect(kit.events).toEqual([]);
  });
});

describe("the rate-limit claim in the two metered import actions", () => {
  const sites = [
    {
      name: "listLeagueTrades",
      bucket: "signal_check_import_trades",
      max: 12,
      invalid: () => listLeagueTrades("not-digits"),
      invalidError: "Invalid league id.",
      run: () => listLeagueTrades("123"),
    },
    {
      name: "importAndAnalyze",
      bucket: "signal_check_import_analyze",
      max: 8,
      invalid: () => importAndAnalyze({ sleeperLeagueId: "123", sleeperTransactionId: "x" }),
      invalidError: "Invalid league or trade id.",
      run: () => importAndAnalyze({ sleeperLeagueId: "123", sleeperTransactionId: "456" }),
    },
  ];

  const BEFORE_CLAIM = [
    "loadSignalCheckSettings",
    "session",
    "loadSavedSleeperHandle",
  ];
  const REFUSED = { ok: false, error: "Slow down a moment and try that again." };

  for (const site of sites) {
    describe(site.name, () => {
      beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        fn("loadSavedSleeperHandle").mockResolvedValue(SAVED);
        fn("sharedLeagueList").mockResolvedValue([sleeperLeague("123", "Home league")]);
        fn("pulseLeague").mockResolvedValue({ ok: false });
      });

      it("validates the id shape before anything else", async () => {
        expect(await site.invalid()).toEqual({ ok: false, error: site.invalidError });
        expect(kit.events).toEqual([]);
      });

      it("claims before asking about a league Sleeper does not list under the handle", async () => {
        fn("sharedLeagueList").mockResolvedValue([sleeperLeague("999", "Other league")]);
        fn("getSleeperLeaguesOrNull").mockResolvedValue([sleeperLeague("999", "Other league")]);
        expect(await site.run()).toEqual({
          ok: false,
          error: "That league is not linked to your Sleeper account.",
        });
        expect(kit.events).toEqual([
          ...BEFORE_CLAIM,
          `rpc:${site.bucket}`,
          "sharedLeagueList",
          "getSleeperLeaguesOrNull",
        ]);
      });

      it("asks Sleeper once more before refusing, so a league joined just now is accepted", async () => {
        fn("sharedLeagueList").mockResolvedValue([sleeperLeague("999", "Other league")]);
        fn("getSleeperLeaguesOrNull").mockResolvedValue([sleeperLeague("123", "New league")]);
        await site.run();
        expect(fn("getSleeperLeaguesOrNull")).toHaveBeenCalledTimes(1);
        expect(fn("getSleeperLeaguesOrNull")).toHaveBeenCalledWith("sid-1", "2026");
        expect(kit.events).toContain("pulseLeague");
      });

      it("does not say the league is not theirs when that second request fails", async () => {
        fn("sharedLeagueList").mockResolvedValue([sleeperLeague("999", "Other league")]);
        fn("getSleeperLeaguesOrNull").mockResolvedValue(null);
        expect(await site.run()).toEqual({
          ok: false,
          error: "Sleeper did not answer, so we could not check that league. Try again in a moment.",
        });
        expect(kit.events).not.toContain("pulseLeague");
      });

      it("refuses, without saying the league is not theirs, when Sleeper did not answer", async () => {
        fn("sharedLeagueList").mockResolvedValue(null);
        expect(await site.run()).toEqual({
          ok: false,
          error: "Sleeper did not answer, so we could not check that league. Try again in a moment.",
        });
        expect(kit.events).toEqual([...BEFORE_CLAIM, `rpc:${site.bucket}`, "sharedLeagueList"]);
      });

      it("refuses a missing id fill the same way, before Sleeper is asked", async () => {
        fn("loadSavedSleeperHandle").mockResolvedValue({ ...SAVED, sleeperUserId: null });
        kit.rpc = { data: false, error: null };
        expect(await site.run()).toEqual(REFUSED);
        expect(kit.events).not.toContain("ensureSleeperUserId");
      });

      it(`claims ${site.bucket} at ${site.max} per 60 seconds before Sleeper is asked, and a refusal does no work`, async () => {
        kit.rpc = { data: false, error: null };
        expect(await site.run()).toEqual(REFUSED);
        expect(kit.onlyClaim()).toEqual(claimOf(site.bucket, site.max));
        expect(kit.events).toEqual([...BEFORE_CLAIM, `rpc:${site.bucket}`]);
      });

      it("fails closed when the limit cannot be evaluated", async () => {
        kit.rpc = { data: null, error: { message: "rpc down" } };
        expect(await site.run()).toEqual(REFUSED);
        expect(kit.events).toEqual([...BEFORE_CLAIM, `rpc:${site.bucket}`]);

        kit.events.length = 0;
        kit.actorThrows = true;
        expect(await site.run()).toEqual(REFUSED);
        expect(kit.events).toEqual(BEFORE_CLAIM);
      });

      it("pulses the league only after a granted claim", async () => {
        expect(await site.run()).toEqual({
          ok: false,
          error: "Could not load that league from Sleeper.",
        });
        expect(kit.events).toEqual([
          ...BEFORE_CLAIM,
          `rpc:${site.bucket}`,
          "sharedLeagueList",
          "pulseLeague",
        ]);
      });
    });
  }
});

describe("a saved account that could not be read", () => {
  it("asks for another try, and never for a username", async () => {
    fn("loadSavedSleeperHandle").mockImplementation(async (_client: unknown, options?: { onReadFailed: () => void }) => {
      options?.onReadFailed();
      return null;
    });
    const unread = {
      ok: false,
      error: "We could not read your saved Sleeper account right now. Try again in a moment.",
    };
    expect(await listImportLeagues()).toEqual(unread);
    expect(await listLeagueTrades("123456789")).toEqual(unread);
    expect(kit.events).not.toContain("sharedLeagueList");
    expect(kit.events).not.toContain("pulseLeague");
  });
});

describe("a league whose format could not be read", () => {
  const UNREAD = {
    ok: false,
    error: "We could not read the league format details just now. Please try again.",
  };
  const NONE = { ok: false, error: "FF Beacon does not publish values for this league's format yet." };
  const run = () => importAndAnalyze({ sleeperLeagueId: "123", sleeperTransactionId: "4" });

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(resolveFormat).mockReset();
    vi.mocked(supportedFormatCandidates).mockReset().mockResolvedValue([]);
    vi.mocked(mapToFormatSlug).mockReset().mockReturnValue("dynasty-ppr-std");
    fn("loadSavedSleeperHandle").mockResolvedValue(SAVED);
    fn("sharedLeagueList").mockResolvedValue([sleeperLeague("123", "Home league")]);
    fn("pulseLeague").mockResolvedValue({ ok: true, leagueRowId: "row" });
    kit.tables = {
      leagues: [{ id: "row", metadata: {} }],
      league_transactions: [{ league_id: "row", type: "trade", sleeper_transaction_id: "4", adds: {} }],
    };
  });

  it("says the read failed, not that the format has no values", async () => {
    vi.mocked(resolveFormat).mockRejectedValue(new Error("down"));
    expect(await run()).toEqual(UNREAD);
    // The failed read is not treated as "not there", so nothing else is tried.
    expect(supportedFormatCandidates).not.toHaveBeenCalled();
    expect(resolveFormat).toHaveBeenCalledWith(expect.anything(), "dynasty-ppr-std", { throwOnReadError: true });
  });

  it("says the read failed when the closest match cannot be read", async () => {
    vi.mocked(resolveFormat).mockResolvedValue(null);
    vi.mocked(supportedFormatCandidates).mockRejectedValue(new Error("down"));
    expect(await run()).toEqual(UNREAD);
  });

  it("still says there are no values when the reads answered with none", async () => {
    vi.mocked(resolveFormat).mockResolvedValue(null);
    expect(await run()).toEqual(NONE);
  });
});

describe("a league whose trades could not be read", () => {
  const TX = { league_id: "row", type: "trade", sleeper_transaction_id: "4", week: 3, adds: {}, draft_picks: [] };
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fn("loadSavedSleeperHandle").mockResolvedValue(SAVED);
    fn("sharedLeagueList").mockResolvedValue([sleeperLeague("123", "Home league")]);
    fn("pulseLeague").mockResolvedValue({ ok: true, leagueRowId: "row" });
    kit.tables = { league_transactions: [TX], rosters: [], league_users: [] };
  });

  it.each(["league_transactions", "rosters", "league_users"])(
    "says so when %s fails, never an empty list",
    async (table) => {
      kit.tables[table] = new Error("down");
      expect(await listLeagueTrades("123")).toEqual({
        ok: false,
        error: "Your trades could not be read just now. Please try again.",
      });
    },
  );

  it("still answers with an empty list when there are no trades", async () => {
    kit.tables.league_transactions = [];
    expect(await listLeagueTrades("123")).toEqual({ ok: true, trades: [] });
  });

  it.each(["leagues", "league_transactions"])(
    "does not say the trade is missing when %s fails",
    async (table) => {
      kit.tables.leagues = [{ id: "row", metadata: {} }];
      kit.tables[table] = new Error("down");
      expect(await importAndAnalyze({ sleeperLeagueId: "123", sleeperTransactionId: "4" })).toEqual({
        ok: false,
        error: "Your trades could not be read just now. Please try again.",
      });
    },
  );
});

describe("importAndAnalyze when the settings cannot be read", () => {
  it("refuses the run in place of using the defaults", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fn("loadSignalCheckSettings").mockRejectedValue(new Error("down"));
    expect(
      await importAndAnalyze({ sleeperLeagueId: "123", sleeperTransactionId: "456" }),
    ).toEqual({
      ok: false,
      error: "Something went wrong analyzing that trade. Please try again.",
    });
    expect(kit.events).toEqual(["loadSignalCheckSettings"]);
  });
});
