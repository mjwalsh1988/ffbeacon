import { describe, expect, it } from "vitest";
import { ffbeaconFormatCandidates, ffbeaconFormatCandidatesOrNull } from "./format-detect";

/**
 * A failed read is not an empty answer. ffbeaconFormatCandidatesOrNull returns
 * null when either read fails; ffbeaconFormatCandidates keeps its older
 * behavior for the callers that already rely on it.
 */

type Result = { data: unknown; error: { message: string } | null };

const ROW = {
  slug: "redraft-ppr-std",
  display_name: "Redraft PPR",
  league_type: "redraft",
  scoring_type: "ppr",
  is_superflex: false,
  te_premium_bonus: 0,
  display_order: 1,
};

function client(source: Result, formats: Result) {
  return {
    from(table: string) {
      const result = table === "source_registry" ? source : formats;
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => result,
        order: async () => result,
      };
      return chain;
    },
  } as unknown as Parameters<typeof ffbeaconFormatCandidates>[0];
}

const ok = (data: unknown): Result => ({ data, error: null });
const failed: Result = { data: null, error: { message: "timeout" } };

describe("ffbeaconFormatCandidatesOrNull", () => {
  it("returns the candidates when both reads succeed", async () => {
    const out = await ffbeaconFormatCandidatesOrNull(
      client(ok({ supported_format_slugs: null }), ok([ROW])),
    );
    expect(out).toEqual([
      {
        slug: "redraft-ppr-std",
        display: "Redraft PPR",
        league_type: "redraft",
        scoring_type: "ppr",
        is_superflex: false,
        is_tep: false,
        display_order: 1,
      },
    ]);
  });

  it("returns an empty list, not null, when the reads succeed and nothing is supported", async () => {
    const out = await ffbeaconFormatCandidatesOrNull(
      client(ok({ supported_format_slugs: ["dynasty-ppr-std"] }), ok([ROW])),
    );
    expect(out).toEqual([]);
  });

  it("returns null when the formats read fails", async () => {
    expect(
      await ffbeaconFormatCandidatesOrNull(client(ok({ supported_format_slugs: null }), failed)),
    ).toBeNull();
  });

  it("returns null when the source read fails", async () => {
    expect(await ffbeaconFormatCandidatesOrNull(client(failed, ok([ROW])))).toBeNull();
  });
});

describe("ffbeaconFormatCandidates, unchanged", () => {
  it("still answers with an empty list when the formats read fails", async () => {
    expect(
      await ffbeaconFormatCandidates(client(ok({ supported_format_slugs: null }), failed)),
    ).toEqual([]);
  });

  it("still treats a failed source read as every active format supported", async () => {
    const out = await ffbeaconFormatCandidates(client(failed, ok([ROW])));
    expect(out.map((c) => c.slug)).toEqual(["redraft-ppr-std"]);
  });
});
