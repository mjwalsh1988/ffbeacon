import { describe, expect, it } from "vitest";
import { resolveLeagueFormatForSource } from "@/lib/league-format-resolution";
import { detectLeagueFormat } from "@/lib/on-the-clock/format-detect";
import {
  deriveLeagueFormat,
  type DerivedFormat,
  type FormatCandidate,
} from "@/lib/sleeper-to-format";
import type { SleeperLeague } from "@/lib/sleeper";
import { pickStartSitValueInputs } from "@/lib/start-sit-league-values";

/**
 * One rule for which value board a league uses. The league pages resolve it
 * through resolveLeagueFormatForSource; On The Clock resolves it through
 * detectLeagueFormat. Both must name the same board for every league shape.
 */

type Row = {
  slug: string;
  league_type: "redraft" | "dynasty";
  scoring_type: "ppr" | "half_ppr" | "standard";
  is_superflex: boolean;
  te_premium_bonus: number;
  display_order: number;
};

const ROWS: Row[] = [
  ["redraft-ppr-std", "redraft", "ppr", false, 0, 1],
  ["redraft-half-std", "redraft", "half_ppr", false, 0, 2],
  ["redraft-std-std", "redraft", "standard", false, 0, 3],
  ["redraft-ppr-sflex", "redraft", "ppr", true, 0, 4],
  ["redraft-ppr-tep", "redraft", "ppr", false, 0.5, 5],
  ["redraft-ppr-tep-sflex", "redraft", "ppr", true, 0.5, 6],
  ["dynasty-ppr-std", "dynasty", "ppr", false, 0, 7],
  ["dynasty-ppr-sflex", "dynasty", "ppr", true, 0, 8],
  ["dynasty-ppr-tep-sflex", "dynasty", "ppr", true, 0.5, 9],
  ["dynasty-ppr-tep", "dynasty", "ppr", false, 0.5, 10],
  ["bestball-ppr-std", "redraft", "ppr", false, 0, 11],
  ["bestball-ppr-sflex", "redraft", "ppr", true, 0, 12],
  ["bestball-dynasty-ppr-sflex", "dynasty", "ppr", true, 0, 13],
].map(([slug, league_type, scoring_type, is_superflex, te_premium_bonus, display_order]) => ({
  slug,
  league_type,
  scoring_type,
  is_superflex,
  te_premium_bonus,
  display_order,
})) as Row[];

const BEACON_UNSUPPORTED = new Set(["redraft-half-std", "redraft-std-std"]);
const BEACON_SLUGS = ROWS.map((r) => r.slug).filter((s) => !BEACON_UNSUPPORTED.has(s));

const formats = ROWS.map((r) => ({ ...r, display_name: r.slug }));
const candidates: FormatCandidate[] = ROWS.filter((r) => !BEACON_UNSUPPORTED.has(r.slug)).map(
  (r) => ({
    slug: r.slug,
    display: r.slug,
    league_type: r.league_type,
    scoring_type: r.scoring_type,
    is_superflex: r.is_superflex,
    is_tep: r.te_premium_bonus > 0,
    display_order: r.display_order,
  }),
);

/** A minimal Sleeper league that derives to exactly this format. */
function leagueFor(d: Required<DerivedFormat>): SleeperLeague {
  const rec = d.scoring_type === "ppr" ? 1 : d.scoring_type === "half_ppr" ? 0.5 : 0;
  return {
    settings: { type: d.league_type === "dynasty" ? 2 : 0, best_ball: d.is_best_ball ? 1 : 0 },
    scoring_settings: { rec, ...(d.is_tep ? { bonus_rec_te: 0.5 } : {}) },
    roster_positions: ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", ...(d.is_superflex ? ["SUPER_FLEX"] : [])],
  } as unknown as SleeperLeague;
}

function allCombos(): Required<DerivedFormat>[] {
  const out: Required<DerivedFormat>[] = [];
  for (const league_type of ["redraft", "dynasty"] as const) {
    for (const scoring_type of ["ppr", "half_ppr", "standard"] as const) {
      for (const is_superflex of [false, true]) {
        for (const is_tep of [false, true]) {
          for (const is_best_ball of [false, true]) {
            out.push({ league_type, scoring_type, is_superflex, is_tep, is_best_ball });
          }
        }
      }
    }
  }
  return out;
}

function leagueRule(d: Required<DerivedFormat>): string | null {
  return (
    resolveLeagueFormatForSource(formats, d, { supported_format_slugs: BEACON_SLUGS })?.slug ?? null
  );
}

function onTheClockRule(d: Required<DerivedFormat>): string | null {
  return detectLeagueFormat(leagueFor(d), candidates)?.slug ?? null;
}

describe("league value format rule", () => {
  it("covers 48 league shapes and the fixture derives back to itself", () => {
    const combos = allCombos();
    expect(combos).toHaveLength(48);
    for (const d of combos) {
      expect(deriveLeagueFormat(leagueFor(d))).toEqual(d);
    }
  });

  it("the league pages and On The Clock pick the same board for every shape", () => {
    for (const d of allCombos()) {
      const label = JSON.stringify(d);
      const a = leagueRule(d);
      const b = onTheClockRule(d);
      expect(a, `league pages for ${label}`).not.toBeNull();
      expect(b, `On The Clock for ${label}`).toBe(a);
    }
  });

  it("Who Should I Start in league mode prices every shape on the league board and FF Beacon values", () => {
    for (const d of allCombos()) {
      const slug = leagueRule(d);
      expect(slug).not.toBeNull();
      const picked = pickStartSitValueInputs({
        league: { coverage: "fallback", formatSlug: slug },
        headerFormatSlug: "header-format",
        readerSourceSlug: "ktc",
      });
      expect(picked).toEqual({ formatSlug: slug, sourceSlug: "ffbeacon", leagueForced: true });
    }
  });

  it("half PPR 1QB with a tight end bonus is redraft-ppr-tep", () => {
    const d = { league_type: "redraft", scoring_type: "half_ppr", is_superflex: false, is_tep: true, is_best_ball: false } as const;
    expect(leagueRule(d)).toBe("redraft-ppr-tep");
    expect(onTheClockRule(d)).toBe("redraft-ppr-tep");
  });

  it("half PPR 1QB without a tight end bonus is redraft-ppr-std", () => {
    const d = { league_type: "redraft", scoring_type: "half_ppr", is_superflex: false, is_tep: false, is_best_ball: false } as const;
    expect(leagueRule(d)).toBe("redraft-ppr-std");
    expect(onTheClockRule(d)).toBe("redraft-ppr-std");
  });

  it("dynasty half PPR superflex with a tight end bonus is dynasty-ppr-tep-sflex", () => {
    const d = { league_type: "dynasty", scoring_type: "half_ppr", is_superflex: true, is_tep: true, is_best_ball: false } as const;
    expect(leagueRule(d)).toBe("dynasty-ppr-tep-sflex");
    expect(onTheClockRule(d)).toBe("dynasty-ppr-tep-sflex");
  });
});
