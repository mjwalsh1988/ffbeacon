import { describe, expect, it } from "vitest";
import type { SleeperLeague } from "@/lib/sleeper";
import { resolveGradingFormat } from "./grading-format";
import type { SignalCheckSettings } from "./types";

/**
 * Recorded from the two copies this function replaced (the calculator's league
 * mode and the Trade Ideas grader), which answered alike on every input.
 */

type Row = Record<string, unknown>;

function board(slug: string, type: string, scoring: string, sflex: boolean, tep: number, order: number) {
  return { id: slug, slug, display_name: slug, league_type: type, scoring_type: scoring, is_superflex: sflex, te_premium_bonus: tep, is_active: true, display_order: order };
}
const BOARDS = [
  board("redraft-ppr-std", "redraft", "ppr", false, 0, 1),
  board("redraft-ppr-sflex", "redraft", "ppr", true, 0, 2),
  board("redraft-half-std", "redraft", "half_ppr", false, 0, 3),
  board("redraft-std", "redraft", "standard", false, 0, 4),
  board("dynasty-ppr-std", "dynasty", "ppr", false, 0, 5),
  board("dynasty-ppr-sflex", "dynasty", "ppr", true, 0, 6),
  board("dynasty-ppr-tep-sflex", "dynasty", "ppr", true, 0.5, 7),
];

const SETUPS = {
  all: { boards: BOARDS, supported: null, disabled: [] },
  sflexDisabled: { boards: BOARDS, supported: null, disabled: ["dynasty-ppr-sflex", "redraft-ppr-sflex"] },
  allDisabled: { boards: BOARDS, supported: null, disabled: BOARDS.map((b) => b.slug) },
  fewSupported: { boards: BOARDS, supported: ["redraft-ppr-std", "dynasty-ppr-sflex"], disabled: [] },
  redraftOnly: { boards: BOARDS.slice(0, 4), supported: null, disabled: [] },
  pprInactive: { boards: BOARDS.map((b) => ({ ...b, is_active: b.scoring_type !== "ppr" })), supported: null, disabled: [] },
} satisfies Record<string, { boards: Row[]; supported: string[] | null; disabled: string[] }>;

const QB = {
  "1qb": ["QB", "RB", "WR", "TE"],
  sflex: ["QB", "RB", "WR", "TE", "SUPER_FLEX"],
  idp: ["QB", "WR", "LB", "DL", "DB", "IDP_FLEX"],
};
const SCORING = { ppr: { rec: 1 }, half: { rec: 0.5 }, standard: { rec: 0 }, tep: { rec: 1, bonus_rec_te: 0.5 } };
const league = (type: number, qb: keyof typeof QB, scoring: keyof typeof SCORING, bestBall = 0) => ({
  settings: { type, best_ball: bestBall },
  roster_positions: QB[qb],
  scoring_settings: SCORING[scoring],
});

const LEAGUES = {
  "redraft 1qb ppr": league(0, "1qb", "ppr"),
  "redraft 1qb half": league(0, "1qb", "half"),
  "redraft 1qb standard": league(0, "1qb", "standard"),
  "redraft 1qb tep": league(0, "1qb", "tep"),
  "redraft sflex half": league(0, "sflex", "half"),
  "redraft sflex tep": league(0, "sflex", "tep"),
  "keeper 1qb half": league(1, "1qb", "half"),
  "keeper sflex standard": league(1, "sflex", "standard"),
  "dynasty 1qb half": league(2, "1qb", "half"),
  "dynasty 1qb tep": league(2, "1qb", "tep"),
  "dynasty sflex ppr": league(2, "sflex", "ppr"),
  "dynasty sflex ppr best ball": league(2, "sflex", "ppr", 1),
  "dynasty sflex standard": league(2, "sflex", "standard"),
  "dynasty sflex tep": league(2, "sflex", "tep"),
  "dynasty idp": league(2, "idp", "ppr"),
  empty: {},
  "no settings": { roster_positions: ["QB"] },
  "null settings": { settings: null, roster_positions: null, scoring_settings: null },
  "odd type": { settings: { type: 9 }, scoring_settings: { rec: 2 } },
};

async function grade(setup: keyof typeof SETUPS, name: keyof typeof LEAGUES) {
  const { boards, supported, disabled } = SETUPS[setup];
  const tables: Record<string, Row[]> = {
    format_configs: boards,
    source_registry: [{ slug: "ffbeacon", supported_format_slugs: supported }],
  };
  const admin = {
    from(table: string) {
      let rows = [...tables[table]];
      const query = {
        select: () => query,
        order: () => query,
        eq(column: string, value: unknown) {
          rows = rows.filter((r) => r[column] === value);
          return query;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return query;
    },
  };
  const format = await resolveGradingFormat(
    admin as never,
    LEAGUES[name] as unknown as SleeperLeague,
    async () => ({ disabledFormatSlugs: disabled }) as unknown as SignalCheckSettings,
  );
  return format?.slug ?? null;
}

describe("resolveGradingFormat", () => {
  it.each([
    ["all", "redraft 1qb ppr", "redraft-ppr-std"],
    ["all", "redraft 1qb half", "redraft-half-std"],
    ["all", "redraft 1qb standard", "redraft-std"],
    ["all", "redraft 1qb tep", "redraft-ppr-std"],
    ["all", "redraft sflex half", "redraft-ppr-sflex"],
    ["all", "redraft sflex tep", "redraft-ppr-sflex"],
    ["all", "keeper 1qb half", "redraft-half-std"],
    ["all", "keeper sflex standard", "redraft-ppr-sflex"],
    ["all", "dynasty 1qb half", "dynasty-ppr-std"],
    ["all", "dynasty 1qb tep", "dynasty-ppr-std"],
    ["all", "dynasty sflex ppr", "dynasty-ppr-sflex"],
    ["all", "dynasty sflex ppr best ball", "dynasty-ppr-sflex"],
    ["all", "dynasty sflex standard", "dynasty-ppr-sflex"],
    ["all", "dynasty sflex tep", "dynasty-ppr-tep-sflex"],
    ["all", "dynasty idp", "dynasty-ppr-std"],
    ["all", "empty", "redraft-std"],
    ["all", "no settings", "redraft-std"],
    ["all", "null settings", "redraft-std"],
    ["all", "odd type", "redraft-ppr-std"],
    ["sflexDisabled", "redraft sflex tep", "redraft-ppr-std"],
    ["sflexDisabled", "dynasty sflex ppr", "dynasty-ppr-sflex"],
    ["sflexDisabled", "dynasty sflex ppr best ball", "dynasty-ppr-tep-sflex"],
    ["sflexDisabled", "dynasty sflex standard", "dynasty-ppr-tep-sflex"],
    ["allDisabled", "redraft 1qb half", "redraft-half-std"],
    ["allDisabled", "dynasty sflex ppr best ball", null],
    ["allDisabled", "dynasty sflex tep", "dynasty-ppr-tep-sflex"],
    ["allDisabled", "empty", null],
    ["fewSupported", "redraft 1qb half", "redraft-ppr-std"],
    ["fewSupported", "dynasty sflex tep", "dynasty-ppr-sflex"],
    ["fewSupported", "dynasty idp", "dynasty-ppr-sflex"],
    ["redraftOnly", "dynasty sflex tep", null],
    ["redraftOnly", "empty", "redraft-std"],
    ["pprInactive", "dynasty idp", null],
    ["pprInactive", "odd type", "redraft-half-std"],
  ] as const)("%s boards, %s league: %s", async (setup, name, expected) => {
    expect(await grade(setup, name)).toBe(expected);
  });
});

describe("resolveGradingFormat when the format cannot be read", () => {
  it("throws in place of answering that there is no board", async () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: null, error: { message: "down" } }),
    };
    await expect(
      resolveGradingFormat(
        { from: () => query } as never,
        LEAGUES["redraft 1qb ppr"] as unknown as SleeperLeague,
        async () => ({ disabledFormatSlugs: [] }) as unknown as SignalCheckSettings,
      ),
    ).rejects.toThrow("format read failed");
  });
});
