import { describe, expect, it } from "vitest";
import { pickStartSitValueInputs } from "@/lib/start-sit-league-values";

describe("pickStartSitValueInputs", () => {
  it("with no league keeps the header format and the reader's source", () => {
    expect(
      pickStartSitValueInputs({ league: null, headerFormatSlug: "redraft-ppr-std", readerSourceSlug: "ktc" }),
    ).toEqual({ formatSlug: "redraft-ppr-std", sourceSlug: "ktc", leagueForced: false });
  });

  it("with no league and no source keeps a null source", () => {
    expect(
      pickStartSitValueInputs({ league: null, headerFormatSlug: "redraft-ppr-std", readerSourceSlug: null }),
    ).toEqual({ formatSlug: "redraft-ppr-std", sourceSlug: null, leagueForced: false });
  });

  it("an exact league match uses the league format and FF Beacon values", () => {
    expect(
      pickStartSitValueInputs({
        league: { coverage: "exact", formatSlug: "dynasty-ppr-tep-sflex" },
        headerFormatSlug: "redraft-ppr-std",
        readerSourceSlug: "ffbeacon",
      }),
    ).toEqual({ formatSlug: "dynasty-ppr-tep-sflex", sourceSlug: "ffbeacon", leagueForced: true });
  });

  it("a fallback league match uses the closest format and FF Beacon values", () => {
    expect(
      pickStartSitValueInputs({
        league: { coverage: "fallback", formatSlug: "redraft-ppr-std" },
        headerFormatSlug: "dynasty-ppr-std",
        readerSourceSlug: "ktc",
      }),
    ).toEqual({ formatSlug: "redraft-ppr-std", sourceSlug: "ffbeacon", leagueForced: true });
  });

  it("coverage none keeps the header format but still uses FF Beacon values", () => {
    expect(
      pickStartSitValueInputs({
        league: { coverage: "none", formatSlug: null },
        headerFormatSlug: "dynasty-ppr-std",
        readerSourceSlug: "ktc",
      }),
    ).toEqual({ formatSlug: "dynasty-ppr-std", sourceSlug: "ffbeacon", leagueForced: true });
  });

  it("a reader's ?source=ktc never survives in league mode", () => {
    for (const coverage of ["exact", "fallback", "none"] as const) {
      const picked = pickStartSitValueInputs({
        league: { coverage, formatSlug: coverage === "none" ? null : "redraft-ppr-std" },
        headerFormatSlug: "redraft-ppr-std",
        readerSourceSlug: "ktc",
      });
      expect(picked.sourceSlug).toBe("ffbeacon");
    }
  });
});
