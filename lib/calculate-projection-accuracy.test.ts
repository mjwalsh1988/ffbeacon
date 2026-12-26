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

import { describe, expect, it } from "vitest";
import {
  ACCURACY_WRITE_CHUNK,
  replaceAccuracyRows,
  centeredShrunkMultiplier,
  currentSeasonWeekWeight,
  latestPlayedWeek,
  positionBaselineRatio,
  tagProjectionRows,
} from "./calculate-projection-accuracy";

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
    const tagged = tagProjectionRows([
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
    const tagged = tagProjectionRows([
      { ...base, player_id: "qb2", projected_pts_ppr: null, players: { position: "QB" } },
      { ...base, player_id: null, projected_pts_ppr: 9, players: null },
    ]);
    expect(tagged).toEqual([]);
  });

  it("keeps a defender row that also carries a PPR figure in both sets", () => {
    const tagged = tagProjectionRows([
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
    expect(tagProjectionRows([row(2025), row(2026)]).map((t) => t.row.out)).toEqual([false, true]);
  });

  it("reads the out mark off the stored row, for defenders too", () => {
    const tagged = tagProjectionRows([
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
