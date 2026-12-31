import { describe, expect, it } from "vitest";
import { buildRankingsFaq, type RankingsFaqInput } from "./faq";

function answers(
  slug: string,
  leagueType: string,
  sourceSlug: string | null,
  extra: Partial<RankingsFaqInput> = {},
): string {
  const input: RankingsFaqInput = {
    format: {
      slug,
      display_name: slug,
      league_type: leagueType,
      scoring_type: "ppr",
      is_superflex: false,
    } as RankingsFaqInput["format"],
    rows: [],
    pulse: { cliff: null, withWindow: 0, biggestRiser: null } as unknown as RankingsFaqInput["pulse"],
    position: null,
    sourceSlug,
    sourceLabel: "FF Beacon",
    cadence: "daily",
    topValue: null,
    cappedTotal: null,
    ...extra,
  };
  return buildRankingsFaq(input)
    .map((item) => item.answer)
    .join(" ");
}

describe("figures on the rankings FAQ", () => {
  const read = (extra: Partial<RankingsFaqInput>) =>
    answers("dynasty-ppr-std", "dynasty", "fantasycalc", extra);

  it("states the top value of the full board, and no scale without one", () => {
    expect(read({ topValue: 12112 })).toContain("The most expensive player on the full board is at 12,112.");
    expect(read({})).not.toContain("most expensive player");
    expect(read({})).not.toContain("10,000");
  });

  it("says when the view is a cut of the board", () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({
      name: `P${i}`,
      team: null,
      value: 1,
      tier: 1,
    })) as unknown as RankingsFaqInput["rows"];
    const text = read({ rows, cappedTotal: 699 });
    expect(text).toContain("This view shows the top 500 of 699 ranked players. Pick a position to see everyone.");
    expect(text).not.toContain("Nothing is held back");
    expect(read({})).toContain("Nothing is held back");
  });

  it("counts movement within the cut on a capped view, and the board otherwise", () => {
    const rows = Array.from({ length: 500 }, () => ({})) as unknown as RankingsFaqInput["rows"];
    const pulse = {
      cliff: { position: "RB", tier: 1, drop: 900 },
      withWindow: 495,
      rising: 200,
      falling: 290,
      holding: 5,
      biggestRiser: { name: "Up Man", pct: 12 },
      biggestFaller: { name: "Down Man", pct: -9 },
    } as unknown as RankingsFaqInput["pulse"];
    const named = rows.map((_, i) => ({ name: `P${i}`, team: null, value: 1, tier: 1 })) as unknown as typeof rows;

    const cut = read({ rows: named, pulse, cappedTotal: 699 });
    expect(cut).toContain("Of the 495 players counted in this top 500, 200 gained value");
    expect(cut).toContain("at least 5% of the highest value in this top 500. Up Man is the biggest climber among them");
    expect(cut).toContain("The steepest drop in this top 500 right now is at RB");
    expect(cut).not.toContain("on this board");

    const full = read({ rows: named, pulse });
    expect(full).toContain("Of the 495 players counted on this board, 200 gained value");
    expect(full).toContain("at least 5% of the highest value on this board.");
    expect(full).not.toContain("top 500");

    expect(read({ rows: named, pulse, position: "RB" })).toContain("of the highest value at this position.");
  });

  it("makes no claim that nothing is ranked by hand", () => {
    const rows = [{ name: "A", team: null, value: 5, tier: 1 }] as unknown as RankingsFaqInput["rows"];
    for (const cappedTotal of [null, 699]) {
      const text = read({ rows, cappedTotal });
      expect(text).not.toContain("hand-ranked");
      expect(text).not.toContain("opinion");
      expect(text).toContain("no account");
    }
  });
});

describe("best ball wording on the rankings FAQ", () => {
  it.each([
    ["bestball-ppr-std", "redraft"],
    ["bestball-ppr-sflex", "redraft"],
    ["bestball-dynasty-ppr-sflex", "dynasty"],
  ])("says %s uses the regular %s values", (slug, leagueType) => {
    const text = answers(slug, leagueType, "ffbeacon");
    expect(text).toContain(
      `FF Beacon does not adjust values for best ball. This board uses the regular ${leagueType} values.`,
    );
    expect(text).not.toContain("boom-or-bust");
  });

  it("does not promise a reprice on a copied board, and still does elsewhere", () => {
    const copied = answers("bestball-ppr-std", "redraft", "ffbeacon");
    expect(copied).toContain("Switch format with the Values button in the site header.");
    expect(copied).not.toContain("reprices");
    expect(answers("redraft-ppr-std", "redraft", "ffbeacon")).toContain(
      "Switch format with the Values button in the site header and the whole board reprices.",
    );
  });

  it("says nothing about copied values on a regular board", () => {
    expect(answers("redraft-ppr-std", "redraft", "ffbeacon")).not.toContain("best ball");
  });

  it("says nothing about copied values for another source", () => {
    expect(answers("bestball-ppr-std", "redraft", "ktc")).not.toContain("adjust values for best ball");
    expect(answers("bestball-ppr-std", "redraft", null)).not.toContain("adjust values for best ball");
  });
});
