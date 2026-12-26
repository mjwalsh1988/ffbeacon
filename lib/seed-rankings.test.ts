import { describe, it, expect } from "vitest";
import { BOARD_GUARDS, runSeedRankings, rankingsSeason } from "./seed-rankings";
import { currentNflSeason } from "./sleeper";

/**
 * One thing is under test here: every ranking row this job writes carries a
 * fresh `generated_at`.
 *
 * That column has a now() default, and a default fires only on INSERT. The
 * upsert conflicts on (player_id, format_config_id, source, week, season), so
 * after the first night it UPDATES, and the default never fires again. The
 * column recorded when a player was FIRST ranked rather than when we last
 * ranked them.
 *
 * Three separate features read it as a 90-day "is this player still relevant"
 * window: every search box on the site, the Signal Scout player pool, and the
 * Beacon Brief feed. Measured against production on 2026-08-25, the drift had
 * already hidden 2 players and was on course to hide 158 by 30 September, 712 by
 * 31 October and all 815 by 30 November, while the job ran green every night.
 *
 * A recording fake stands in for PostgREST so the assertion is on the rows the
 * job actually sends, which is where the bug lived.
 */

type Upserted = Record<string, unknown>[];
type Deleted = { table: string; filters: Array<[string, unknown]> }[];

/** Minimal query-builder fake covering only the calls runSeedRankings makes. */
function makeClient(
  upserted: Upserted,
  deleted: Deleted = [],
  historyReads: Array<Array<[string, unknown]>> = [],
  /** Rows the stored board holds, per season filter. */
  stored: { current: number; other: number } = { current: 0, other: 0 },
  opts: {
    slugs?: string[];
    source?: string;
    players?: number;
    heldFormat?: string;
    /** Rows in the capture before the newest. None unless given. */
    before?: number;
  } = {},
) {
  const slugs = opts.slugs ?? ["dynasty-ppr-sflex"];
  const formats = slugs.map((slug, i) => ({ id: i === 0 ? "fmt-dynasty" : `fmt-${i}`, slug }));
  const sources = [
    {
      slug: opts.source ?? "ktc",
      data_type: ["player_value_history"],
      supported_format_slugs: slugs,
    },
  ];
  const short = [
    {
      player_id: "player-a",
      value: 9000,
      captured_at: "2026-08-25T07:00:00.000Z",
      players: { position: "WR" },
    },
    {
      player_id: "player-b",
      value: 5000,
      captured_at: "2026-08-25T07:00:00.000Z",
      players: { position: "RB" },
    },
  ];
  const history = opts.players
    ? Array.from({ length: opts.players }, (_, i) => ({ ...short[0], player_id: `p-${i}`, value: i }))
    : short;

  function builder(table: string) {
    let deleting = false;
    const filters: Array<[string, unknown]> = [];
    let counting = false;

    const api: Record<string, unknown> = {
      select(_columns?: string, options?: { head?: boolean }) {
        counting = options?.head === true;
        // A select() that terminates a delete resolves with the removed rows.
        if (deleting) {
          deleted.push({ table, filters });
          return Promise.resolve({ data: [], error: null });
        }
        return api;
      },
      delete() {
        deleting = true;
        return api;
      },
      upsert(rows: Upserted) {
        upserted.push(...rows);
        return Promise.resolve({ data: null, error: null });
      },
      then(resolve: (v: { data: unknown; count?: number; error: null }) => unknown) {
        if (counting) {
          const current = filters.some(([f]) => f === "eq:season");
          const big =
            !opts.heldFormat ||
            filters.some(([f, v]) => f === "eq:format_config_id" && v === opts.heldFormat);
          const count = big ? (current ? stored.current : stored.other) : 0;
          return Promise.resolve(resolve({ data: null, count, error: null }));
        }
        if (table === "player_value_history") historyReads.push(filters);
        const older = filters.find(([f]) => f === "lt:captured_at");
        const earlier =
          older !== undefined ||
          filters.some(([f, v]) => f === "lte:captured_at" && String(v) < history[0].captured_at);
        const past = Array.from({ length: opts.before ?? 0 }, (_, i) => ({
          ...short[0],
          player_id: `p-${i}`,
          captured_at: "2026-08-24T07:00:00.000Z",
        }));
        const data =
          table === "format_configs"
            ? formats
            : table === "source_registry"
              ? sources
              : earlier
                ? past
                : history;
        return Promise.resolve(resolve({ data, error: null }));
      },
    };
    for (const op of ["eq", "in", "gte", "lte", "order", "limit", "not", "is", "range", "neq", "lt", "or"]) {
      api[op] = (col: string, val: unknown) => {
        filters.push([`${op}:${col}`, val]);
        return api;
      };
    }
    return api;
  }

  return { from: (table: string) => builder(table) } as never;
}

describe("runSeedRankings", () => {
  it("stamps generated_at on every row it writes", async () => {
    // The regression guard. Leaving this to the column default means the
    // timestamp only ever records the first night a player appeared.
    const upserted: Upserted = [];
    const before = Date.now();
    await runSeedRankings(makeClient(upserted));

    expect(upserted.length).toBeGreaterThan(0);
    for (const row of upserted) {
      const stamped = row.generated_at;
      expect(stamped, "a ranking row was written with no generated_at").toBeTruthy();
      const ms = new Date(String(stamped)).getTime();
      expect(Number.isFinite(ms)).toBe(true);
      // Written during this run, not inherited from whenever the row was born.
      expect(ms).toBeGreaterThanOrEqual(before - 1000);
      expect(ms).toBeLessThanOrEqual(Date.now() + 1000);
    }
  });

  it("gives every row in one run the same timestamp", async () => {
    // One run is one snapshot. Rows drifting apart inside a single run would
    // make a relevance window cut through the middle of it.
    const upserted: Upserted = [];
    await runSeedRankings(makeClient(upserted));
    const stamps = new Set(upserted.map((r) => String(r.generated_at)));
    expect(stamps.size).toBe(1);
  });

  it("still ranks by value descending", async () => {
    // Guards the assertion above from passing on a job that has stopped doing
    // its actual work.
    const upserted: Upserted = [];
    await runSeedRankings(makeClient(upserted));
    const byRank = [...upserted].sort(
      (a, b) => Number(a.overall_rank) - Number(b.overall_rank),
    );
    expect(byRank[0].player_id).toBe("player-a");
    expect(byRank[byRank.length - 1].player_id).toBe("player-b");
  });
});

describe("which rows make the board", () => {
  it("reads only the newest capture window, paged with a unique tiebreak", async () => {
    // An unpaged, unwindowed read saw the newest 1000 rows of the whole
    // history, so a capture over 1000 rows was cut short.
    const upserted: Upserted = [];
    const reads: Array<Array<[string, unknown]>> = [];
    const client = makeClient(upserted, [], reads);
    await runSeedRankings(client);
    const paged = reads.find((f) => f.some(([op]) => op === "range:0"));
    expect(paged, "the history read was not paged").toBeTruthy();
    expect(paged).toContainEqual(["gte:captured_at", "2026-08-25T01:00:00.000Z"]);
    expect(paged).toContainEqual(["order:id", { ascending: true }]);
  });

  it("removes rows for players no longer in the source", async () => {
    // The upsert only touches players in this run, so a player the source
    // dropped kept an old overall_rank that collided with a current one.
    const upserted: Upserted = [];
    const deleted: Deleted = [];
    await runSeedRankings(makeClient(upserted, deleted));
    const sweep = deleted.find(
      (d) => d.table === "rankings" && d.filters.some(([f]) => f === "lt:generated_at"),
    );
    expect(sweep, "no sweep of dropped players ran").toBeTruthy();
    expect(sweep!.filters).toContainEqual(["eq:source", "ktc"]);
    expect(sweep!.filters).toContainEqual(["eq:format_config_id", "fmt-dynasty"]);
    expect(sweep!.filters).toContainEqual(["eq:season", rankingsSeason()]);
    expect(sweep!.filters).toContainEqual(["lt:generated_at", upserted[0].generated_at]);
  });
});

describe("a list far smaller than the stored board", () => {
  it.each([
    ["this season", { current: 4, other: 0 }],
    ["last season, the first run after the rollover", { current: 0, other: 4 }],
  ])("keeps the board stored under %s and reports it", async (_name, stored) => {
    const upserted: Upserted = [];
    const deleted: Deleted = [];
    const result = await runSeedRankings(makeClient(upserted, deleted, [], stored));
    expect(upserted).toEqual([]);
    expect(deleted).toEqual([]);
    expect(result.failedSteps).toEqual([
      expect.stringContaining(
        "rankings ktc/dynasty-ppr-sflex: kept the old board of 4 players, the new list has only 2. If the cut is real",
      ),
    ]);
  });

  it("writes a first board and one that only shrank a little", async () => {
    for (const current of [0, 2]) {
      const upserted: Upserted = [];
      const result = await runSeedRankings(
        makeClient(upserted, [], [], { current, other: 0 }),
      );
      expect(upserted).toHaveLength(2);
      expect(result.failedSteps).toEqual([]);
    }
  });
});

describe("how small is too small, by source", () => {
  const run = async (source: string, players: number, current: number) => {
    const upserted: Upserted = [];
    const client = makeClient(upserted, [], [], { current, other: 0 }, { source, players });
    const result = await runSeedRankings(client);
    return { written: upserted.length, steps: result.failedSteps };
  };

  it.each([
    // The worst real nights on record are all let through.
    ["ktc", 267, 298],
    ["fantasycalc", 171, 199],
    ["ffbeacon", 281, 411],
    ["dynastyprocess", 324, 579],
  ])("writes a %s list of %i over %i", async (source, players, stored) => {
    expect(await run(source, players, stored)).toEqual({ written: players, steps: [] });
  });

  it.each([
    ["ktc", 237, 298],
    ["fantasycalc", 159, 200],
    ["ffbeacon", 250, 420],
    ["dynastyprocess", 250, 580],
  ])("keeps the board over a %s list of %i against %i", async (source, players, stored) => {
    expect(players / stored).toBeLessThan(BOARD_GUARDS[source].minShare);
    expect((await run(source, players, stored)).written).toBe(0);
  });

  it.each([
    ["ktc", 400, 459],
    ["dynastyprocess", 400, 580],
  ])("keeps the board when a %s job stopped after %i of %i rows", async (source, players, stored) => {
    const out = await run(source, players, stored);
    expect(out.written).toBe(0);
    expect(out.steps).toEqual([
      expect.stringContaining(
        `rankings ${source}/dynasty-ppr-sflex: kept the old board of ${stored} players, the new list has ${players}, which looks like a sync that stopped partway`,
      ),
    ]);
    expect(out.steps[0]).toContain("press Recompute on the Beacon admin page straight away");
  });

  it.each([
    ["ktc", 400, 459, 400, 400],
    ["ktc", 400, 459, 461, 0],
  ])("%s %i over %i after a capture of %i writes %i", async (source, players, current, before, written) => {
    const upserted: Upserted = [];
    const opts = { source, players, before };
    await runSeedRankings(makeClient(upserted, [], [], { current, other: 0 }, opts));
    expect(upserted).toHaveLength(written);
  });

  it("writes a whole number of batches that is not a shrink", async () => {
    expect((await run("ktc", 400, 400)).written).toBe(400);
  });
});

describe("a held board beside a written one", () => {
  it("is left out of the sweep of other seasons", async () => {
    const upserted: Upserted = [];
    const deleted: Deleted = [];
    const client = makeClient(upserted, deleted, [], { current: 0, other: 9 }, {
      slugs: ["dynasty-ppr-sflex", "dynasty-ppr-std"],
      heldFormat: "fmt-dynasty",
    });
    const result = await runSeedRankings(client);
    expect(result.failedSteps).toHaveLength(1);
    expect(upserted).toHaveLength(2);
    const sweep = deleted.find((d) => d.filters.some(([f]) => f === "neq:season"))!;
    expect(sweep.filters.filter(([f]) => f.startsWith("or:"))).toEqual([
      ["or:source.neq.ktc,format_config_id.neq.fmt-dynasty", undefined],
    ]);
  });
});

describe("the season is derived, not typed in", () => {
  it("uses the live NFL season rather than a constant", () => {
    // It was `const SEASON = 2025` in three files while the site ran the 2026
    // season. It worked only because writer and readers agreed on the same
    // wrong number, and bumping one without the others would have served a
    // frozen board forever with no error.
    expect(rankingsSeason()).toBe(Number(currentNflSeason()));
  });

  it("stamps every row with that season", async () => {
    const upserted: Upserted = [];
    await runSeedRankings(makeClient(upserted));
    const seasons = new Set(upserted.map((r) => r.season));
    expect(seasons).toEqual(new Set([rankingsSeason()]));
  });

  it("removes rows belonging to any other season", async () => {
    // The table holds exactly one season, which is what lets the readers drop
    // their season filter entirely. Orphans left behind would keep counting
    // toward the 90-day relevance window long after nothing wrote them.
    const upserted: Upserted = [];
    const deleted: Deleted = [];
    await runSeedRankings(makeClient(upserted, deleted));
    const sweep = deleted.find(
      (d) => d.table === "rankings" && d.filters.some(([f]) => f === "neq:season"),
    );
    expect(sweep, "no sweep of previous seasons ran").toBeTruthy();
    expect(sweep!.filters).toContainEqual(["neq:season", rankingsSeason()]);
  });
});
