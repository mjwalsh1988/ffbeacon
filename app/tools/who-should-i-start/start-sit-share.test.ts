import { describe, expect, it } from "vitest";
import type { StartSitBoard } from "@/lib/start-sit/load";
import type { StartSitVerdict } from "@/lib/start-sit/types";
import { buildShareParams } from "./start-sit-board";

const board = {
  candidates: [{ slug: "a" }, { slug: "b" }],
  week: 16,
  format: { slug: "redraft-ppr-tep" },
  sourceSlug: "ffbeacon",
} as unknown as StartSitBoard;
const verdict = { startCount: 1 } as StartSitVerdict;

describe("buildShareParams", () => {
  it("carries the league and roster in league mode", () => {
    const params = buildShareParams(board, verdict, { leagueId: "1048", rosterId: 8 });
    expect(params.get("league")).toBe("1048");
    expect(params.get("roster")).toBe("8");
    expect(params.get("week")).toBe("16");
  });

  it("is unchanged with no league", () => {
    expect(buildShareParams(board, verdict, null).toString()).toBe(
      "p=a%2Cb&start=1&week=16&format=redraft-ppr-tep&source=ffbeacon",
    );
  });
});
