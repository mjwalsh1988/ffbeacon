import { describe, expect, it } from "vitest";
import { loadRound } from "@/lib/would-you-rather/round";

/** The three reads loadRound makes, answered from a cached grade. */
const ROWS: Record<string, unknown> = {
  would_you_rather_trades: {
    id: "t1",
    league_id: "l1",
    transaction_id: "x1",
    sleeper_transaction_id: "s1",
    season: "2026",
    week: 3,
    graded: { result: { view: { sides: [] }, assetMeta: {} }, formatNotice: null },
    graded_at: new Date().toISOString(),
  },
  leagues: {
    name: "Test League",
    season: "2026",
    metadata: {},
    total_rosters: 12,
    roster_positions: ["QB", "RB"],
    scoring_settings: { rec: 1, pass_td: 4 },
  },
  league_transactions: { adds: { p1: 1, p2: 2 }, draft_picks: [], created_at_sleeper: null },
};

const adminWith = (rows: Record<string, unknown>) => ({
  from: (table: string) => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: rows[table] }),
    };
    return query;
  },
}) as unknown as Parameters<typeof loadRound>[0];

const firstDownLabel = async (scoring_settings: unknown) => {
  const league = { ...(ROWS.leagues as object), scoring_settings };
  const loaded = await loadRound(adminWith({ ...ROWS, leagues: league }), "t1");
  return loaded?.round.scoringTags.find((t) => t.key === "sc-fd")?.label;
};

describe("loadRound", () => {
  it("sends scoring tag labels without their details", async () => {
    const loaded = await loadRound(adminWith(ROWS), "t1");
    expect(loaded?.round.scoringTags.map((t) => t.label)).toEqual(["PPR", "Pass TD 4"]);
    for (const tag of loaded!.round.scoringTags) expect(tag).not.toHaveProperty("details");
  });

  it("puts uneven first down values in the label, and keeps the short one when equal", async () => {
    expect(await firstDownLabel({ rec_fd: 0.5, rush_fd: 0.25 })).toBe("1st down rec 0.5, rush 0.25");
    expect(await firstDownLabel({ rec_fd: 0.5, rush_fd: 0.5 })).toBe("1st down +0.5");
  });
});
