/**
 * What importAndAnalyze grades: it prepares a trade the way the league page
 * does (audit 3), refuses picks outside dynasty (audit 15) and reads a team
 * defense by its team code.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveSleeperPlayers = vi.hoisted(() => vi.fn());
const loadStartupPickIndex = vi.hoisted(() => vi.fn());
const runPipeline = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ allowsPicks: true }));

vi.mock("next/headers", async () => (await import("@/test/tool-action-kit")).mocks.nextHeaders);
vi.mock("@/lib/rate-limit-actor", async () => (await import("@/test/tool-action-kit")).mocks.rateLimitActor);
vi.mock("@/lib/sleeper", async () => (await import("@/test/tool-action-kit")).mocks.sleeper);
vi.mock("@/lib/sleeper-leagues/cached-league-list", () => ({
  getMemberLeagueListOrNull: async () => [{ league_id: "123" }],
}));
vi.mock("@/lib/sleeper-handle/resolve", async () => (await import("@/test/tool-action-kit")).mocks.handleResolve);
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: async () => true }));
vi.mock("@/lib/team-label", () => ({ formatTeamLabel: () => "Team" }));
vi.mock("@/lib/league-pulse", () => ({
  pulseLeague: async () => ({ ok: true, leagueRowId: "L" }),
  normalizeDraftPicks: (picks: unknown) => picks ?? [],
}));
vi.mock("@/lib/signal-check/settings", () => ({
  loadSignalCheckSettings: async () => ({ enabled: true, sleeperImportsEnabled: true }),
  loadActiveRuleset: async () => ({ rules: [], version: 1 }),
}));
vi.mock("@/lib/sleeper-to-format", () => ({
  deriveLeagueFormat: () => ({ league_type: "dynasty", scoring_type: "ppr" }),
  mapToFormatSlug: () => "dynasty-ppr-std",
  describeDerivedFormat: () => "",
  pickClosestSupportedFormat: () => null,
}));
vi.mock("@/lib/signal-check/format", () => ({
  resolveFormat: async () => ({ slug: "dynasty-ppr-std", display: "F", allowsPicks: state.allowsPicks }),
  supportedFormatCandidates: async () => [],
}));
vi.mock("@/lib/signal-check/values", () => ({
  buildValueResolver: async () => ({ resolver: { player: () => ({ sleeperId: "999" }) } }),
}));
vi.mock("@/lib/signal-check/pipeline", () => ({ runPipeline }));
vi.mock("@/lib/signal-check/freeze", () => ({ freezeAnalysis: vi.fn() }));
vi.mock("@/lib/signal-check/builder-view", () => ({
  toBuilderView: () => ({
    sides: [
      { side: "a", assets: [{ name: "Sent Player" }] },
      { side: "b", assets: [{ name: "Jane Doe" }] },
    ],
  }),
}));
vi.mock("@/lib/league-pick-position", () => ({
  buildPickPositionResolver: async () => ({ resolve: () => null }),
}));
vi.mock("@/lib/signal-check/errors", () => ({ SignalCheckError: class extends Error {} }));
vi.mock("@/lib/sleeper-player-lookup", () => ({ resolveSleeperPlayers }));
vi.mock("@/lib/league-startup-picks", () => ({
  loadStartupPickIndex,
  collectStartupPickQueries: () => [],
}));
vi.mock("@/lib/on-the-clock/board-loader", () => ({ loadRankedBoardCached: vi.fn() }));

const TABLES = vi.hoisted(() => ({
  leagues: { id: "L", metadata: {} },
  league_transactions: {} as Record<string, unknown>,
  rosters: [] as unknown[],
  league_users: [] as unknown[],
}));

vi.mock("@/lib/supabase/server", () => {
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "u" } } }) },
    from: (table: string) => {
      const result = () => ({ data: TABLES[table as keyof typeof TABLES], error: null });
      const chain: Record<string, unknown> = {
        then: (resolve: (v: unknown) => unknown) => Promise.resolve(resolve(result())),
        maybeSingle: async () => result(),
      };
      for (const op of ["select", "eq"]) chain[op] = () => chain;
      return chain;
    },
  };
  return { createClient: async () => client, createAdminClient: () => client };
});

import { importAndAnalyze } from "./import-actions";

const PICK = { season: 2027, round: 1, owner_id: 2, roster_id: 1 };

function store(adds: Record<string, number>, picks: unknown[] = []) {
  TABLES.league_transactions = {
    sleeper_transaction_id: "4",
    type: "trade",
    adds,
    draft_picks: picks,
    created_at_sleeper: "2026-05-01T00:00:00.000Z",
  };
}

const run = () =>
  importAndAnalyze({ sleeperLeagueId: "123", sleeperTransactionId: "4", lookupUserId: "555" });

beforeEach(() => {
  state.allowsPicks = true;
  resolveSleeperPlayers.mockReset();
  resolveSleeperPlayers.mockImplementation(async (_db: unknown, ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, { id: `player-${id}` }])),
  );
  loadStartupPickIndex.mockReset();
  loadStartupPickIndex.mockResolvedValue(null);
  runPipeline.mockReset();
  runPipeline.mockReturnValue({ unpricedCount: 0 });
});

const startupIndex = (substitution: unknown) => ({
  resolve: () => ({ substitution, label: "1.04" }),
  timingFor: () => "unknown",
});

describe("importAndAnalyze", () => {
  it("grades a startup pick as the player taken with it, and says so", async () => {
    store({ "11": 1 }, [PICK]);
    loadStartupPickIndex.mockResolvedValue(
      startupIndex({ kind: "player", playerId: "drafted", simulated: false }),
    );
    const result = await run();
    expect(runPipeline.mock.calls[0][0].input.sides.b).toEqual([
      { kind: "player", playerId: "drafted" },
    ]);
    expect(result).toMatchObject({
      ok: true,
      notices: ["The 2027 startup draft pick 1.04 is graded as Jane Doe, the player taken with it."],
      assetMeta: { b: [{ kind: "player", sleeperId: "999", round: 1 }] },
    });
  });

  it("refuses a startup pick it cannot resolve", async () => {
    store({ "11": 1 }, [PICK]);
    loadStartupPickIndex.mockResolvedValue(
      startupIndex({ kind: "unresolved", reason: "not-captured" }),
    );
    expect(await run()).toEqual({
      ok: false,
      error:
        "This trade includes a startup draft pick that we cannot match to a player yet, so Signal Check cannot grade it.",
    });
    expect(runPipeline).not.toHaveBeenCalled();
  });

  it("refuses a pick outside dynasty, never grading the players alone", async () => {
    state.allowsPicks = false;
    store({ "11": 1 }, [PICK]);
    expect(await run()).toEqual({
      ok: false,
      error:
        "This trade includes a draft pick. Signal Check values draft picks in dynasty leagues only, so it cannot grade this trade.",
    });
    expect(runPipeline).not.toHaveBeenCalled();
  });

  it("imports a trade with a team defense", async () => {
    store({ ATL: 1, "12": 2 });
    expect((await run()).ok).toBe(true);
    expect(resolveSleeperPlayers).toHaveBeenCalledWith(expect.anything(), ["12", "ATL"], {
      throwOnError: true,
    });
  });

  it("says a startup pick not yet made is graded as the projected player", async () => {
    store({ "11": 1 }, [PICK]);
    loadStartupPickIndex.mockResolvedValue(
      startupIndex({ kind: "player", playerId: "projected", simulated: true }),
    );
    expect(await run()).toMatchObject({
      ok: true,
      notices: [
        "The 2027 startup draft pick 1.04 has not been made yet, so it is graded as Jane Doe, the player projected to be taken there.",
      ],
    });
  });

  it("fails in words when the startup draft read fails, and grades nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    store({ "11": 1 }, [PICK]);
    loadStartupPickIndex.mockRejectedValue(new Error("boom"));
    expect(await run()).toEqual({ ok: false, error: "Something went wrong analyzing that trade." });
    expect(runPipeline).not.toHaveBeenCalled();
  });

  it("fails in words when the player read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    store({ "11": 1, "12": 2 });
    resolveSleeperPlayers.mockRejectedValue(new Error("boom"));
    expect(await run()).toEqual({ ok: false, error: "Something went wrong analyzing that trade." });
  });
});
