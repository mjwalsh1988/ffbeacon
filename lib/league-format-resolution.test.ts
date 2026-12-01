import { describe, expect, it } from "vitest";
import {
  describeDerived,
  pickLeagueTypeSafeFormat,
  resolveLeagueContext,
  resolveLeagueFormatForSource,
} from "./league-format-resolution";
import type { SleeperLeague } from "./sleeper";
import { deriveLeagueFormat, type DerivedFormat } from "./sleeper-to-format";

type Row = {
  slug: string;
  display_name: string;
  league_type: string;
  scoring_type: string;
  is_superflex: boolean;
  display_order: number | null;
  te_premium_bonus: number | null;
};

const row = (slug: string, order: number, over: Partial<Row> = {}): Row => ({
  slug,
  display_name: slug,
  league_type: slug.includes("dynasty") ? "dynasty" : "redraft",
  scoring_type: slug.includes("-half-") ? "half_ppr" : slug.includes("-std-std") ? "standard" : "ppr",
  is_superflex: slug.includes("sflex"),
  display_order: order,
  te_premium_bonus: slug.includes("-tep") ? 0.5 : 0,
  ...over,
});

// The active boards, in their production display order.
const FORMATS: Row[] = [
  row("redraft-ppr-std", 1),
  row("redraft-half-std", 2),
  row("redraft-std-std", 3),
  row("redraft-ppr-sflex", 4),
  row("redraft-ppr-tep", 5),
  row("redraft-ppr-tep-sflex", 6),
  row("dynasty-ppr-std", 7),
  row("dynasty-ppr-sflex", 8),
  row("dynasty-ppr-tep-sflex", 9),
  row("dynasty-ppr-tep", 10),
  row("bestball-ppr-std", 11),
  row("bestball-ppr-sflex", 12),
  row("bestball-dynasty-ppr-sflex", 13),
];

const derived = (over: Partial<DerivedFormat>): DerivedFormat => ({
  league_type: "redraft",
  scoring_type: "ppr",
  is_superflex: false,
  is_tep: false,
  ...over,
});

describe("pickLeagueTypeSafeFormat", () => {
  it("weighs TE premium: a half PPR TEP league lands on the TEP board, not the first PPR board", () => {
    const supported = FORMATS.map((f) => f.slug).filter((s) => s !== "redraft-half-std");
    const picked = pickLeagueTypeSafeFormat(FORMATS, derived({ scoring_type: "half_ppr", is_tep: true }), supported);
    expect(picked?.slug).toBe("redraft-ppr-tep");
  });

  it("keeps a dynasty TEP superflex league on the TEP superflex board", () => {
    const picked = pickLeagueTypeSafeFormat(
      FORMATS,
      derived({ league_type: "dynasty", scoring_type: "half_ppr", is_superflex: true, is_tep: true }),
      null,
    );
    expect(picked?.slug).toBe("dynasty-ppr-tep-sflex");
  });

  it("never crosses league type", () => {
    const supported = ["redraft-ppr-std", "redraft-ppr-sflex"];
    expect(pickLeagueTypeSafeFormat(FORMATS, derived({ league_type: "dynasty" }), supported)).toBeNull();
  });

  it("keeps a best ball league on a best ball board when the source has one", () => {
    const picked = pickLeagueTypeSafeFormat(
      FORMATS,
      derived({ scoring_type: "half_ppr", is_best_ball: true }),
      ["redraft-ppr-std", "bestball-ppr-std"],
    );
    expect(picked?.slug).toBe("bestball-ppr-std");
  });

  it("keeps a managed league off the best ball board", () => {
    const picked = pickLeagueTypeSafeFormat(FORMATS, derived({ scoring_type: "half_ppr" }), [
      "bestball-ppr-std",
      "redraft-ppr-std",
    ]);
    expect(picked?.slug).toBe("redraft-ppr-std");
  });
});

describe("describeDerived", () => {
  it("names best ball", () => {
    expect(describeDerived(derived({ is_best_ball: true, is_superflex: true }))).toBe(
      "Best Ball Redraft PPR Superflex",
    );
  });
});

// ---------- resolveLeagueFormatForSource agrees with resolveLeagueContext ----------
//
// Power rankings are stored only for the board resolveLeagueFormatForSource
// names (lib/league-power-rankings.ts combosForLeague), and every league page
// asks for the board resolveLeagueContext names. If the two ever disagree for
// some league and source, that league has an empty rankings table. So the pure
// function is checked against the real one for every kind of league there is,
// against the production formats and the production sources and their lists.

const SOURCES = [
  {
    slug: "ffbeacon",
    supported: [
      "redraft-ppr-std",
      "redraft-ppr-sflex",
      "redraft-ppr-tep",
      "redraft-ppr-tep-sflex",
      "dynasty-ppr-std",
      "dynasty-ppr-tep",
      "dynasty-ppr-sflex",
      "dynasty-ppr-tep-sflex",
      "bestball-ppr-std",
      "bestball-ppr-sflex",
      "bestball-dynasty-ppr-sflex",
    ],
  },
  {
    slug: "ktc",
    supported: [
      "dynasty-ppr-std",
      "dynasty-ppr-sflex",
      "dynasty-ppr-tep-sflex",
      "redraft-ppr-std",
      "redraft-ppr-sflex",
    ],
  },
  {
    slug: "fantasycalc",
    supported: [
      "redraft-std-std",
      "redraft-half-std",
      "redraft-ppr-std",
      "redraft-ppr-sflex",
      "dynasty-ppr-std",
      "dynasty-ppr-sflex",
    ],
  },
  { slug: "dynastyprocess", supported: ["dynasty-ppr-std", "dynasty-ppr-sflex"] },
  { slug: "everything", supported: null as string[] | null },
  { slug: "nothing", supported: [] as string[] },
].map((s, i) => ({
  slug: s.slug,
  display_name: s.slug,
  description: null,
  priority: i + 1,
  is_default: i === 0,
  data_type: ["rankings"],
  supported_format_slugs: s.supported,
  update_cadence: "daily",
}));

/** Answers the three reads resolveLeagueContext makes, and nothing else. */
function fakeSupabase() {
  return {
    from(table: string) {
      let slug: string | null = null;
      const builder = {
        select: () => builder,
        order: () => builder,
        eq(column: string, value: unknown) {
          if (column === "slug") slug = String(value);
          return builder;
        },
        maybeSingle: async () => ({
          data: FORMATS.some((f) => f.slug === slug) ? { id: `id-${slug}` } : null,
          error: null,
        }),
        then(resolve: (value: { data: unknown; error: null }) => unknown) {
          const data =
            table === "source_registry"
              ? SOURCES
              : FORMATS.map((f) => ({ ...f, id: `id-${f.slug}`, is_default: false }));
          return Promise.resolve({ data, error: null }).then(resolve);
        },
      };
      return builder;
    },
  };
}

function everyKindOfLeague(): SleeperLeague[] {
  const leagues: SleeperLeague[] = [];
  for (const type of [0, 1, 2, 3]) {
    for (const rec of [0, 0.5, 1]) {
      for (const superflex of [false, true]) {
        for (const tep of [false, true]) {
          for (const bestBall of [0, 1]) {
            leagues.push({
              settings: { type, best_ball: bestBall },
              scoring_settings: { rec, ...(tep ? { bonus_rec_te: 0.5 } : {}) },
              roster_positions: [
                "QB",
                "RB",
                "RB",
                "WR",
                "WR",
                "TE",
                "FLEX",
                ...(superflex ? ["SUPER_FLEX"] : []),
                "BN",
              ],
            } as unknown as SleeperLeague);
          }
        }
      }
    }
  }
  return leagues;
}

describe("resolveLeagueFormatForSource", () => {
  it("names the same board as resolveLeagueContext for every kind of league and every source", async () => {
    const supabase = fakeSupabase() as unknown as Parameters<typeof resolveLeagueContext>[0];
    const leagues = everyKindOfLeague();
    let compared = 0;
    let withBoard = 0;
    for (const league of leagues) {
      const derivedFormat = deriveLeagueFormat(league);
      for (const source of SOURCES) {
        const context = await resolveLeagueContext(supabase, league, source.slug);
        // The requested source must be the one resolved, or the comparison
        // would be about some other source.
        expect(context.sourceSlug).toBe(source.slug);
        const pure = resolveLeagueFormatForSource(FORMATS, derivedFormat, source);
        expect(pure?.slug ?? null, `${JSON.stringify(derivedFormat)} on ${source.slug}`).toBe(
          context.formatSlug,
        );
        compared += 1;
        if (pure) withBoard += 1;
      }
    }
    expect(compared).toBe(96 * SOURCES.length);
    // Not a vacuous pass: most combinations resolve to a board, and some to none.
    expect(withBoard).toBeGreaterThan(300);
    expect(withBoard).toBeLessThan(compared);
  });
});
