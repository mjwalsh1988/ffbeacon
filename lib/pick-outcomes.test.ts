import { describe, expect, it, vi } from "vitest";
import { loadPickOutcomes, pickOutcomeKey } from "./pick-outcomes";

type Row = Record<string, unknown>;

/** Enough of the query builder for these reads, with the 1000-row cap. */
function fakeDb(tables: Record<string, Row[]>, broken: string[] = []) {
  const calls: string[] = [];
  return {
    calls,
    from(table: string) {
      calls.push(table);
      let rows = [...(tables[table] ?? [])];
      let range: [number, number] = [0, 999];
      const result = () =>
        broken.includes(table)
          ? { data: null, error: { message: "boom" } }
          : { data: rows.slice(range[0], range[1] + 1).slice(0, 1000), error: null };
      const q = {
        select: () => q,
        eq(column: string, value: unknown) {
          const key = column === "metadata->>previous_league_id" ? "previous" : column;
          rows = rows.filter((r) => r[key] === value);
          return q;
        },
        in(column: string, values: unknown[]) {
          rows = rows.filter((r) => values.includes(r[column]));
          return q;
        },
        or(filter: string) {
          const ids = [...filter.matchAll(/eq\.(\d+)/g)].map((m) => m[1]);
          rows = rows.filter((r) => ids.includes((r.external_ids as { sleeper: string }).sleeper));
          return q;
        },
        order: () => q,
        limit: () => q,
        range(from: number, to: number) {
          range = [from, to];
          return q;
        },
        maybeSingle: async () => {
          const r = result();
          return { data: r.data?.[0] ?? null, error: r.error };
        },
        then: (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve),
      };
      return q;
    },
  };
}

const league = (id: string, season: number, previous: string | null = null, status = "in_season") => ({
  id,
  sleeper_league_id: `s-${id}`,
  season,
  status,
  previous,
});
const draft = (league_id: string, season = 2026, status = "complete") => ({
  league_id,
  sleeper_draft_id: `d-${league_id}`,
  season,
  status,
  type: "linear",
  settings: { rounds: 4 },
  start_time: "2026-05-01T00:00:00Z",
  // Slot 3 belongs to roster 7, the pick's original team.
  slot_to_roster_id: { "3": 7 },
});
const selection = (league_id: string, roster_id: number) => ({
  sleeper_draft_id: `d-${league_id}`,
  round: 1,
  draft_slot: 3,
  roster_id,
  player_id: "p1",
});
const players = [
  {
    id: "p1",
    slug: "rookie-one-11",
    full_name: "Rookie One",
    first_name: null,
    last_name: null,
    position: "WR",
    team: "DET",
    external_ids: { sleeper: "11" },
  },
  {
    id: "p2",
    slug: "vet-two-22",
    full_name: "Vet Two",
    first_name: null,
    last_name: null,
    position: "RB",
    team: null,
    external_ids: { sleeper: "22" },
  },
];

/** Roster 1 receives roster 7's 2026 first. */
const pick = { season: "2026", round: 1, roster_id: 7, owner_id: 1, previous_owner_id: 7 };
const trade = {
  sleeperTransactionId: "t1",
  createdAtSleeper: "2025-10-01T12:00:00Z",
  draftPicks: [pick],
};
const later = (league_id: string, id: string, from: number, to: number, at: string) => ({
  league_id,
  sleeper_transaction_id: id,
  type: "trade",
  status: "complete",
  created_at_sleeper: at,
  adds: { "22": from },
  draft_picks: [{ ...pick, previous_owner_id: from, owner_id: to }],
  waiver_budget: [],
});

const key = pickOutcomeKey(2026, 1, 7, 1);

async function run(tables: Record<string, Row[]>, broken: string[] = [], trades = [trade]) {
  const db = fakeDb({ players, ...tables }, broken);
  const out = await loadPickOutcomes(db as never, {
    leagueRowId: "a",
    trades,
    now: new Date("2026-12-22T12:00:00Z"),
  });
  return { out, calls: db.calls };
}

const base = {
  leagues: [league("a", 2026)],
  league_drafts: [draft("a")],
  draft_selections: [selection("a", 1)],
};

describe("loadPickOutcomes", () => {
  it("names the player the receiving team drafted", async () => {
    const { out } = await run(base);
    expect(out.get("t1")?.get(key)).toMatchObject({
      kind: "drafted",
      player: { name: "Rookie One", team: "DET", slug: "rookie-one-11" },
    });
  });

  it("shows what the team got when it traded the pick on, across seasons", async () => {
    const { out } = await run({
      leagues: [league("a", 2025, null, "complete"), league("b", 2026, "s-a")],
      league_drafts: [draft("b")],
      draft_selections: [selection("b", 2)],
      league_transactions: [later("b", "t2", 1, 2, "2026-03-03T17:00:00Z")],
    });
    expect(out.get("t1")?.get(key)).toMatchObject({
      kind: "traded",
      tradedAt: "2026-03-03T17:00:00Z",
      href: "/leagues/s-b/transactions#tx-t2",
      players: [{ name: "Vet Two" }],
    });
  });

  it("follows one hop at a time, and each hop has its own", async () => {
    const hop1 = { ...later("a", "t2", 1, 2, "2026-01-01T00:00:00Z"), adds: { "22": 1 } };
    const hop2 = { ...later("a", "t3", 2, 4, "2026-02-01T00:00:00Z"), adds: { "11": 2 } };
    const tables = { ...base, league_transactions: [hop2, hop1] };
    const { out } = await run(tables, [], [
      trade,
      {
        sleeperTransactionId: "t2",
        createdAtSleeper: hop1.created_at_sleeper,
        draftPicks: hop1.draft_picks,
      },
    ]);
    expect(out.get("t1")?.get(key)).toMatchObject({
      kind: "traded",
      href: expect.stringContaining("#tx-t2"),
      players: [{ name: "Vet Two" }],
    });
    expect(out.get("t2")?.get(pickOutcomeKey(2026, 1, 7, 2))).toMatchObject({
      kind: "traded",
      href: expect.stringContaining("#tx-t3"),
      players: [{ name: "Rookie One" }],
    });
  });

  it("links to the feed page the later trade is on, past 1,000 rows", async () => {
    const filler = Array.from({ length: 1100 }, (_, i) =>
      later("a", `x${i}`, 8, 9, "2026-06-01T00:00:00Z"),
    ).map((t) => ({ ...t, draft_picks: [] }));
    const { out } = await run({
      ...base,
      league_transactions: [...filler, later("a", "t2", 1, 2, "2026-03-03T17:00:00Z")],
    });
    expect(out.get("t1")?.get(key)).toMatchObject({
      href: "/leagues/s-a/transactions?offset=1100#tx-t2",
    });
  });

  it("says so when there is no stored result or no record of the move", async () => {
    const none = await run({ ...base, draft_selections: [] });
    expect(none.out.get("t1")?.get(key)).toEqual({ kind: "unknown", reason: "no-result" });
    const other = await run({ ...base, draft_selections: [selection("a", 5)] });
    expect(other.out.get("t1")?.get(key)).toEqual({ kind: "unknown", reason: "no-trade-record" });
  });

  it("keeps a failed read apart from an empty one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const table of ["leagues", "league_drafts", "league_transactions", "draft_selections"]) {
      const { out } = await run(base, [table]);
      expect(out.get("t1")?.get(key)).toEqual({ kind: "unknown", reason: "read-failed" });
    }
    vi.restoreAllMocks();
  });

  describe("a season with a startup and a rookie draft", () => {
    const startupDone = Date.parse("2026-04-01T00:00:00Z");
    const tables = {
      ...base,
      league_drafts: [
        draft("a"),
        {
          ...draft("a"),
          sleeper_draft_id: "d-start",
          settings: { rounds: 25 },
          start_time: "2026-02-01T00:00:00Z",
          last_picked: String(startupDone),
        },
      ],
      draft_selections: [
        selection("a", 1),
        { ...selection("a", 1), sleeper_draft_id: "d-start", player_id: "p2" },
      ],
    };

    it("names the startup player for a pick traded before the startup ended", async () => {
      const { out } = await run(
        {
          ...tables,
          // Sent on only after the startup, so this is the rookie pick moving.
          league_transactions: [later("a", "t2", 1, 2, "2026-04-10T00:00:00Z")],
        },
        [],
        [{ ...trade, createdAtSleeper: "2026-03-01T00:00:00Z" }],
      );
      expect(out.get("t1")?.get(key)).toMatchObject({
        kind: "drafted",
        player: { name: "Vet Two" },
      });
    });

    it("names the rookie for a pick traded after the startup ended", async () => {
      const { out } = await run(tables, [], [
        { ...trade, createdAtSleeper: "2026-04-10T00:00:00Z" },
      ]);
      expect(out.get("t1")?.get(key)).toMatchObject({
        kind: "drafted",
        player: { name: "Rookie One" },
      });
    });

    it("names neither when the trade has no time", async () => {
      const { out } = await run(tables, [], [{ ...trade, createdAtSleeper: null as never }]);
      expect(out.get("t1")?.get(key)).toEqual({ kind: "unknown", reason: "no-result" });
    });
  });

  it("adds nothing for an unused pick", async () => {
    const scheduled = await run({ ...base, league_drafts: [draft("a", 2026, "pre_draft")] });
    expect(scheduled.out.size).toBe(0);
    const future = await run(base, [], [{ ...trade, draftPicks: [{ ...pick, season: "2027" }] }]);
    expect(future.out.size).toBe(0);
    expect(future.calls).toEqual([]);
  });
});
