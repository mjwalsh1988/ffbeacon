/**
 * Regression cover for the value loader's paging.
 *
 * This is the bug that made a league rank Bijan Robinson's owner last at running
 * back. The loader read a few thousand trend rows a page at a time using an
 * offset over an unsorted query, Postgres returned the rows in a different order
 * per request, and roughly one row in ten was skipped. A skipped row is a player
 * valued at zero, which no downstream check can tell apart from a real zero.
 *
 * The stub below reproduces exactly that hostile condition: it shuffles its rows
 * differently on every request. A loader that pages on a unique sorted key is
 * unaffected by that; one that pages on an offset is not. Anyone who removes the
 * ordering, or advances the cursor wrongly, fails these tests.
 */

import { describe, expect, it } from "vitest";
import {
  buildCombos,
  leagueCarriesPickValue,
  loadPlayerValueMaps,
  priceDraftPick,
  type PickValueLookup,
  combosForLeague,
  type ActiveCombos,
  boardsForLeague,
  deleteUnusedBoards,
} from "./league-power-rankings";
import { NO_PICK_POSITIONS, type PickPositionResolver } from "./league-pick-position";

describe("buildCombos", () => {
  const sources = [
    { slug: "ffbeacon", supported_format_slugs: ["dynasty-ppr-sflex"], data_type: ["rankings", "draft_pick_values"] },
    { slug: "ktc", supported_format_slugs: ["dynasty-ppr-sflex"], data_type: ["rankings", "draft_pick_values"] },
    { slug: "fantasycalc", supported_format_slugs: ["dynasty-ppr-sflex", "redraft-ppr-std"], data_type: ["rankings"] },
    { slug: "dynastyprocess", supported_format_slugs: ["dynasty-ppr-sflex"], data_type: ["rankings"] },
  ];
  const formats = [
    { id: "f-sf", slug: "dynasty-ppr-sflex" },
    { id: "f-rd", slug: "redraft-ppr-std" },
  ];

  it("lets a source that publishes picks price its own", () => {
    const combos = buildCombos(sources, formats);
    expect(combos.find((c) => c.source === "ktc")?.pickSource).toBe("ktc");
    expect(combos.find((c) => c.source === "ffbeacon")?.pickSource).toBe("ffbeacon");
  });

  it("prices FantasyCalc and DynastyProcess picks from the top pick source", () => {
    const combos = buildCombos(sources, formats);
    for (const c of combos.filter((x) => x.source === "fantasycalc" || x.source === "dynastyprocess")) {
      expect(c.pickSource).toBe("ffbeacon");
    }
  });

  it("only pairs a source with formats it supports", () => {
    const combos = buildCombos(sources, formats);
    expect(combos.filter((c) => c.format_config_id === "f-rd").map((c) => c.source)).toEqual(["fantasycalc"]);
  });

  it("leaves pickSource null when nothing publishes picks", () => {
    const combos = buildCombos([sources[2]], formats);
    expect(combos.every((c) => c.pickSource === null)).toBe(true);
  });
});

describe("leagueCarriesPickValue", () => {
  it("prices picks in dynasty and best ball dynasty leagues", () => {
    expect(leagueCarriesPickValue({ settings: { type: 2 } })).toBe(true);
    expect(leagueCarriesPickValue({ settings: { type: 2, best_ball: 1 } })).toBe(true);
  });

  it("gives redraft, keeper and chopped leagues no pick value", () => {
    expect(leagueCarriesPickValue({ settings: { type: 0 } })).toBe(false);
    expect(leagueCarriesPickValue({ settings: { type: 1 } })).toBe(false);
    expect(leagueCarriesPickValue({ settings: { type: 3 } })).toBe(false);
    expect(leagueCarriesPickValue({ settings: { type: 0, best_ball: 1 } })).toBe(false);
  });

  it("treats a missing league object as carrying none", () => {
    expect(leagueCarriesPickValue(null)).toBe(false);
  });
});

describe("priceDraftPick", () => {
  const lookup: PickValueLookup = {
    values: new Map([
      ["2027|1|early", 6000],
      ["2027|1|mid", 5000],
      ["2027|1|late", 4000],
      ["2028|2|mid", 1500],
    ]),
  };
  const ctx = { teamCount: 12, positions: NO_PICK_POSITIONS };

  it("prices a pick by its real slot", () => {
    expect(priceDraftPick({ season: 2027, round: 1, slot: 2, original_roster_id: 5 }, lookup, ctx)).toEqual({
      value: 6000,
      position: "early",
      basis: "slot",
    });
    expect(priceDraftPick({ season: 2027, round: 1, slot: 11, original_roster_id: 5 }, lookup, ctx).value).toBe(4000);
  });

  it("falls to the projected slot when the pick carries none", () => {
    const projected: PickPositionResolver = {
      ready: true,
      resolve: (roster, season) => (roster === 5 && season === 2027 ? { position: "late", estimated: true } : null),
    };
    expect(
      priceDraftPick({ season: 2027, round: 1, original_roster_id: 5 }, lookup, { teamCount: 12, positions: projected }),
    ).toEqual({ value: 4000, position: "late", basis: "projected" });
  });

  it("prices an unplaced pick at the round's blend, never a blanket mid", () => {
    const skewed: PickValueLookup = {
      values: new Map([
        ["2027|1|early", 7000],
        ["2027|1|mid", 5000],
        ["2027|1|late", 4000],
      ]),
    };
    const priced = priceDraftPick({ season: 2027, round: 1, original_roster_id: 9 }, skewed, ctx);
    expect(priced.basis).toBe("blend");
    expect(priced.value).toBeCloseTo(16000 / 3, 6);
  });

  it("blends when the placed bucket is not published", () => {
    expect(priceDraftPick({ season: 2028, round: 2, slot: 1, original_roster_id: 1 }, lookup, ctx)).toEqual({
      value: 1500,
      position: null,
      basis: "blend",
    });
  });

  it("returns no price for a season and round with nothing published", () => {
    expect(priceDraftPick({ season: 2030, round: 1, slot: 1 }, lookup, ctx).value).toBeNull();
  });

  it("reads string seasons the way Sleeper sometimes stores them", () => {
    expect(priceDraftPick({ season: "2027", round: 1, slot: 6 }, lookup, ctx).value).toBe(5000);
  });
});

type Row = {
  id: string;
  player_id: string;
  current_value: number;
  format_config_id: string;
  source: string;
};

const SOURCE = "ffbeacon";

/** Rows for `players` x `combos`, ids ordered so sorting by id is meaningful. */
function makeRows(players: number, combos: number): Row[] {
  const rows: Row[] = [];
  for (let p = 0; p < players; p += 1) {
    for (let c = 0; c < combos; c += 1) {
      rows.push({
        id: "",
        player_id: `player-${String(p).padStart(4, "0")}`,
        // Distinct per (player, combo) so a dropped row is detectable by value.
        current_value: p * 100 + c,
        format_config_id: `format-${String(c).padStart(2, "0")}`,
        source: SOURCE,
      });
    }
  }
  rows.forEach((r, i) => {
    r.id = `row-${String(i).padStart(6, "0")}`;
  });
  return rows;
}

/**
 * A Supabase stand-in that answers correctly but never twice in the same order,
 * which is the behavior an unsorted paged read is not allowed to depend on.
 */
function shufflingStub(rows: Row[]) {
  let requests = 0;
  let sawOrderById = false;

  const build = () => {
    const state: {
      head: boolean;
      boards: Record<string, string[]>;
      playerIds: string[] | null;
      ordered: boolean;
      gt: string | null;
      limit: number;
      from: number;
    } = {
      head: false,
      boards: {},
      playerIds: null,
      ordered: false,
      gt: null,
      limit: rows.length,
      from: 0,
    };

    const run = () => {
      requests += 1;
      let matched = rows.filter((r) => !state.playerIds || state.playerIds.includes(r.player_id));
      for (const [col, values] of Object.entries(state.boards)) {
        matched = matched.filter((r) => values.includes((r as unknown as Record<string, string>)[col]));
      }
      if (state.head) return { data: null, count: matched.length, error: null };

      if (state.ordered) {
        matched = [...matched].sort((a, b) => a.id.localeCompare(b.id));
      } else {
        // Deliberately hostile: a fresh arbitrary order on every request.
        matched = [...matched].sort((a, b) =>
          ((requests * 31 + a.id.charCodeAt(6)) % 7) - ((requests * 17 + b.id.charCodeAt(6)) % 7),
        );
      }
      if (state.gt !== null) matched = matched.filter((r) => r.id > state.gt!);
      // `.range()` is supported so an implementation that goes back to offset
      // paging runs here rather than crashing, and drops rows exactly the way
      // the real database did.
      return {
        data: matched.slice(state.from, state.from + state.limit),
        count: null,
        error: null,
      };
    };

    const builder: Record<string, unknown> = {
      select(_cols: string, opts?: { count?: string; head?: boolean }) {
        state.head = Boolean(opts?.head);
        return builder;
      },
      in(col: string, values: string[]) {
        if (col === "player_id") state.playerIds = values;
        else state.boards[col] = values;
        return builder;
      },
      order(col: string) {
        if (col === "id") {
          state.ordered = true;
          sawOrderById = true;
        }
        return builder;
      },
      limit(n: number) {
        state.limit = n;
        return builder;
      },
      gt(_col: string, value: string) {
        state.gt = value;
        return builder;
      },
      range(from: number, to: number) {
        state.from = from;
        state.limit = to - from + 1;
        return builder;
      },
      then(resolve: (v: unknown) => unknown) {
        return Promise.resolve(run()).then(resolve);
      },
    };
    return builder;
  };

  return {
    client: { from: () => build() },
    get requests() {
      return requests;
    },
    get sawOrderById() {
      return sawOrderById;
    },
  };
}

function combosOf(rows: Array<{ format_config_id: string; source: string }>) {
  const unique = new Map(
    rows.map((r) => [
      `${r.format_config_id}|${r.source}`,
      { format_config_id: r.format_config_id, source: r.source },
    ]),
  );
  return [...unique.values()];
}

describe("loadPlayerValueMaps", () => {
  it("reads every row when the result spans several pages", async () => {
    // 200 players across 24 combos is one real chunk: 4,800 rows, five pages.
    const rows = makeRows(200, 24);
    const stub = shufflingStub(rows);
    const playerIds = Array.from(new Set(rows.map((r) => r.player_id)));

    const maps = await loadPlayerValueMaps(
      stub.client as never,
      playerIds,
      combosOf(rows),
    );

    let loaded = 0;
    for (const map of maps.values()) loaded += map.size;
    expect(loaded).toBe(rows.length);
    expect(stub.requests).toBeGreaterThan(2);
  });

  it("sorts on the primary key, which is what makes the paging sound", async () => {
    const rows = makeRows(200, 24);
    const stub = shufflingStub(rows);
    await loadPlayerValueMaps(
      stub.client as never,
      Array.from(new Set(rows.map((r) => r.player_id))),
      combosOf(rows),
    );
    expect(stub.sawOrderById).toBe(true);
  });

  it("keeps the right value against the right player and combo", async () => {
    const rows = makeRows(200, 24);
    const stub = shufflingStub(rows);
    const maps = await loadPlayerValueMaps(
      stub.client as never,
      Array.from(new Set(rows.map((r) => r.player_id))),
      combosOf(rows),
    );

    for (const row of rows) {
      const map = maps.get(`${row.format_config_id}|${row.source}`);
      expect(map?.get(row.player_id)).toBe(row.current_value);
    }
  });

  it("refuses a short read rather than treating the missing rows as zeroes", async () => {
    const rows = makeRows(200, 24);
    const stub = shufflingStub(rows);
    // A client that reports more rows than it will hand over is the shape of
    // every silent truncation. The loader must fail loudly on it.
    const lying = {
      from: () => {
        const b = stub.client.from() as Record<string, unknown>;
        const originalThen = b.then as (r: (v: unknown) => unknown) => Promise<unknown>;
        b.then = (resolve: (v: unknown) => unknown) =>
          originalThen.call(b, (result: unknown) => {
            const r = result as { count: number | null };
            if (r.count !== null) return resolve({ ...r, count: r.count + 1 });
            return resolve(result);
          });
        return b;
      },
    };

    await expect(
      loadPlayerValueMaps(
        lying as never,
        Array.from(new Set(rows.map((r) => r.player_id))),
        combosOf(rows),
      ),
    ).rejects.toThrow(/incomplete/);
  });

  it("reads only the chosen boards", async () => {
    const rows = makeRows(200, 24);
    const stub = shufflingStub(rows);
    const chosen = combosOf(rows).slice(0, 2);
    const maps = await loadPlayerValueMaps(
      stub.client as never,
      Array.from(new Set(rows.map((r) => r.player_id))),
      chosen,
    );

    for (const combo of chosen) {
      expect(maps.get(`${combo.format_config_id}|${combo.source}`)?.size).toBe(200);
    }
    const formats = new Set(chosen.map((c) => c.format_config_id));
    const sources = new Set(chosen.map((c) => c.source));
    for (const key of maps.keys()) {
      const [format, source] = key.split("|");
      expect(formats.has(format) && sources.has(source)).toBe(true);
    }
    expect(maps.size).toBeLessThan(combosOf(rows).length);
  });

  it("reads nothing when no board is chosen", async () => {
    const rows = makeRows(10, 4);
    const stub = shufflingStub(rows);
    const maps = await loadPlayerValueMaps(stub.client as never, [rows[0].player_id], []);
    expect(maps.size).toBe(0);
    expect(stub.requests).toBe(0);
  });
});

// ---------- combosForLeague ----------

describe("combosForLeague", () => {
  const fmt = (slug: string, order: number) => ({
    id: `id-${slug}`,
    slug,
    display_name: slug,
    league_type: slug.includes("dynasty") ? "dynasty" : "redraft",
    scoring_type: slug.includes("-half-")
      ? "half_ppr"
      : slug.includes("-std-std")
        ? "standard"
        : "ppr",
    is_superflex: slug.includes("sflex"),
    display_order: order,
    te_premium_bonus: slug.includes("-tep") ? 0.5 : 0,
  });
  const formats = [
    "redraft-ppr-std",
    "redraft-half-std",
    "redraft-std-std",
    "redraft-ppr-sflex",
    "redraft-ppr-tep",
    "redraft-ppr-tep-sflex",
    "dynasty-ppr-std",
    "dynasty-ppr-sflex",
    "dynasty-ppr-tep-sflex",
    "dynasty-ppr-tep",
  ].map((slug, i) => fmt(slug, i + 1));
  const sources = [
    {
      slug: "ffbeacon",
      supported_format_slugs: formats
        .map((f) => f.slug)
        .filter((s) => !s.includes("-half-") && !s.includes("-std-std")),
      data_type: ["rankings", "draft_pick_values"],
    },
    {
      slug: "ktc",
      supported_format_slugs: [
        "dynasty-ppr-std",
        "dynasty-ppr-sflex",
        "dynasty-ppr-tep-sflex",
        "redraft-ppr-std",
        "redraft-ppr-sflex",
      ],
      data_type: ["rankings", "draft_pick_values"],
    },
    {
      slug: "fantasycalc",
      supported_format_slugs: [
        "redraft-std-std",
        "redraft-half-std",
        "redraft-ppr-std",
        "redraft-ppr-sflex",
        "dynasty-ppr-std",
        "dynasty-ppr-sflex",
      ],
      data_type: ["rankings"],
    },
    {
      slug: "dynastyprocess",
      supported_format_slugs: ["dynasty-ppr-std", "dynasty-ppr-sflex"],
      data_type: ["rankings"],
    },
  ];
  const active: ActiveCombos = { combos: buildCombos(sources, formats), sources, formats };
  const league = (over: { type?: number; rec?: number; superflex?: boolean; tep?: boolean }) => ({
    settings: { type: over.type ?? 2 },
    scoring_settings: { rec: over.rec ?? 1, ...(over.tep ? { bonus_rec_te: 0.5 } : {}) },
    roster_positions: ["QB", "RB", "WR", "TE", "FLEX", ...(over.superflex ? ["SUPER_FLEX"] : [])],
  });
  const pairs = (combos: Array<{ source: string; format_config_id: string }>) =>
    combos.map((c) => `${c.source}:${c.format_config_id.replace("id-", "")}`).sort();

  it("starts from every board for every source, which is what used to be stored", () => {
    expect(active.combos.length).toBe(8 + 5 + 6 + 2);
  });

  it("keeps one board per source, the league's own, when every source carries it", () => {
    const kept = combosForLeague(active, league({ superflex: true }), "id-dynasty-ppr-sflex");
    expect(pairs(kept)).toEqual([
      "dynastyprocess:dynasty-ppr-sflex",
      "fantasycalc:dynasty-ppr-sflex",
      "ffbeacon:dynasty-ppr-sflex",
      "ktc:dynasty-ppr-sflex",
    ]);
  });

  it("gives a source that lacks the league's board the closest one it has, as the league view does", () => {
    const kept = combosForLeague(
      active,
      league({ superflex: true, tep: true }),
      "id-dynasty-ppr-tep-sflex",
    );
    expect(pairs(kept)).toEqual([
      "dynastyprocess:dynasty-ppr-sflex",
      "fantasycalc:dynasty-ppr-sflex",
      "ffbeacon:dynasty-ppr-tep-sflex",
      "ktc:dynasty-ppr-tep-sflex",
    ]);
  });

  it("stores nothing for a source with no board in the league's league type", () => {
    const kept = combosForLeague(active, league({ type: 0, rec: 0.5 }), "id-redraft-half-std");
    expect(kept.some((c) => c.source === "dynastyprocess")).toBe(false);
    expect(pairs(kept)).toContain("fantasycalc:redraft-half-std");
    // Never a dynasty board for a redraft league.
    expect(kept.every((c) => c.format_config_id.includes("redraft"))).toBe(true);
  });

  it("keeps the format stored on the league row too, for the pages that match on that column", () => {
    const kept = combosForLeague(active, league({ superflex: true }), "id-dynasty-ppr-std");
    expect(pairs(kept)).toContain("ffbeacon:dynasty-ppr-std");
    expect(pairs(kept)).toContain("ffbeacon:dynasty-ppr-sflex");
  });

  it("only ever returns combos that were active to begin with", () => {
    const kept = combosForLeague(active, league({ superflex: true }), "id-not-a-format");
    for (const combo of kept) expect(active.combos).toContain(combo);
  });

  it("names the boards per source, with an empty set where a source has none for the league", () => {
    const boards = boardsForLeague(active, league({ type: 0, rec: 0.5 }), "id-redraft-half-std");
    expect([...(boards?.keys() ?? [])].sort()).toEqual(["dynastyprocess", "fantasycalc", "ffbeacon", "ktc"]);
    expect(boards?.get("dynastyprocess")?.size).toBe(0);
    expect([...(boards?.get("fantasycalc") ?? [])]).toEqual(["id-redraft-half-std"]);
    // A source never keeps a board it does not carry, stored format or not.
    expect(boards?.get("ktc")?.has("id-redraft-half-std")).toBe(false);
    expect(boardsForLeague(active, null, null)).toBeNull();
  });

  it("deletes per source: other boards of a source, all rows of a source with no board, and rows of sources that are gone", async () => {
    const calls: Array<{ filters: string[] }> = [];
    const fake = {
      from() {
        const call = { filters: [] as string[] };
        calls.push(call);
        const builder = {
          delete: () => builder,
          eq(column: string, value: string) {
            call.filters.push(`${column}=${value}`);
            return builder;
          },
          not(column: string, operator: string, value: string) {
            call.filters.push(`${column} not ${operator} ${value}`);
            return builder;
          },
          then(resolve: (value: { error: null; count: number }) => unknown) {
            return Promise.resolve({ error: null, count: 3 }).then(resolve);
          },
        };
        return builder;
      },
    };
    const boards = new Map<string, Set<string>>([
      ["ffbeacon", new Set(["f1", "f2"])],
      ["dynastyprocess", new Set<string>()],
    ]);
    const deleted = await deleteUnusedBoards(
      fake as unknown as Parameters<typeof deleteUnusedBoards>[0],
      "league-1",
      boards,
    );
    expect(deleted).toBe(9);
    expect(calls.map((c) => c.filters)).toEqual([
      ["league_id=league-1", "source=ffbeacon", "format_config_id not in (f1,f2)"],
      ["league_id=league-1", "source=dynastyprocess"],
      ["league_id=league-1", 'source not in ("ffbeacon","dynastyprocess")'],
    ]);
    // Every statement is scoped to the one league.
    expect(calls.every((c) => c.filters[0] === "league_id=league-1")).toBe(true);
  });

  it("deletes nothing when given no sources at all", async () => {
    const fake = { from: () => { throw new Error("no statement expected"); } };
    expect(
      await deleteUnusedBoards(
        fake as unknown as Parameters<typeof deleteUnusedBoards>[0],
        "league-1",
        new Map(),
      ),
    ).toBe(0);
  });

  it("keeps everything for a league whose Sleeper object cannot be read", () => {
    for (const metadata of [null, undefined, "text", 7, []]) {
      expect(combosForLeague(active, metadata, null)).toBe(active.combos);
    }
  });
});
