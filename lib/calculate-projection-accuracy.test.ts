/**
 * The two pure pieces of the reliability multiplier: the positional baseline
 * and the centered, shrunk multiplier read off it.
 *
 * These exist as their own functions, and their own tests, because the number
 * they produce is applied to EVERY projection in Power Pulse, Positional WAR,
 * the FAAB calculator and the draft board. It was wrong in a way that looked
 * right for months: it carried the source's per-position bias against the
 * projection as if that bias were a property of the individual player, which
 * marked the whole quarterback pool down about 5% and the whole tight end pool
 * up about 3%.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  ACCURACY_WRITE_CHUNK,
  replaceAccuracyRows,
  centeredShrunkMultiplier,
  currentSeasonWeekWeight,
  latestPlayedWeek,
  positionBaselineRatio,
  readProjectionRows,
  runCalculateProjectionAccuracy,
  tagProjectionRows,
} from "./calculate-projection-accuracy";

type StoredRow = Omit<Parameters<typeof readProjectionRows>[0][number], "id"> & {
  players: { position: string } | null;
};

/** Stored rows through both steps, with each player's position beside his row. */
function tag(rows: StoredRow[]) {
  return tagProjectionRows(
    readProjectionRows(rows.map((row, i) => ({ ...row, id: `row-${i}` }))),
    new Map(rows.map((row) => [row.player_id ?? "", row.players?.position ?? ""])),
  );
}

/** One graded player's ratio accumulator, as the calc builds it. */
function player(meanRatio: number, weight: number) {
  return { ratioSum: meanRatio * weight, ratioWeight: weight };
}

/** A pool of `count` identical players, enough to clear the minimum. */
function pool(meanRatio: number, weight: number, count: number) {
  return Array.from({ length: count }, () => player(meanRatio, weight));
}

describe("positionBaselineRatio", () => {
  it("is the weighted mean ratio across the pool", () => {
    const entries = [player(0.8, 10), player(1.0, 10), player(1.2, 10)];
    // Only 3 players, so pass a minimum it can clear.
    expect(positionBaselineRatio(entries, 3)).toBeCloseTo(1.0, 10);
  });

  it("weights by graded weeks, not by player, so a two-game sample cannot move it", () => {
    // Twelve steady players at 0.9, plus one two-game fluke at 3.0.
    const entries = [...pool(0.9, 12, 12), player(3.0, 2)];
    const baseline = positionBaselineRatio(entries)!;
    // Player-weighted this would be (12 * 0.9 + 3.0) / 13 = 1.062.
    // Week-weighted it is (12*12*0.9 + 2*3.0) / (144 + 2) = 0.929.
    expect(baseline).toBeCloseTo(0.9288, 3);
    expect(baseline).toBeLessThan(1.0);
  });

  it("returns null when the pool is thinner than the minimum", () => {
    expect(positionBaselineRatio(pool(0.85, 10, 11))).toBeNull();
    expect(positionBaselineRatio(pool(0.85, 10, 12))).not.toBeNull();
  });

  it("ignores players who contributed no gradeable ratio at all", () => {
    // Eleven real players plus five who never cleared MIN_PROJECTION_FOR_RATIO.
    // Sixteen entries, but only eleven graded, so still under the minimum.
    const entries = [...pool(0.9, 10, 11), ...pool(0, 0, 5)];
    expect(positionBaselineRatio(entries)).toBeNull();
  });

  it("returns null rather than a zero or an infinity when the pool grades to nothing", () => {
    expect(positionBaselineRatio(pool(0, 0, 40))).toBeNull();
    expect(positionBaselineRatio(pool(0, 10, 40))).toBeNull();
  });
});

describe("centeredShrunkMultiplier", () => {
  const bounds = { priorGames: 60, minMultiplier: 0.95, maxMultiplier: 1.05 };

  it("gives exactly 1.0 to a player who is exactly average for his position", () => {
    const result = centeredShrunkMultiplier({
      meanRatio: 0.83,
      ratioWeight: 12,
      baseline: 0.83,
      ...bounds,
    });
    expect(result).toBeCloseTo(1.0, 10);
  });

  it("gives the SAME answer to two equally-average players at positions the source treats differently", () => {
    // This is the whole fix. A quarterback pool that grades 0.83 against the
    // projection and a tight end pool that grades 1.03 are describing the
    // source, not the players, and an average member of either is average.
    const qb = centeredShrunkMultiplier({
      meanRatio: 0.83,
      ratioWeight: 12,
      baseline: 0.83,
      ...bounds,
    });
    const te = centeredShrunkMultiplier({
      meanRatio: 1.03,
      ratioWeight: 12,
      baseline: 1.03,
      ...bounds,
    });
    expect(qb).toBe(te);

    // Uncentered, the same two players came out 24% apart, which is the bug.
    const qbRaw = centeredShrunkMultiplier({
      meanRatio: 0.83,
      ratioWeight: 12,
      baseline: null,
      priorGames: 10,
      minMultiplier: 0.85,
      maxMultiplier: 1.15,
    })!;
    const teRaw = centeredShrunkMultiplier({
      meanRatio: 1.03,
      ratioWeight: 12,
      baseline: null,
      priorGames: 10,
      minMultiplier: 0.85,
      maxMultiplier: 1.15,
    })!;
    expect(teRaw - qbRaw).toBeGreaterThan(0.1);
  });

  it("still separates players WITHIN a position", () => {
    const better = centeredShrunkMultiplier({
      meanRatio: 1.0,
      ratioWeight: 12,
      baseline: 0.83,
      ...bounds,
    })!;
    const worse = centeredShrunkMultiplier({
      meanRatio: 0.7,
      ratioWeight: 12,
      baseline: 0.83,
      ...bounds,
    })!;
    expect(better).toBeGreaterThan(1);
    expect(worse).toBeLessThan(1);
  });

  it("shrinks toward 1.0 with sample size", () => {
    const thin = centeredShrunkMultiplier({
      meanRatio: 1.5,
      ratioWeight: 2,
      baseline: 1,
      ...bounds,
    })!;
    const thick = centeredShrunkMultiplier({
      meanRatio: 1.5,
      ratioWeight: 30,
      baseline: 1,
      ...bounds,
    })!;
    expect(thick).toBeGreaterThan(thin);
    expect(thin).toBeLessThan(1.05);
  });

  it("cannot move a projection more than the clamp allows, however extreme the ratio", () => {
    // Malik Willis graded 1.886 off a two-game sample and Jayden Daniels 0.672.
    // Under the old settings those became 1.073 and 0.886, a 19% gap applied to
    // two quarterbacks whose projections are four points apart.
    const hot = centeredShrunkMultiplier({
      meanRatio: 3,
      ratioWeight: 200,
      baseline: 0.83,
      ...bounds,
    });
    const cold = centeredShrunkMultiplier({
      meanRatio: 0.01,
      ratioWeight: 200,
      baseline: 0.83,
      ...bounds,
    });
    expect(hot).toBe(1.05);
    expect(cold).toBe(0.95);
  });

  it("falls back to the raw ratio when there is no baseline, rather than to neutral", () => {
    // A thin pool means we cannot separate the player's part from his
    // position's. We still know his own figure, so we use it.
    const withoutBaseline = centeredShrunkMultiplier({
      meanRatio: 1.4,
      ratioWeight: 12,
      baseline: null,
      ...bounds,
    })!;
    expect(withoutBaseline).toBeGreaterThan(1);
  });

  it("is null for a player with no gradeable ratio, never a fabricated 1.0", () => {
    expect(
      centeredShrunkMultiplier({ meanRatio: null, ratioWeight: 0, baseline: 0.9, ...bounds }),
    ).toBeNull();
  });

  it("does not divide by zero when an admin sets priorGames to zero", () => {
    const result = centeredShrunkMultiplier({
      meanRatio: 1,
      ratioWeight: 0,
      baseline: 1,
      priorGames: 0,
      minMultiplier: 0.95,
      maxMultiplier: 1.05,
    });
    expect(result).toBe(1);
  });
});

describe("latestPlayedWeek", () => {
  it("is the latest week with a game actually played, not the latest row", () => {
    const actuals = [
      { season: 2026, week: 1, gp: 1 },
      { season: 2026, week: 2, gp: 0 }, // a scaffold row for an inactive player
      { season: 2025, week: 18, gp: 1 },
    ];
    expect(latestPlayedWeek(actuals, 2026)).toBe(1);
  });

  it("is null before the season's first game", () => {
    expect(latestPlayedWeek([{ season: 2025, week: 18, gp: 1 }], 2026)).toBeNull();
  });
});

describe("currentSeasonWeekWeight", () => {
  it("weighs the latest played week at 1.0 and halves every half-life behind it", () => {
    expect(currentSeasonWeekWeight(9, 9, 8)).toBe(1);
    expect(currentSeasonWeekWeight(1, 9, 8)).toBeCloseTo(0.5, 10);
    expect(currentSeasonWeekWeight(1, 17, 8)).toBeCloseTo(0.25, 10);
  });

  it("keeps week 1 at full weight while week 1 is the only week played", () => {
    // The defect this guards: anchored on the latest PROJECTED week (18), week 1
    // weighed 0.5 ** (17 / 8) = 0.23, below a prior-season game's 0.45.
    expect(currentSeasonWeekWeight(1, 1, 8)).toBe(1);
  });

  it("never inflates a week ahead of the anchor and decays nothing with no anchor", () => {
    expect(currentSeasonWeekWeight(5, 3, 8)).toBe(1);
    expect(currentSeasonWeekWeight(1, null, 8)).toBe(1);
  });

  it("treats a half-life under one week as one week", () => {
    expect(currentSeasonWeekWeight(1, 2, 0)).toBeCloseTo(0.5, 10);
  });
});

describe("defenders graded on idp123 (IDP-115, hazard H)", () => {
  it("grades a defender on idp123 only and an offensive player never on it", async () => {
    const { scoringKeysFor } = await import("./calculate-projection-accuracy");
    expect(scoringKeysFor("LB")).toEqual(["idp123"]);
    expect(scoringKeysFor("DB")).toEqual(["idp123"]);
    expect(scoringKeysFor("WR")).toEqual(["pts_ppr", "pts_half_ppr", "pts_std"]);
    expect(scoringKeysFor("DEF")).toEqual(["pts_ppr", "pts_half_ppr", "pts_std"]);
  });

  it("scores Roquan Smith's typed 2025 week 2 columns at 40", async () => {
    const { actualIdp123 } = await import("./calculate-projection-accuracy");
    const typed = { idp_tkl: 15, idp_tkl_solo: 8, idp_tkl_ast: 7, idp_tkl_loss: 3, idp_qb_hit: 2, idp_fum_rec: 1, idp_def_td: 1, idp_fum_ret_yd: 63, pts_ppr: 8 };
    expect(actualIdp123(typed)).toBe(40);
    expect(actualIdp123({ pts_ppr: 12 })).toBeNull();
  });

  it("scores a projected line without its team-defense keys", async () => {
    const { projectedIdp123 } = await import("./calculate-projection-accuracy");
    expect(projectedIdp123({ idp_tkl_solo: 3, idp_tkl_ast: 2, idp_sack: 0.5, def_pr_yd: 40, pts_ppr: 9 })).toBe(11);
    expect(projectedIdp123(null)).toBeNull();
  });

  it("reads every idp column the preset weights", async () => {
    const { ACTUAL_SELECT } = await import("./calculate-projection-accuracy");
    const { IDP_PRESETS } = await import("./idp/scoring-presets");
    const cols = ACTUAL_SELECT.split(",").map((c) => c.trim());
    for (const key of Object.keys(IDP_PRESETS.idp123)) {
      if (key.startsWith("idp_")) expect(cols).toContain(key);
    }
  });
});

describe("replaceAccuracyRows (C6: readers never see a partial table)", () => {
  type Call = { op: "upsert" | "delete"; rows?: Array<Record<string, unknown>>; onConflict?: string; neq?: [string, string] };

  function fakeClient(opts: { failUpsertAt?: number } = {}) {
    const calls: Call[] = [];
    let upserts = 0;
    const client = {
      from: () => ({
        upsert: (rows: Array<Record<string, unknown>>, o: { onConflict: string }) => {
          upserts += 1;
          calls.push({ op: "upsert", rows, onConflict: o.onConflict });
          const failed = opts.failUpsertAt === upserts;
          return Promise.resolve({ error: failed ? { message: "duplicate key value" } : null });
        },
        delete: () => ({
          neq: (col: string, value: string) => {
            calls.push({ op: "delete", neq: [col, value] });
            return Promise.resolve({ error: null });
          },
        }),
      }),
    };
    return { client: client as unknown as Parameters<typeof replaceAccuracyRows>[0], calls };
  }

  const rows = Array.from({ length: ACCURACY_WRITE_CHUNK + 1 }, (_, i) => ({
    player_id: `p${i}`,
    season: i % 2 === 0 ? null : 2025,
    scoring: "pts_ppr",
    source: "sleeper",
    computed_at: "2020-01-01T00:00:00.000Z",
  }));

  it("upserts every row on the full key, stamped with the run, and never deletes first", async () => {
    const { client, calls } = fakeClient();
    await replaceAccuracyRows(client, rows, "RUN");
    expect(calls.map((c) => c.op)).toEqual(["upsert", "upsert", "delete"]);
    expect(calls[0].onConflict).toBe("player_id,season,scoring,source");
    const written = calls.filter((c) => c.op === "upsert").flatMap((c) => c.rows ?? []);
    expect(written).toHaveLength(rows.length);
    expect(written.every((r) => r.computed_at === "RUN")).toBe(true);
    // Only rows this run did not write are removed.
    expect(calls[2].neq).toEqual(["computed_at", "RUN"]);
  });

  it("skips the stale delete when an upsert fails, leaving every key readable", async () => {
    const { client, calls } = fakeClient({ failUpsertAt: 2 });
    await expect(replaceAccuracyRows(client, rows, "RUN")).rejects.toBeTruthy();
    expect(calls.some((c) => c.op === "delete")).toBe(false);
  });
});

describe("replaceAccuracyRows after a nightly run", () => {
  it("removes old rows only from the seasons it graded, and the blended rows", async () => {
    const or = vi.fn(() => Promise.resolve({ error: null }));
    const client = {
      from: () => ({
        upsert: () => Promise.resolve({ error: null }),
        delete: () => ({ neq: () => ({ or }) }),
      }),
    } as unknown as Parameters<typeof replaceAccuracyRows>[0];
    await replaceAccuracyRows(client, [], "RUN", [2026, 2025]);
    expect(or).toHaveBeenCalledWith("season.is.null,season.in.(2026,2025)");
  });
});

describe("tagProjectionRows (one scan, the same two sets the two reads produced)", () => {
  const base = {
    season: 2026,
    week: 3,
    source: "sleeper",
    projected_pts_half_ppr: null,
    projected_pts_std: null,
    stat_line: null,
  };

  it("puts a row with a PPR figure in the offense set and a defender in the defender set", () => {
    const tagged = tag([
      { ...base, player_id: "wr", projected_pts_ppr: 14.2, players: { position: "WR" } },
      {
        ...base,
        player_id: "lb",
        projected_pts_ppr: null,
        stat_line: { idp_tkl_solo: 5, idp_tkl_ast: 3 },
        players: { position: "LB" },
      },
    ]);
    expect(tagged.map((t) => [t.kind, t.row.playerId])).toEqual([
      ["offense", "wr"],
      ["defender", "lb"],
    ]);
    expect(tagged[1].row.idp123).not.toBeNull();
    expect(tagged[1].row.ppr).toBeNull();
  });

  it("drops an unprojected offensive week and a row with no player, as the filtered reads did", () => {
    const tagged = tag([
      { ...base, player_id: "qb2", projected_pts_ppr: null, players: { position: "QB" } },
      { ...base, player_id: null, projected_pts_ppr: 9, players: null },
    ]);
    expect(tagged).toEqual([]);
  });

  it("keeps a defender row that also carries a PPR figure in both sets", () => {
    const tagged = tag([
      { ...base, player_id: "db", projected_pts_ppr: 2, players: { position: "DB" } },
    ]);
    expect(tagged.map((t) => t.kind)).toEqual(["offense", "defender"]);
  });
});

describe("tagProjectionRows and a ruled-out week", () => {
  it("counts an out mark from 2026 on and not a backfilled one", () => {
    const row = (season: number) => ({
      player_id: "lb",
      season,
      week: 3,
      source: "sleeper",
      projected_pts_ppr: null,
      projected_pts_half_ppr: null,
      projected_pts_std: null,
      stat_line: {},
      availability: "out",
      players: { position: "LB" },
    });
    expect(tag([row(2025), row(2026)]).map((t) => t.row.out)).toEqual([false, true]);
  });

  it("reads the out mark off the stored row, for defenders too", () => {
    const tagged = tag([
      {
        player_id: "lb",
        season: 2026,
        week: 3,
        source: "sleeper",
        projected_pts_ppr: null,
        projected_pts_half_ppr: null,
        projected_pts_std: null,
        stat_line: {},
        availability: "out",
        players: { position: "LB" },
      },
    ]);
    expect(tagged.map((t) => [t.kind, t.row.out])).toEqual([["defender", true]]);
  });
});

type FakeRow = Record<string, unknown>;

/**
 * The parts of the client the whole run uses, over in-memory tables. A read
 * answers at most 1,000 rows, as the API does.
 */
function fakeDatabase(tables: Record<string, FakeRow[]>) {
  const read: Array<{ table: string; row: FakeRow }> = [];
  const broken = new Map<string, { code?: string; message: string }>();
  const writes: string[] = [];
  const order = (a: unknown, b: unknown) =>
    a === b ? 0 : (a as string) < (b as string) ? -1 : 1;

  function from(table: string) {
    const filters: Array<(row: FakeRow) => boolean> = [];
    const sorts: Array<[string, boolean]> = [];
    let op: "select" | "upsert" | "delete" = "select";
    let values: FakeRow[] = [];
    let keys: string[] = [];
    let start = 0;
    let limit = 1000;
    const where = (f: (row: FakeRow) => boolean) => (filters.push(f), builder);

    const run = () => {
      const error = broken.get(table);
      if (error) return { data: null, error };
      const rows = (tables[table] ??= []);
      const hit = (row: FakeRow) => filters.every((f) => f(row));
      if (op !== "select") writes.push(`${op} ${table}`);
      if (op === "delete") {
        tables[table] = rows.filter((row) => !hit(row));
        return { data: null, error: null };
      }
      if (op === "upsert") {
        const keyOf = (row: FakeRow) => keys.map((k) => String(row[k] ?? "")).join("|");
        const at = new Map(rows.map((row, i) => [keyOf(row), i]));
        // As jsonb would store it: a copy, never the caller's own objects.
        for (const value of structuredClone(values)) {
          const i = at.get(keyOf(value));
          if (i === undefined) rows.push(value);
          else rows[i] = { ...rows[i], ...value };
        }
        return { data: null, error: null };
      }
      const sorted = rows.filter(hit).sort((a, b) => {
        for (const [column, up] of sorts) {
          const by = order(a[column], b[column]);
          if (by !== 0) return up ? by : -by;
        }
        return 0;
      });
      const data = sorted.slice(start, start + Math.min(limit, 1000));
      for (const row of data) read.push({ table, row });
      return { data, error: null };
    };

    const builder = {
      select: () => builder,
      upsert: (v: FakeRow | FakeRow[], o: { onConflict: string }) => {
        op = "upsert";
        values = Array.isArray(v) ? v : [v];
        keys = o.onConflict.split(",");
        return builder;
      },
      delete: () => ((op = "delete"), builder),
      eq: (c: string, v: unknown) => where((r) => r[c] === v),
      neq: (c: string, v: unknown) => where((r) => r[c] !== v),
      not: (c: string) => where((r) => r[c] != null),
      gt: (c: string, v: unknown) => where((r) => order(r[c], v) > 0),
      lt: (c: string, v: unknown) => where((r) => order(r[c], v) < 0),
      lte: (c: string, v: unknown) => where((r) => order(r[c], v) <= 0),
      in: (c: string, v: unknown[]) => where((r) => v.includes(r[c])),
      // Only the stale delete's filter: blended rows, or one of these seasons.
      or: (filter: string) => {
        const seasons = /in\.\((.*)\)/.exec(filter)![1].split(",").map(Number);
        return where((r) => r.season === null || seasons.includes(r.season as number));
      },
      order: (c: string, o: { ascending: boolean }) => (sorts.push([c, o.ascending]), builder),
      limit: (n: number) => ((limit = n), builder),
      range: (a: number, b: number) => ((start = a), (limit = b - a + 1), builder),
      maybeSingle: async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return builder;
  }
  return {
    client: { from } as unknown as SupabaseClient<Database>,
    tables,
    read,
    writes,
    broken,
  };
}

describe("a nightly run over saved finished seasons (audit 213)", () => {
  // Ids that scatter the seasons among each other, as random uuids do.
  const uuid = (n: number) => {
    const mixed = Math.imul(n + 1, 2654435761) >>> 0;
    return `${mixed.toString(16).padStart(8, "0")}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
  };
  const POSITIONS = ["WR", "RB", "LB"];
  const PLAYERS = 1100;

  function league() {
    const players = Array.from({ length: PLAYERS }, (_, i) => ({
      id: uuid(i),
      position: POSITIONS[i % 3],
    }));
    const projections: FakeRow[] = [];
    const stats: FakeRow[] = [];
    let n = PLAYERS;
    const addWeek = (i: number, season: number, week: number, source: string) => {
      const defender = i % 3 === 2;
      const points = 3 + ((i * 7 + week * 3 + season) % 170) / 10;
      const out = season === 2026 && i % 40 === 0 && week === 1;
      const none = i % 50 === 1;
      projections.push({
        id: uuid((n += 1)),
        player_id: uuid(i),
        sleeper_player_id: String(i).padStart(6, "0"),
        season,
        season_type: "regular",
        week,
        source,
        projected_pts_ppr: defender || none ? null : out ? 0 : points,
        projected_pts_half_ppr: defender || none ? null : out ? 0 : points * 0.9,
        projected_pts_std: defender || none ? null : out ? 0 : points * 0.8,
        stat_line: defender && !out ? { idp_tkl_solo: points / 3, idp_tkl_ast: 1.1 } : null,
        availability: out ? "out" : "projected",
        updated_at: `${season}-12-01T00:00:00+00:00`,
      });
    };
    for (let i = 0; i < PLAYERS; i += 1) {
      for (const season of [2024, 2025, 2026]) {
        // Two weeks for everyone would only make the test slower.
        for (const week of i < 90 ? [1, 2, 3] : [1]) {
          addWeek(i, season, week, "sleeper");
          if (season === 2026) addWeek(i, season, week, "ffbeacon");
          if (i % 9 === 0) continue;
          const scored = ((i * 11 + week * 5 + season) % 230) / 10;
          stats.push({
            id: uuid((n += 1)),
            player_id: uuid(i),
            season,
            season_type: "regular",
            week,
            gp: i % 13 === 0 ? 0 : 1,
            pts_ppr: scored,
            pts_half_ppr: scored * 0.9,
            pts_std: scored * 0.8,
            idp_tkl_solo: i % 3 === 2 ? scored / 4 : null,
          });
        }
      }
    }
    return { players, player_weekly_projections: projections, player_stats: stats };
  }

  const stored = (db: ReturnType<typeof fakeDatabase>) =>
    db.tables.player_projection_accuracy
      .map((row) => JSON.stringify({ ...row, computed_at: null }))
      .sort();
  const seasonsRead = (db: ReturnType<typeof fakeDatabase>, table: string) =>
    [...new Set(db.read.filter((r) => r.table === table).map((r) => r.row.season))].sort();

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  async function afterFullRun() {
    const db = fakeDatabase(league());
    const result = await runCalculateProjectionAccuracy(db.client, { full: true });
    const rows = stored(db);
    db.read.length = 0;
    return { db, rows, result };
  }

  it("stores the same rows and summary as a full run, without the old stats", async () => {
    const { db, rows, result } = await afterFullRun();
    expect(rows.length).toBeGreaterThan(1000);
    db.tables.player_projection_accuracy = [];

    const nightly = await runCalculateProjectionAccuracy(db.client);
    expect(stored(db)).toEqual(rows);
    expect({ ...nightly, durationMs: 0 }).toEqual({ ...result, durationMs: 0 });
    expect(seasonsRead(db, "player_stats")).toEqual([2026]);
    // More than one page of saved players each season, so the read was paged.
    expect(
      db.read.filter((r) => r.table === "finished_projection_weeks" && r.row.season === 2024),
    ).toHaveLength(PLAYERS);
  });

  it("follows a changed position, which the saved weeks do not carry", async () => {
    const { db } = await afterFullRun();
    db.tables.players[0].position = "LB";
    await runCalculateProjectionAccuracy(db.client);
    const nightly = stored(db);
    await runCalculateProjectionAccuracy(db.client, { full: true });
    // A nightly run leaves no row of the old position behind either.
    expect(nightly).toEqual(stored(db));
  });

  /** One linebacker, projected for weeks 1 and 2 of each season, with no stat row for week 2. */
  function withMissedWeek() {
    const tables: Record<string, FakeRow[]> = league();
    const defense = (i: number) => uuid(800_000 + i);
    ["CIN", "IND"].forEach((team, i) => tables.players.push({ id: defense(i), position: "DEF", team }));
    // Everyone else is dropped, so the weeks below are all there is to read.
    const only = (rows: FakeRow[]) => rows.filter((r) => r.player_id === uuid(2) && r.week === 1);
    tables.player_weekly_projections = only(tables.player_weekly_projections);
    tables.player_stats = only(tables.player_stats);
    let n = 810_000;
    for (const row of [...tables.player_weekly_projections]) {
      row.team = "CIN";
      tables.player_weekly_projections.push({ ...row, id: uuid((n += 1)), week: 2 });
    }
    for (const season of [2024, 2025, 2026]) {
      for (const week of [1, 2]) {
        for (const i of [0, 1]) {
          tables.player_stats.push({
            id: uuid((n += 1)), player_id: defense(i), season, season_type: "regular", week, gp: 1,
          });
        }
      }
    }
    tables.nfl_game_odds = [1, 2, 3].map((week) => ({
      id: uuid((n += 1)), season: 2026, season_type: "regular", source: "espn", week,
      home_team: "CIN", away_team: "IND",
      kickoff_at: week < 3 ? `2020-09-0${week}T17:00:00Z` : "2999-09-01T17:00:00Z",
    }));
    return tables;
  }
  const figures = (db: ReturnType<typeof fakeDatabase>, season: number) => {
    const row = db.tables.player_projection_accuracy.find(
      (r) => r.season === season && r.source === "sleeper" && r.player_id === uuid(2),
    )!;
    return [row.weeks_projected, row.weeks_played, row.availability_rate];
  };

  it("counts a missed week with no stat row, and not in a season backfilled with later teams", async () => {
    const db = fakeDatabase(withMissedWeek());
    await runCalculateProjectionAccuracy(db.client, { full: true });
    expect(figures(db, 2026)).toEqual([2, 1, 0.5]);
    // CIN played week 2 of 2025 too, but the row may name a team he joined later.
    expect([2024, 2025].map((s) => figures(db, s))).toEqual([[1, 1, 1], [1, 1, 1]]);
  });

  it("keeps the missed week once the season is finished and saved", async () => {
    const tables = withMissedWeek();
    const next = (r: FakeRow, id: number) => ({ ...r, id: uuid(id), season: 2027 });
    const ofWeekOne = (r: FakeRow) => r.season === 2026 && r.week === 1 && r.player_id === uuid(2);
    tables.player_weekly_projections.push(
      next(tables.player_weekly_projections.find((r) => ofWeekOne(r) && r.source === "sleeper")!, 820_000),
    );
    tables.player_stats.push(next(tables.player_stats.find(ofWeekOne)!, 820_001));
    const db = fakeDatabase(tables);
    await runCalculateProjectionAccuracy(db.client, { full: true });
    expect(figures(db, 2026)).toEqual([2, 1, 0.5]);
    const full = stored(db);
    db.tables.player_projection_accuracy = [];
    db.read.length = 0;
    await runCalculateProjectionAccuracy(db.client);
    expect(stored(db)).toEqual(full);
    expect(seasonsRead(db, "player_stats")).toEqual([2027]);
  });

  it("does not count it while one defense of the week has no row", async () => {
    const tables = withMissedWeek();
    tables.player_stats = tables.player_stats.filter(
      (r) => !(r.season === 2026 && r.week === 2 && r.player_id === uuid(800_001)),
    );
    const db = fakeDatabase(tables);
    await runCalculateProjectionAccuracy(db.client, { full: true });
    expect(figures(db, 2026)).toEqual([1, 1, 1]);
  });

  it("does not save a finished season that had nothing to grade", async () => {
    const tables = league();
    const player = tables.players[0].id;
    tables.player_weekly_projections.push({
      ...tables.player_weekly_projections[0],
      id: uuid(900_000),
      season: 2023,
      projected_pts_ppr: null,
      stat_line: { idp_tkl_solo: 4 },
    });
    tables.player_stats.push({
      ...tables.player_stats[0],
      id: uuid(900_001),
      player_id: player,
      season: 2023,
      week: 1,
      gp: 1,
      idp_tkl_solo: 5,
    });
    const db = fakeDatabase(tables);
    await runCalculateProjectionAccuracy(db.client, { full: true });
    expect(db.tables.finished_projection_seasons.map((r) => r.season).sort()).toEqual([2024, 2025]);

    // He becomes a linebacker, so the season can now be graded.
    db.tables.players[0].position = "LB";
    await runCalculateProjectionAccuracy(db.client);
    const nightly = stored(db);
    expect(db.tables.player_projection_accuracy.some((r) => r.season === 2023)).toBe(true);
    await runCalculateProjectionAccuracy(db.client, { full: true });
    expect(nightly).toEqual(stored(db));
  });

  it("keeps the rows of a season it did not grade, which a full run clears", async () => {
    const { db } = await afterFullRun();
    const old = { player_id: uuid(0), season: 2019, scoring: "pts_ppr", source: "sleeper" };
    db.tables.player_projection_accuracy.push(old);
    const kept = () => db.tables.player_projection_accuracy.some((r) => r.season === 2019);
    await runCalculateProjectionAccuracy(db.client);
    expect(kept()).toBe(true);
    await runCalculateProjectionAccuracy(db.client, { full: true });
    expect(kept()).toBe(false);
  });

  it("reads a season in full again, and saves it, when its save cannot be used", async () => {
    const { db } = await afterFullRun();
    // One player's saved weeks are gone, and one 2024 projection is newer.
    const lost = db.tables.finished_projection_weeks.findIndex((r) => r.season === 2025);
    db.tables.finished_projection_weeks.splice(lost, 1);
    db.tables.player_weekly_projections.find((r) => r.season === 2024)!.updated_at =
      "2999-01-01T00:00:00+00:00";
    await runCalculateProjectionAccuracy(db.client);
    expect(seasonsRead(db, "player_stats")).toEqual([2024, 2025, 2026]);

    db.read.length = 0;
    await runCalculateProjectionAccuracy(db.client);
    expect(seasonsRead(db, "player_stats")).toEqual([2024, 2026]);
  });

  it("reads a season in full when it was saved under other grading rules", async () => {
    const { db } = await afterFullRun();
    db.tables.finished_projection_seasons.find((r) => r.season === 2025)!.grading_rules = "older";
    await runCalculateProjectionAccuracy(db.client);
    expect(seasonsRead(db, "player_stats")).toEqual([2025, 2026]);
  });

  it("grades everything and saves nothing before migration 0429", async () => {
    const { rows } = await afterFullRun();
    const db = fakeDatabase(league());
    db.broken.set("finished_projection_seasons", { code: "PGRST205", message: "no table" });
    await runCalculateProjectionAccuracy(db.client);
    expect(stored(db)).toEqual(rows);
    expect(db.writes.some((w) => w.includes("finished_"))).toBe(false);
  });

  it("writes nothing when the saved settings cannot be read (audit 310)", async () => {
    const db = fakeDatabase(league());
    db.broken.set("league_power_pulse_settings", { message: "permission denied" });
    await expect(runCalculateProjectionAccuracy(db.client)).rejects.toThrow("could not be read");
    expect(db.writes).toEqual([]);
  });
});
