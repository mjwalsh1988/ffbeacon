/**
 * Coverage for lib/manager-pulse/load.ts.
 *
 * This does not try to exercise every read; it targets the things that are
 * easy to get wrong per the module's own brief: PostgREST's silent 1000-row
 * truncation, `.in()` chunking at 200, the trade margin sign flip (the
 * highest-value test in this file, since a sign error there inverts every
 * trading figure downstream), and the several places a missing row must stay
 * absent rather than becoming an invented zero or an empty array.
 *
 * lib/league-signal-check.ts's analyzeLeagueTrades is mocked: it is owned by
 * another module and already has its own tests, and this file only needs to
 * verify what load.ts DOES with whatever that function returns.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { DEFAULT_MANAGER_PULSE_SETTINGS } from "./default-settings";

const analyzeLeagueTrades = vi.fn();

vi.mock("@/lib/league-signal-check", () => ({
  analyzeLeagueTrades: (...args: unknown[]) => analyzeLeagueTrades(...args),
}));

const { loadManagerPulseInput } = await import("./load");
const { currentNflSeason } = await import("@/lib/nfl-season");

/* -------------------------------------------------------------------------- */
/* A generic Supabase mock: every method narrows an in-memory array; the      */
/* chain resolves either at `.range()` (paged reads) or when awaited         */
/* directly (a query with no `.range()` call, e.g. the `.or()` player map).   */
/* -------------------------------------------------------------------------- */

type Row = Record<string, unknown>;

function makeQueryBuilder(sourceRows: Row[]) {
  let result = sourceRows;
  // Loosely typed on purpose: this stands in for a PostgREST query builder
  // whose real type is a long generic chain that adds nothing here. Every
  // method narrows `result`; `.range()` resolves a page and `.then()` makes
  // the builder itself awaitable for chains that never call `.range()`.
  const builder: Record<string, (...args: never[]) => unknown> = {
    select: () => builder,
    eq: (col: string, val: unknown) => {
      result = result.filter((r) => r[col] === val);
      return builder;
    },
    in: (col: string, vals: unknown[]) => {
      result = result.filter((r) => vals.includes(r[col]));
      return builder;
    },
    order: (col: string, opts?: { ascending?: boolean }) => {
      if (opts?.ascending === false) {
        result = [...result].sort((a, b) => Number(b[col]) - Number(a[col]));
      }
      if (col === "id") {
        result = [...result].sort((a, b) => (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
      }
      return builder;
    },
    lte: (col: string, val: number) => {
      result = result.filter((r) => Number(r[col]) <= val);
      return builder;
    },
    gte: (col: string, val: number) => {
      result = result.filter((r) => Number(r[col]) >= val);
      return builder;
    },
    maybeSingle: () => Promise.resolve({ data: result[0] ?? null, error: null }),
    // Keyset paging: `id > after`, compared the way the ordering above sorts.
    gt: (col: string, val: unknown) => {
      result = result.filter((r) => String(r[col]) > String(val));
      return builder;
    },
    // `.limit()` stays chainable (a later `.gt()` can still narrow), and the
    // cap is applied when the builder is awaited, as PostgREST would.
    limit: (n: number) => {
      cap = n;
      return builder;
    },
    // The one OR clause the loader sends: players by Sleeper id.
    or: (clause: string) => {
      const ids = clause.split(",").map((part) => part.slice("external_ids->>sleeper.eq.".length));
      result = result.filter((r) => ids.includes(String((r.external_ids as Row | null)?.sleeper)));
      return builder;
    },
    // PostgREST returns at most 1000 rows, whatever range is asked for.
    range: (from: number, to: number) =>
      Promise.resolve({ data: result.slice(from, Math.min(to + 1, from + 1000)), error: null }),
    then: (
      onfulfilled?: ((v: { data: Row[]; error: null }) => unknown) | null,
    ) =>
      Promise.resolve({ data: result.slice(0, Math.min(cap ?? 1000, 1000)), error: null }).then(
        onfulfilled ?? undefined,
      ),
  };
  let cap: number | null = null;
  return builder;
}

/** Every fixture row gets an `id` if it lacks one, zero-padded so string order
 *  is insertion order, because the keyset reads walk on it. */
function withIds(table: string, rows: Row[]): Row[] {
  return rows.map((r, i) => ("id" in r ? r : { ...r, id: `${table}-${String(i).padStart(6, "0")}` }));
}

function fakeClient(tables: Record<string, Row[]>): SupabaseClient<Database> {
  const seeded = Object.fromEntries(Object.entries(tables).map(([t, rows]) => [t, withIds(t, rows)]));
  return {
    from: (table: string) => makeQueryBuilder(seeded[table] ?? []),
  } as unknown as SupabaseClient<Database>;
}

function baseParams(overrides: Partial<Parameters<typeof loadManagerPulseInput>[1]> = {}) {
  return {
    sleeperUserId: "user-1",
    handle: "TestManager",
    avatarUrl: null,
    seasonFrom: 2023,
    seasonTo: 2026,
    settings: DEFAULT_MANAGER_PULSE_SETTINGS,
    leagueSeasons: [] as Array<{
      sleeperLeagueId: string;
      season: number;
      category: "dynasty" | "redraft" | "best-ball-dynasty" | "best-ball-redraft" | null;
      leagueName: string | null;
    }>,
    leagueSeasonsSkipped: 0,
    ...overrides,
  };
}

function leagueRow(overrides: Partial<Row> = {}): Row {
  return {
    id: "league-row-1",
    sleeper_league_id: "sleeper-league-1",
    season: 2026,
    name: "Test League",
    status: "complete",
    total_rosters: 10,
    roster_positions: [],
    metadata: {},
    ...overrides,
  };
}

function rosterRow(overrides: Partial<Row> = {}): Row {
  return {
    league_id: "league-row-1",
    sleeper_roster_id: 1,
    owner_user_id: "someone-else",
    co_owners: [],
    wins: 0,
    losses: 0,
    ties: 0,
    points_for: 0,
    points_against: 0,
    ...overrides,
  };
}

afterEach(() => {
  analyzeLeagueTrades.mockReset();
});

describe("pagination past the 1000-row PostgREST cap", () => {
  it("issues a second request when the first page comes back full", async () => {
    const filler = Array.from({ length: 1000 }, (_, i) => rosterRow({ sleeper_roster_id: i + 100, owner_user_id: `filler-${i}` }));
    const targetRoster = rosterRow({ sleeper_roster_id: 999, owner_user_id: "user-1", wins: 7 });

    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [...filler, targetRoster],
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    // The manager's roster only exists on the 1001st row, past the first
    // 1000-row page. Finding it proves the second `.range()` request ran.
    expect(result.leagueSeasons).toHaveLength(1);
    expect(result.leagueSeasons[0].rosterId).toBe(999);
    expect(result.leagueSeasons[0].wins).toBe(7);
  });
});

describe("in() chunking at 200", () => {
  it("merges results across more than one 200-id chunk", async () => {
    const count = 250;
    const leagues: Row[] = [];
    const rosters: Row[] = [];
    const leagueSeasonsParam: Array<{
      sleeperLeagueId: string;
      season: number;
      category: "dynasty";
      leagueName: string | null;
    }> = [];

    for (let i = 0; i < count; i += 1) {
      const sleeperLeagueId = `sleeper-league-${i}`;
      leagues.push(
        leagueRow({ id: `league-row-${i}`, sleeper_league_id: sleeperLeagueId, season: 2026 }),
      );
      rosters.push(
        rosterRow({ league_id: `league-row-${i}`, sleeper_roster_id: 1, owner_user_id: "user-1" }),
      );
      leagueSeasonsParam.push({ sleeperLeagueId, season: 2026, category: "dynasty", leagueName: null });
    }

    const client = fakeClient({ leagues, rosters });
    const result = await loadManagerPulseInput(
      client,
      baseParams({ leagueSeasons: leagueSeasonsParam }),
    );

    // 250 ids only resolve fully if both the first 200-id chunk and the
    // trailing 50-id chunk were requested and merged.
    expect(result.leagueSeasons).toHaveLength(count);
  });
});

describe("draft picks past the 1000-row cap, across several chunks", () => {
  it("loses and repeats none", async () => {
    // 25 drafts is three chunks of ten; a full chunk holds 1,200 picks.
    const drafts = Array.from({ length: 25 }, (_, d) => `draft-${String(d).padStart(2, "0")}`);
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [rosterRow({ sleeper_roster_id: 1, owner_user_id: "user-1" })],
      league_drafts: drafts.map((id) => ({
        league_id: "league-row-1",
        sleeper_draft_id: id,
        season: 2026,
        type: "snake",
        start_time: null,
        settings: {},
        metadata: {},
      })),
      draft_selections: drafts.flatMap((id) =>
        Array.from({ length: 120 }, (_, i) => ({
          sleeper_draft_id: id,
          pick_no: i + 1,
          round: 1,
          roster_id: 1,
          player_id: null,
          sleeper_player_id: null,
          is_keeper: false,
          player_pool: null,
          format_slug: null,
        })),
      ),
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "redraft", leagueName: null },
        ],
      }),
    );

    expect(result.picks).toHaveLength(3000);
    expect(new Set(result.picks.map((p) => `${p.sleeperDraftId}|${p.pickNo}`)).size).toBe(3000);
    expect(result.drafts.map((d) => d.totalPicks)).toEqual(drafts.map(() => 120));
  });
});

describe("one league whose trades cannot be read", () => {
  it("keeps the other leagues' trades and counts the one that failed", async () => {
    const numbers = [1, 2, 3];
    const client = fakeClient({
      leagues: numbers.map((n) => leagueRow({ id: `row-${n}`, sleeper_league_id: `lg-${n}` })),
      rosters: numbers.map((n) =>
        rosterRow({ id: `roster-${n}`, league_id: `row-${n}`, sleeper_roster_id: 1, owner_user_id: "user-1" }),
      ),
      league_transactions: numbers.map((n) => ({
        league_id: `row-${n}`,
        sleeper_transaction_id: `txn-${n}`,
        season: 2026,
        week: 3,
        type: "trade",
        status: "complete",
        adds: { "9001": 1, "9002": 2 },
        drops: {},
        draft_picks: [],
        roster_ids: [1, 2],
        metadata: {},
        created_at_sleeper: "2026-10-01T00:00:00.000Z",
      })),
    });
    analyzeLeagueTrades.mockImplementation(async (_admin: unknown, args: { leagueRowId: string }) => {
      if (args.leagueRowId === "row-2") throw new Error("canceling statement due to statement timeout");
      return { enabled: false, results: new Map() };
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: numbers.map((n) => ({
          sleeperLeagueId: `lg-${n}`,
          season: 2026,
          category: "dynasty" as const,
          leagueName: null,
        })),
      }),
    );

    expect(result.leagueSeasonsTradesFailed).toBe(1);
    // Trade grades are kept in the report, so a failed read must throw.
    expect(analyzeLeagueTrades.mock.calls[0]![1]).toMatchObject({ throwOnReadError: true });
    expect(result.trades.map((t) => t.sleeperLeagueId).sort()).toEqual(["lg-1", "lg-3"]);
    expect(result.moves).toHaveLength(3);
  });
});

describe("trade margin sign, from the manager's own seat", () => {
  it("is negative when the manager is the losing side", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [
        rosterRow({ sleeper_roster_id: 1, owner_user_id: "user-1" }),
        rosterRow({ sleeper_roster_id: 2, owner_user_id: "user-2" }),
      ],
      league_users: [
        { league_id: "league-row-1", sleeper_user_id: "user-1", display_name: "Manager A" },
        { league_id: "league-row-1", sleeper_user_id: "user-2", display_name: "Manager B" },
      ],
      league_transactions: [
        {
          league_id: "league-row-1",
          sleeper_transaction_id: "txn-1",
          season: 2026,
          week: 3,
          type: "trade",
          status: "complete",
          // Player 9001 goes to roster 1 (the manager); player 9002 goes to
          // roster 2 (the counterparty, i.e. what the manager gave up).
          adds: { "9001": 1, "9002": 2 },
          drops: { "9001": 2, "9002": 1 },
          draft_picks: [],
          roster_ids: [1, 2],
          metadata: {},
          created_at_sleeper: "2026-10-01T00:00:00.000Z",
        },
      ],
      players: [
        { id: "player-a", external_ids: { sleeper: "9001" } },
        { id: "player-b", external_ids: { sleeper: "9002" } },
      ],
    });

    analyzeLeagueTrades.mockResolvedValue({
      enabled: true,
      formatDisplay: "Dynasty PPR Superflex",
      formatNotice: null,
      results: new Map([
        [
          "txn-1",
          {
            view: {
              winnerSide: "b", // roster 2, the counterparty, wins the trade
              marginPct: 12.5,
              verdictLabel: "Manager B wins",
              sides: [
                { side: "a", total: 100 },
                { side: "b", total: 130 },
              ],
              hasMissingValues: false,
              hasBlendedPicks: false,
              hasEstimatedPicks: false,
            },
            assetMeta: {
              a: [{ kind: "player", sleeperId: "9001", round: null }],
              b: [{ kind: "player", sleeperId: "9002", round: null }],
            },
            startup: null,
          },
        ],
      ]),
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.trades).toHaveLength(1);
    const trade = result.trades[0];
    // Roster 1 (the manager, side "a") lost, so the manager's own margin is
    // the NEGATIVE of the graded 12.5% margin, not the raw figure.
    expect(trade.marginPct).toBe(-12.5);
    expect(trade.valueIn).toBe(100);
    expect(trade.valueOut).toBe(130);
    expect(trade.incomingPlayerIds).toEqual(["player-a"]);
    expect(trade.outgoingPlayerIds).toEqual(["player-b"]);
  });

  it("is positive when the manager is the winning side", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [
        rosterRow({ sleeper_roster_id: 1, owner_user_id: "user-1" }),
        rosterRow({ sleeper_roster_id: 2, owner_user_id: "user-2" }),
      ],
      league_users: [],
      league_transactions: [
        {
          league_id: "league-row-1",
          sleeper_transaction_id: "txn-2",
          season: 2026,
          week: 3,
          type: "trade",
          status: "complete",
          adds: { "9001": 1, "9002": 2 },
          drops: { "9001": 2, "9002": 1 },
          draft_picks: [],
          roster_ids: [1, 2],
          metadata: {},
          created_at_sleeper: "2026-10-01T00:00:00.000Z",
        },
      ],
      players: [
        { id: "player-a", external_ids: { sleeper: "9001" } },
        { id: "player-b", external_ids: { sleeper: "9002" } },
      ],
    });

    analyzeLeagueTrades.mockResolvedValue({
      enabled: true,
      formatDisplay: "Dynasty PPR Superflex",
      formatNotice: null,
      results: new Map([
        [
          "txn-2",
          {
            view: {
              winnerSide: "a", // roster 1, the manager, wins
              marginPct: 9,
              verdictLabel: "Manager A wins",
              sides: [
                { side: "a", total: 140 },
                { side: "b", total: 110 },
              ],
              hasMissingValues: false,
              hasBlendedPicks: false,
              hasEstimatedPicks: false,
            },
            assetMeta: {
              a: [{ kind: "player", sleeperId: "9001", round: null }],
              b: [{ kind: "player", sleeperId: "9002", round: null }],
            },
            startup: null,
          },
        ],
      ]),
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.trades).toHaveLength(1);
    expect(result.trades[0].marginPct).toBe(9);
  });
});

describe("ungraded trades", () => {
  it("are still included, with a null margin rather than a zero", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [
        rosterRow({ sleeper_roster_id: 1, owner_user_id: "user-1" }),
        rosterRow({ sleeper_roster_id: 2, owner_user_id: "user-2" }),
      ],
      league_transactions: [
        {
          league_id: "league-row-1",
          sleeper_transaction_id: "txn-3",
          season: 2026,
          week: 4,
          type: "trade",
          status: "complete",
          adds: { "9001": 1, "9002": 2 },
          drops: { "9001": 2, "9002": 1 },
          draft_picks: [],
          roster_ids: [1, 2],
          metadata: {},
          created_at_sleeper: "2026-10-08T00:00:00.000Z",
        },
      ],
      players: [
        { id: "player-a", external_ids: { sleeper: "9001" } },
        { id: "player-b", external_ids: { sleeper: "9002" } },
      ],
    });

    // Signal Check graded nothing for this league (e.g. format unresolved),
    // so the results map comes back empty.
    analyzeLeagueTrades.mockResolvedValue({
      enabled: true,
      formatDisplay: null,
      formatNotice: null,
      results: new Map(),
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.trades).toHaveLength(1);
    const trade = result.trades[0];
    expect(trade.marginPct).toBeNull();
    expect(trade.valueIn).toBeNull();
    expect(trade.valueOut).toBeNull();
    expect(trade.verdictLabel).toBeNull();
  });
});

describe("ledger absence", () => {
  it("leaves a league-season with no cache row out of ledgers, not present at zero", async () => {
    const client = fakeClient({
      leagues: [
        leagueRow({ id: "league-row-1", sleeper_league_id: "sleeper-league-1" }),
        leagueRow({ id: "league-row-2", sleeper_league_id: "sleeper-league-2" }),
      ],
      rosters: [
        rosterRow({ league_id: "league-row-1", sleeper_roster_id: 1, owner_user_id: "user-1" }),
        rosterRow({ league_id: "league-row-2", sleeper_roster_id: 5, owner_user_id: "user-1" }),
      ],
      // Only league-row-1 has a stored ledger row.
      league_manager_ledger_cache: [
        {
          league_id: "league-row-1",
          season: 2026,
          sleeper_roster_id: 1,
          weeks_graded: 10,
          lineup_efficiency: 0.9,
          waiver_moves: 2,
          waiver_hits: 1,
          waiver_faab_spent: 15,
          waiver_points_started: 40,
          waiver_points_on_roster: 55,
          wins_left_on_bench: 1,
          best_lineup_wins: 8,
          best_lineup_losses: 2,
          best_lineup_ties: 0,
          efficiency_rank: 2,
          scoring_rank: 3,
        },
      ],
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
          { sleeperLeagueId: "sleeper-league-2", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.leagueSeasons).toHaveLength(2);
    expect(result.ledgers).toHaveLength(1);
    expect(result.ledgers[0].sleeperLeagueId).toBe("sleeper-league-1");
    expect(result.ledgers.some((l) => l.sleeperLeagueId === "sleeper-league-2")).toBe(false);
  });
});

describe("league logo", () => {
  it("lifts the avatar id out of the stored Sleeper object", async () => {
    const client = fakeClient({
      leagues: [leagueRow({ metadata: { avatar: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4" } })],
      rosters: [rosterRow({ sleeper_roster_id: 1, owner_user_id: "user-1" })],
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.leagueSeasons[0].avatar).toBe("a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4");
  });

  it("gives null when the stored object carries no avatar", async () => {
    const client = fakeClient({
      leagues: [leagueRow({ metadata: {} })],
      rosters: [rosterRow({ sleeper_roster_id: 1, owner_user_id: "user-1" })],
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.leagueSeasons[0].avatar).toBeNull();
  });
});

describe("bracket absence", () => {
  it("gives null champion, runner-up and playoff ids when no bracket is stored, never empty arrays", async () => {
    const client = fakeClient({
      leagues: [leagueRow({ metadata: {} })], // no `brackets` key at all
      rosters: [rosterRow({ sleeper_roster_id: 1, owner_user_id: "user-1" })],
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.leagueSeasons).toHaveLength(1);
    const season = result.leagueSeasons[0];
    expect(season.championRosterId).toBeNull();
    expect(season.runnerUpRosterId).toBeNull();
    expect(season.playoffRosterIds).toBeNull();
    expect(season.finish).toBeNull();
  });
});

describe("roster not found", () => {
  it("skips a league-season where the manager's roster cannot be matched", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [
        rosterRow({ sleeper_roster_id: 1, owner_user_id: "somebody-else", co_owners: [] }),
        rosterRow({ sleeper_roster_id: 2, owner_user_id: "another-person", co_owners: ["a-different-user"] }),
      ],
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.leagueSeasons).toHaveLength(0);
  });

  it("still finds the roster when the manager is a co-owner rather than the primary owner", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [rosterRow({ sleeper_roster_id: 1, owner_user_id: "somebody-else", co_owners: ["user-1"] })],
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.leagueSeasons).toHaveLength(1);
    expect(result.leagueSeasons[0].rosterId).toBe(1);
  });

  it("takes the roster the manager owns over an earlier one they co-own", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [
        rosterRow({ sleeper_roster_id: 1, owner_user_id: "somebody-else", co_owners: ["user-1"] }),
        rosterRow({ sleeper_roster_id: 2, owner_user_id: "user-1", co_owners: [] }),
      ],
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.leagueSeasons[0].rosterId).toBe(2);
  });
});

describe("a league we do not hold", () => {
  it("is skipped entirely rather than appearing as a stub row", async () => {
    const client = fakeClient({ leagues: [], rosters: [] });

    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          { sleeperLeagueId: "unknown-league", season: 2026, category: "dynasty", leagueName: null },
        ],
      }),
    );

    expect(result.leagueSeasons).toHaveLength(0);
  });
});

describe("a failed read", () => {
  it("throws rather than returning an empty report", async () => {
    const throwingClient = {
      from: () => ({
        select: () => {
          throw new Error("connection refused");
        },
      }),
    } as unknown as SupabaseClient<Database>;

    await expect(
      loadManagerPulseInput(
        throwingClient,
        baseParams({
          leagueSeasons: [
            { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
          ],
        }),
      ),
    ).rejects.toThrow("connection refused");
  });

  it("throws when a later page errors, instead of returning the rows so far", async () => {
    const filler = Array.from({ length: 1000 }, (_, i) =>
      rosterRow({ sleeper_roster_id: i + 100, owner_user_id: `filler-${i}` }),
    );
    const base = fakeClient({ leagues: [leagueRow()], rosters: filler });
    const client = {
      from: (table: string) => {
        const builder = (base as unknown as { from: (t: string) => Record<string, unknown> }).from(table);
        if (table !== "rosters") return builder;
        // The second page of rosters fails.
        const range = builder.range as (from: number, to: number) => unknown;
        builder.range = (from: number, to: number) =>
          from === 0
            ? range(from, to)
            : Promise.resolve({ data: null, error: { message: "statement timeout" } });
        return builder;
      },
    } as unknown as SupabaseClient<Database>;

    await expect(
      loadManagerPulseInput(
        client,
        baseParams({
          leagueSeasons: [
            { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "dynasty", leagueName: null },
          ],
        }),
      ),
    ).rejects.toThrow("statement timeout");
  });
});

const ONE_SEASON = [
  { sleeperLeagueId: "sleeper-league-1", season: 2026, category: "redraft" as const, leagueName: null },
];

describe("team defenses in roster moves", () => {
  it("keeps a team-code id and ignores a code that is not a team", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [rosterRow({ owner_user_id: "user-1" })],
      league_transactions: [
        {
          league_id: "league-row-1",
          sleeper_transaction_id: "txn-def",
          season: 2026,
          week: 3,
          type: "free_agent",
          status: "complete",
          adds: { ATL: 1, XYZ: 1 },
          drops: { "9001": 1 },
          draft_picks: [],
          roster_ids: [1],
          metadata: {},
          created_at_sleeper: null,
        },
      ],
      players: [
        { id: "def-atl", external_ids: { sleeper: "ATL" }, position: "DEF" },
        { id: "player-a", external_ids: { sleeper: "9001" }, position: "WR" },
      ],
    });

    const result = await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }));

    expect(result.moves[0].addedPlayerIds).toEqual(["def-atl"]);
    expect(result.moves[0].droppedPlayerIds).toEqual(["player-a"]);
  });
});

describe("the avoid pool", () => {
  const rate = (sid: string, playerId: string, rostered: number, season = 2026, total = 1000) => ({
    season,
    sleeper_player_id: sid,
    player_id: playerId,
    leagues_rostered: rostered,
    leagues_total: total,
  });

  it("comes from the whole site, leaving out stored roster players", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [rosterRow({ owner_user_id: "user-1", player_ids: ["100"], taxi_ids: null })],
      player_roster_rates: [rate("100", "held", 900), rate("200", "never", 800), rate("300", "rare", 100)],
      players: [
        { id: "held", external_ids: { sleeper: "100" }, position: "WR", rookie_year: "2019" },
        { id: "never", external_ids: { sleeper: "200" }, position: "RB", rookie_year: "2020" },
        { id: "rare", external_ids: { sleeper: "300" }, position: "TE", rookie_year: "2020" },
      ],
    });

    const result = await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }));

    expect(result.everRosteredSleeperIds).toEqual(["100"]);
    expect(result.avoidPool?.map((p) => p.playerId)).toEqual(["never"]);
    expect(result.avoidPool?.[0]).toMatchObject({ leagueWideRosterRate: 0.8, firstNflSeason: 2020 });
    expect(result.leagueSeasons[0].hasPlayers).toBe(true);
    // Held, so counted as rostered. The one never held is not among them.
    expect(result.rosteredPlayers).toEqual([
      { sleeperLeagueId: "sleeper-league-1", season: 2026, playerIds: ["held"] },
    ]);
    expect(Object.keys(result.players)).toEqual(["held"]);
  });

  it("marks a league-season with nothing in it", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [rosterRow({ owner_user_id: "user-1", player_ids: [] })],
    });

    const result = await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }));

    expect(result.leagueSeasons[0].hasPlayers).toBe(false);
  });

  it("falls back to the season before when the newest holds too few leagues", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [rosterRow({ owner_user_id: "user-1" })],
      player_roster_rates: [rate("100", "early", 3, 2027, 3), rate("200", "settled", 900, 2026, 1742)],
      players: [
        { id: "early", external_ids: { sleeper: "100" }, position: "WR" },
        { id: "settled", external_ids: { sleeper: "200" }, position: "RB" },
      ],
    });

    const result = await loadManagerPulseInput(
      client,
      baseParams({ seasonTo: 2027, leagueSeasons: ONE_SEASON }),
    );

    expect(result.avoidPool?.map((p) => p.playerId)).toEqual(["settled"]);
    // The season the shares were counted in, not the one asked for.
    expect(result.avoidSeason).toBe(2026);
  });

  it.each([
    ["a rookie year", { rookie_year: "2019", draft_year: 2018, years_experience: 1 }, 2019],
    ["a draft year", { rookie_year: null, draft_year: 2018, years_experience: 1 }, 2018],
    ["nothing", { rookie_year: null, draft_year: null, years_experience: null }, null],
    ["years of experience", { rookie_year: "0", draft_year: null, years_experience: 0 }, Number(currentNflSeason())],
  ])("reads the first NFL season from %s", async (_label, fields, expected) => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [rosterRow({ owner_user_id: "user-1" })],
      player_roster_rates: [rate("200", "p", 900)],
      players: [{ id: "p", external_ids: { sleeper: "200" }, position: "RB", ...fields }],
    });

    const result = await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }));

    expect(result.avoidPool?.[0].firstNflSeason).toBe(expected);
  });

  it("takes a manager's own player share from the share of teams, not of leagues", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [rosterRow({ owner_user_id: "user-1" })],
      league_transactions: [
        {
          league_id: "league-row-1",
          sleeper_transaction_id: "t",
          season: 2026,
          week: 1,
          type: "free_agent",
          status: "complete",
          adds: { "200": 1 },
          drops: {},
          draft_picks: [],
          roster_ids: [1],
          metadata: {},
          created_at_sleeper: null,
        },
      ],
      player_roster_exposure: [{ sleeper_player_id: "200", roster_rate: 0.07 }],
      player_roster_rates: [rate("200", "p", 900)],
      players: [{ id: "p", external_ids: { sleeper: "200" }, position: "RB" }],
    });

    const result = await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }));

    expect(result.players.p.leagueWideRosterRate).toBe(0.07);
    expect(result.avoidPool).toEqual([]);
  });

  it.each(["player_roster_rates", "player_roster_exposure", "format_configs", "source_registry"])(
    "throws when the %s read fails",
    async (failing) => {
      const base = fakeClient({
        leagues: [leagueRow()],
        rosters: [rosterRow({ owner_user_id: "user-1" })],
        league_transactions: [
          {
            league_id: "league-row-1",
            sleeper_transaction_id: "t",
            season: 2026,
            week: 1,
            type: "free_agent",
            status: "complete",
            adds: { "200": 1 },
            drops: {},
            draft_picks: [],
            roster_ids: [1],
            metadata: {},
            created_at_sleeper: null,
          },
        ],
        players: [{ id: "p", external_ids: { sleeper: "200" }, position: "RB" }],
      });
      const failed = { data: null, error: { message: `${failing} is down` } };
      const broken: Record<string, unknown> = new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (prop === "then") return (ok: (v: unknown) => unknown) => Promise.resolve(failed).then(ok);
            if (prop === "maybeSingle" || prop === "range") return () => Promise.resolve(failed);
            return () => broken;
          },
        },
      );
      const from = (base as unknown as { from: (t: string) => unknown }).from;
      const client = {
        from: (table: string) => (table === failing ? broken : from(table)),
      } as unknown as SupabaseClient<Database>;

      await expect(
        loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON })),
      ).rejects.toThrow(`${failing} is down`);
    },
  );

  it("pages past the 1000-row cap", async () => {
    const ids = Array.from({ length: 1200 }, (_, i) => String(1000 + i));
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [rosterRow({ owner_user_id: "user-1" })],
      player_roster_rates: ids.map((sid) => rate(sid, `p-${sid}`, 900)),
      players: ids.map((sid) => ({ id: `p-${sid}`, external_ids: { sleeper: sid }, position: "WR" })),
    });

    const result = await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }));

    expect(result.avoidPool).toHaveLength(1200);
  });
});

describe("where a season finished", () => {
  const winners = [
    { r: 1, m: 1, t1: 1, t2: 4, w: 1, l: 4 },
    { r: 1, m: 2, t1: 2, t2: 3, w: 2, l: 3 },
    { r: 2, m: 3, t1: 1, t2: 2, t1_from: { w: 1 }, t2_from: { w: 2 }, w: 1, l: 2, p: 1 },
    { r: 2, m: 4, t1: 4, t2: 3, t1_from: { l: 1 }, t2_from: { l: 2 }, w: 3, l: 4, p: 3 },
  ];
  /** Six teams, roster 1 the best record and 6 the worst, four in the playoffs. */
  async function finishOf(rosterId: number, opts: { bracket?: unknown; teamsHeld?: number } = {}) {
    const teams = Array.from({ length: opts.teamsHeld ?? 6 }, (_, i) => i + 1);
    const client = fakeClient({
      leagues: [
        leagueRow({
          total_rosters: 6,
          metadata: {
            settings: { playoff_teams: 4, playoff_type: 0 },
            brackets: { winners: opts.bracket === undefined ? winners : opts.bracket, losers: [] },
          },
        }),
      ],
      rosters: teams.map((id) =>
        rosterRow({
          sleeper_roster_id: id,
          owner_user_id: id === rosterId ? "user-1" : `user-x${id}`,
          wins: 14 - id,
          losses: id,
          points_for: 2000 - id,
        }),
      ),
    });
    const result = await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }));
    return result.leagueSeasons[0].finish;
  }

  it.each([
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 5],
    [6, 6],
  ])("places roster %i at %i", async (rosterId, place) => {
    expect(await finishOf(rosterId)).toBe(place);
  });

  it("knows no place before the title game, without a bracket, or with teams missing", async () => {
    const unplayed = winners.map((m) => (m.p === 1 ? { ...m, w: null, l: null } : m));
    expect(await finishOf(6, { bracket: unplayed })).toBeNull();
    expect(await finishOf(6, { bracket: null })).toBeNull();
    expect(await finishOf(5, { teamsHeld: 5 })).toBeNull();
  });
});

describe("points ranks", () => {
  it.each([
    ["ranks a season with games in it", 3, { 1: 2, 2: 1 }],
    ["has none for a season nobody has played", 0, {}],
  ])("%s", async (_label, wins, expected) => {
    const points = wins > 0 ? [900, 1000] : [0, 0];
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [
        rosterRow({ sleeper_roster_id: 1, owner_user_id: "user-1", wins, points_for: points[0] }),
        rosterRow({ sleeper_roster_id: 2, owner_user_id: "user-2", points_for: points[1] }),
      ],
    });
    const result = await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }));
    expect(result.leagueSeasons[0].pointsForRankByRoster).toEqual(expected);
  });
});

describe("a trade between three teams", () => {
  it("counts what the manager gave up and names both partners", async () => {
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [1, 2, 3].map((n) =>
        rosterRow({ sleeper_roster_id: n, owner_user_id: `user-${n}` }),
      ),
      league_users: [2, 3].map((n) => ({
        league_id: "league-row-1",
        sleeper_user_id: `user-${n}`,
        display_name: `Manager ${n}`,
      })),
      league_transactions: [
        {
          league_id: "league-row-1",
          sleeper_transaction_id: "three",
          season: 2026,
          week: 3,
          type: "trade",
          status: "complete",
          adds: { "9001": 1, "9002": 2, "9003": 3 },
          drops: { "9001": 3, "9002": 1, "9003": 2 },
          draft_picks: [],
          roster_ids: [1, 2, 3],
          created_at_sleeper: null,
        },
      ],
      players: ["9001", "9002", "9003"].map((sid) => ({ id: `p-${sid}`, external_ids: { sleeper: sid } })),
    });
    analyzeLeagueTrades.mockResolvedValue({ enabled: false, results: new Map() });

    const result = await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }));

    expect(result.trades[0].incomingPlayerIds).toEqual(["p-9001"]);
    expect(result.trades[0].outgoingPlayerIds).toEqual(["p-9002"]);
    expect([...result.trades[0].counterpartyUserIds].sort()).toEqual(["user-2", "user-3"]);
    expect(result.handles).toMatchObject({ "user-2": "Manager 2", "user-3": "Manager 3" });
  });
});

describe("weekly lineups", () => {
  const week = (leagueRowId: string, rosterId: number, n: number, isFinal: boolean, starters: string[]) => ({
    league_id: leagueRowId,
    sleeper_roster_id: rosterId,
    week: n,
    is_final: isFinal,
    starter_ids: starters,
  });

  it("counts an empty spot only in a finished week, and only on the manager's own team", async () => {
    const client = fakeClient({
      leagues: [
        leagueRow({ status: "in_season" }),
        leagueRow({ id: "league-row-2", sleeper_league_id: "sleeper-league-2" }),
      ],
      rosters: [
        rosterRow({ sleeper_roster_id: 1, owner_user_id: "user-1" }),
        rosterRow({ league_id: "league-row-2", sleeper_roster_id: 2, owner_user_id: "user-1" }),
      ],
      league_matchups: [
        week("league-row-1", 1, 1, true, ["1", "0"]),
        week("league-row-1", 1, 2, false, ["0"]),
        // Roster 2 is the manager's in the other league, not in this one.
        week("league-row-1", 2, 1, true, ["0"]),
        week("league-row-1", 2, 9, true, ["0"]),
        week("league-row-2", 2, 1, true, ["1"]),
      ],
    });
    const result = await loadManagerPulseInput(
      client,
      baseParams({
        leagueSeasons: [
          ...ONE_SEASON,
          { sleeperLeagueId: "sleeper-league-2", season: 2026, category: "redraft", leagueName: null },
        ],
      }),
    );
    const byLeague = Object.fromEntries(result.weeklyMoves.map((w) => [w.sleeperLeagueId, w]));
    expect(byLeague["sleeper-league-1"]).toMatchObject({
      isComplete: false,
      lastWeekPlayed: 1,
      weeksWithIncompleteLineup: 1,
    });
    expect(byLeague["sleeper-league-2"]).toMatchObject({ isComplete: true, weeksWithIncompleteLineup: 0 });
  });
});

describe("draft grades and ADP scores", () => {
  const TEAMS = 10;
  const ROUNDS = 4;
  /** A ten-team room. Roster 1 always takes players well past their usual spot. */
  function room(
    status: string,
    snapshots: Row[] = [],
    picksSampled = 20,
    formatSlug = "redraft-ppr-std",
    rosterPositions = ["QB", "RB", "WR", "TE", "BN"],
  ) {
    const selections = Array.from({ length: TEAMS * ROUNDS }, (_, i) => ({
      sleeper_draft_id: "d1",
      pick_no: i + 1,
      round: Math.floor(i / TEAMS) + 1,
      roster_id: (i % TEAMS) + 1,
      player_id: `p${i + 1}`,
      sleeper_player_id: String(i + 1),
      is_keeper: false,
      player_pool: "everyone",
      format_slug: formatSlug,
    }));
    return fakeClient({
      leagues: [leagueRow({ roster_positions: rosterPositions })],
      rosters: [rosterRow({ sleeper_roster_id: 1, owner_user_id: "user-1" })],
      league_drafts: [
        {
          league_id: "league-row-1",
          sleeper_draft_id: "d1",
          season: 2026,
          type: "snake",
          status,
          start_time: null,
          settings: { teams: TEAMS },
          metadata: {},
        },
      ],
      draft_selections: selections,
      draft_market_adp: selections.map((s) => ({
        player_id: s.player_id,
        adp: s.roster_id === 1 ? s.pick_no : s.pick_no * 3,
        // Every draft in the group, however few of them took the player.
        drafts_sampled: 20,
        picks_sampled: picksSampled,
        format_slug: formatSlug,
        player_pool: "everyone",
        season: 2026,
      })),
      on_the_clock_draft_snapshots: snapshots,
    });
  }
  const draftOf = async (client: SupabaseClient<Database>) =>
    (await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }))).drafts[0];

  it("scores a draft On The Clock never graded against ADP, and leaves its grade empty", async () => {
    const draft = await draftOf(room("complete"));
    expect(draft.grade).toBeNull();
    expect(draft.adpScore).toBeGreaterThan(50);
  });

  it("keeps On The Clock's grade and the ADP score apart when a draft has both", async () => {
    const grades = [
      { rosterId: 2, score: 12 },
      { rosterId: 1, score: 41 },
    ];
    const draft = await draftOf(room("complete", [{ sleeper_draft_id: "d1", grades }]));
    expect(draft.grade).toBe(41);
    expect(draft.adpScore).toBeGreaterThan(50);
  });

  it("needs five picks of a player behind an ADP, not five drafts in the group", async () => {
    expect((await draftOf(room("complete", [], 4))).adpScore).toBeNull();
    expect((await draftOf(room("complete", [], 5))).adpScore).not.toBeNull();
  });

  it("reads the draft's format and the league's lineup, and gives no ADP score to one not measured", async () => {
    expect((await draftOf(room("complete", [], 20, "redraft-ppr-sflex"))).adpScore).toBeNull();
    const idp = ["QB", "RB", "WR", "TE", "LB", "BN"];
    expect((await draftOf(room("complete", [], 20, "redraft-ppr-std", idp))).adpScore).toBeNull();
  });

  it("gives an unfinished draft neither", async () => {
    expect(await draftOf(room("drafting"))).toMatchObject({ grade: null, adpScore: null });
  });
});

describe("waiver bids", () => {
  it("reads the bid, and leaves a claim with none unknown rather than zero", async () => {
    const claim = (id: string, waiver_bid: string | null) => ({
      league_id: "league-row-1",
      sleeper_transaction_id: id,
      season: 2026,
      week: 1,
      type: "waiver",
      status: "complete",
      adds: { "200": 1 },
      drops: {},
      draft_picks: [],
      roster_ids: [1],
      waiver_bid,
      created_at_sleeper: null,
    });
    const client = fakeClient({
      leagues: [leagueRow()],
      rosters: [rosterRow({ owner_user_id: "user-1" })],
      league_transactions: [claim("a", "17"), claim("b", null)],
      players: [{ id: "p", external_ids: { sleeper: "200" }, position: "RB" }],
    });
    const result = await loadManagerPulseInput(client, baseParams({ leagueSeasons: ONE_SEASON }));
    expect(result.moves.map((m) => m.faabSpent)).toEqual([17, null]);
  });
});
