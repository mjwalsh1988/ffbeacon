import { beforeEach, describe, expect, it, vi } from "vitest";

/** What the cached callbacks returned, which is what the real cache stores. */
const stored: unknown[] = [];
const keys: string[][] = [];

vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, key: string[]) => async () => {
    keys.push(key);
    const value = await fn();
    // The real cache stores JSON.
    const copy = JSON.parse(JSON.stringify(value));
    stored.push(copy);
    return copy;
  },
}));
const leagues = { error: null as { message: string } | null };
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        in: async () => ({ data: [{ id: "L1", metadata: {} }], error: leagues.error }),
      }),
    }),
  }),
}));
vi.mock("@/lib/league-signal-check", () => ({ analyzeLeagueTrades: vi.fn() }));
vi.mock("@/lib/pick-outcomes", () => ({ loadPickOutcomes: vi.fn() }));

import { loadPlayerTradeGradesCached } from "./player-trade-grades";
import { analyzeLeagueTrades } from "@/lib/league-signal-check";
import { loadPickOutcomes } from "@/lib/pick-outcomes";
import type { PlayerTrade } from "@/lib/player-trades";

const trades = [
  {
    transactionId: "tx1",
    leagueRowId: "L1",
    createdAtSleeper: null,
    sides: [{ rosterId: 1, sideLabel: "Team 1" }],
    raw: { adds: {}, drops: {}, draftPicks: [] },
  },
] as unknown as PlayerTrade[];

const view = {
  view: {
    verdictLabel: "Near even",
    sides: [
      { side: "a", teamLabel: null },
      { side: "b", teamLabel: null },
    ],
  },
  assetMeta: { a: [], b: [] },
  startup: null,
};
const numbered = {
  ...view,
  view: {
    ...view.view,
    sides: [
      { side: "a", teamLabel: "Team 1" },
      { side: "b", teamLabel: "Team 2" },
    ],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  stored.length = 0;
  keys.length = 0;
  leagues.error = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(analyzeLeagueTrades).mockResolvedValue({
    results: new Map([["tx1", view]]),
  } as never);
  vi.mocked(loadPickOutcomes).mockResolvedValue(
    new Map([["tx1", new Map([["2026:1:1:2", { kind: "unknown", reason: "no-result" }]])]]),
  );
});

describe("loadPlayerTradeGradesCached", () => {
  it("stores a clean result and gives back Maps after the JSON round trip", async () => {
    const out = await loadPlayerTradeGradesCached("99", trades);

    expect(stored).toHaveLength(1);
    expect(out.graded.get("tx1")).toEqual(numbered);
    expect(out.pickOutcomes.get("tx1")?.get("2026:1:1:2")).toEqual({
      kind: "unknown",
      reason: "no-result",
    });
    expect(out.failedLeagues.size).toBe(0);
    expect(keys[0]).toEqual(["player-trade-grades", "v1", "99", "tx1", expect.any(String)]);
    expect(vi.mocked(analyzeLeagueTrades).mock.calls[0]?.[1].throwOnReadError).toBe(true);
  });

  it("asks for a new entry once the five minute bucket has passed", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(600_000);
    await loadPlayerTradeGradesCached("99", trades);
    now.mockReturnValue(900_000);
    await loadPlayerTradeGradesCached("99", trades);
    now.mockRestore();

    expect(keys.map((k) => k.at(-1))).toEqual(["2", "3"]);
  });

  it("numbers the two sides of each trade, whatever other trades the league has", async () => {
    // Roster 5 is the second side of one trade and the first of the next.
    const two = [
      { ...trades[0], sides: [{ rosterId: 1, sideLabel: "Team 1" }, { rosterId: 5, sideLabel: "Team 2" }] },
      {
        ...trades[0],
        transactionId: "tx2",
        sides: [{ rosterId: 5, sideLabel: "Team 1" }, { rosterId: 8, sideLabel: "Team 2" }],
      },
    ] as unknown as PlayerTrade[];
    vi.mocked(analyzeLeagueTrades).mockResolvedValue({
      results: new Map([
        ["tx1", view],
        ["tx2", view],
      ]),
    } as never);

    const out = await loadPlayerTradeGradesCached("99", two);

    for (const txId of ["tx1", "tx2"]) {
      expect(out.graded.get(txId)?.view.sides.map((s) => s.teamLabel)).toEqual(["Team 1", "Team 2"]);
    }
  });

  it("serves a failed league without storing it", async () => {
    vi.mocked(analyzeLeagueTrades).mockRejectedValue(new Error("timeout"));

    const out = await loadPlayerTradeGradesCached("99", trades);

    expect(out.failedLeagues.has("L1")).toBe(true);
    expect(out.graded.size).toBe(0);
    expect(stored).toEqual([]);
  });

  it("serves a failed pick outcome read without storing it", async () => {
    vi.mocked(loadPickOutcomes).mockResolvedValue(
      new Map([["tx1", new Map([["2026:1:1:2", { kind: "unknown", reason: "read-failed" }]])]]),
    );

    const out = await loadPlayerTradeGradesCached("99", trades);

    expect(out.graded.size).toBe(1);
    expect(out.pickOutcomes.get("tx1")?.size).toBe(1);
    expect(stored).toEqual([]);
  });

  it("lets a failed leagues read reach the caller", async () => {
    leagues.error = { message: "boom" };

    await expect(loadPlayerTradeGradesCached("99", trades)).rejects.toThrow("leagues read failed");
    expect(stored).toEqual([]);
  });
});
