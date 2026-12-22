import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  registry: [] as unknown[],
  formats: [] as unknown[],
}));

vi.mock("@/lib/source", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/source")>()),
  getAvailableSources: async () => h.registry,
  getActiveFormats: async () => h.formats,
}));

import { loadSearchedTeamStatuses } from "@/lib/league-team-status-data";

type Tables = Record<string, unknown[]>;

/** A chainable stand-in for the query builder: every call returns itself and awaiting it gives the table. */
function fakeSupabase(tables: Tables) {
  return {
    from(table: string) {
      const rows = tables[table] ?? [];
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "in", "eq", "order", "range"]) builder[m] = () => builder;
      builder.then = (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null });
      return builder;
    },
  } as never;
}

function fmt(slug: string, id: string, scoring: string, order: number) {
  return {
    id,
    slug,
    display_name: slug,
    is_default: false,
    league_type: "redraft",
    scoring_type: scoring,
    is_superflex: false,
    display_order: order,
    te_premium_bonus: 0,
  };
}

function source(slug: string, formats: string[] | null) {
  return {
    slug,
    display_name: slug,
    description: null,
    priority: 1,
    is_default: false,
    data_type: ["rankings"],
    supported_format_slugs: formats,
    update_cadence: "daily",
  };
}

const LEAGUE_ROW = {
  id: "L-row",
  sleeper_league_id: "L1",
  total_rosters: 12,
  playoff_teams: "6",
  settings_type: "0",
  settings_best_ball: "0",
  scoring_rec: "0.5",
  scoring_bonus_rec_te: null,
  scoring_rec_te: null,
  roster_positions: ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX"],
};

function tablesFor(leagueOverride: Record<string, unknown>, valueRows: unknown[]): Tables {
  return {
    leagues: [{ ...LEAGUE_ROW, ...leagueOverride }],
    rosters: [{ id: "R-row", league_id: "L-row", sleeper_roster_id: 3 }],
    league_power_pulse_cache: [],
    league_power_rankings_cache: valueRows,
  };
}

const row = (format: string, src: string, rank: number) => ({
  roster_id: "R-row",
  format_config_id: format,
  source: src,
  overall_rank: rank,
  total_value: rank * 1000,
});

beforeEach(() => {
  h.formats = [
    fmt("redraft-ppr-std", "f-ppr", "ppr", 1),
    fmt("redraft-half-std", "f-half", "half_ppr", 2),
  ];
  h.registry = [source("ktc", ["redraft-ppr-std"]), source("other", ["redraft-half-std"])];
});

describe("loadSearchedTeamStatuses format choice", () => {
  it("uses the PPR row at the reader's source for a half PPR league, and calls it a closest match", async () => {
    const supabase = fakeSupabase(
      tablesFor({}, [row("f-half", "other", 9), row("f-ppr", "ktc", 4)]),
    );
    const out = await loadSearchedTeamStatuses(supabase, ["L1"], "u1", 2026, "ktc");
    const s = out.get("L1");
    expect(s?.valueRank).toBe(4);
    expect(s?.totalValue).toBe(4000);
    expect(s?.valueIsExact).toBe(false);
  });

  it("is exact when the reader's source carries the league's own board", async () => {
    const supabase = fakeSupabase(
      tablesFor({ scoring_rec: "1" }, [row("f-half", "other", 9), row("f-ppr", "ktc", 4)]),
    );
    const out = await loadSearchedTeamStatuses(supabase, ["L1"], "u1", 2026, "ktc");
    const s = out.get("L1");
    expect(s?.valueRank).toBe(4);
    expect(s?.valueIsExact).toBe(true);
  });

  it("falls to another row at the reader's source, then to the first row, when the resolved board has no cached row", async () => {
    // Resolved board is PPR at ktc but only a half row exists at ktc.
    const atSource = fakeSupabase(
      tablesFor({ scoring_rec: "1" }, [row("f-half", "ktc", 7), row("f-ppr", "other", 2)]),
    );
    const a = await loadSearchedTeamStatuses(atSource, ["L1"], "u1", 2026, "ktc");
    expect(a.get("L1")?.valueRank).toBe(7);
    expect(a.get("L1")?.valueIsExact).toBe(false);

    // Nothing at ktc at all: the first row by source then format.
    const none = fakeSupabase(
      tablesFor({ scoring_rec: "1" }, [row("f-ppr", "zzz", 5), row("f-half", "other", 2)]),
    );
    const b = await loadSearchedTeamStatuses(none, ["L1"], "u1", 2026, "ktc");
    expect(b.get("L1")?.valueRank).toBe(2);
    expect(b.get("L1")?.valueIsExact).toBe(false);
  });

  it("ignores a stored format_config_id on the league row", async () => {
    const supabase = fakeSupabase(
      tablesFor({ scoring_rec: "1", format_config_id: "f-half" }, [
        row("f-half", "ktc", 8),
        row("f-ppr", "ktc", 3),
      ]),
    );
    const out = await loadSearchedTeamStatuses(supabase, ["L1"], "u1", 2026, "ktc");
    expect(out.get("L1")?.valueRank).toBe(3);
  });
});

describe("loadSearchedTeamStatuses failure signal", () => {
  it("is not set when the reads answer with nothing", async () => {
    const out = await loadSearchedTeamStatuses(fakeSupabase({}), ["L1"], "u1", 2026, "ktc");
    expect(out.size).toBe(0);
    expect(out.readFailed).toBeUndefined();
  });

  it("is set, with an empty map, when a read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const builder: Record<string, unknown> = {};
    for (const m of ["select", "in", "eq", "order", "range"]) builder[m] = () => builder;
    builder.then = (resolve: (v: unknown) => unknown) =>
      resolve({ data: null, error: { message: "down" } });
    const supabase = { from: () => builder } as never;
    const out = await loadSearchedTeamStatuses(supabase, ["L1"], "u1", 2026, "ktc");
    expect(out.size).toBe(0);
    expect(out.readFailed).toBe(true);
    vi.restoreAllMocks();
  });
});
