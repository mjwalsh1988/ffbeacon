import { describe, expect, it } from "vitest";
import { buildRankingsFaq, type RankingsFaqInput } from "./faq";

function answers(slug: string, leagueType: string, sourceSlug: string | null): string {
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
  };
  return buildRankingsFaq(input)
    .map((item) => item.answer)
    .join(" ");
}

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
