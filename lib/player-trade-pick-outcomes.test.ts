import { beforeEach, describe, expect, it, vi } from "vitest";

const loadPickOutcomes = vi.hoisted(() => vi.fn());
vi.mock("@/lib/pick-outcomes", () => ({ loadPickOutcomes }));

import { loadPlayerTradePickOutcomes } from "./player-trade-pick-outcomes";
import type { PlayerTrade } from "@/lib/player-trades";

const trade = (leagueRowId: string, transactionId: string) =>
  ({
    leagueRowId,
    transactionId,
    createdAtSleeper: null,
    raw: { draftPicks: [transactionId] },
  }) as unknown as PlayerTrade;

beforeEach(() => {
  loadPickOutcomes.mockReset();
  loadPickOutcomes.mockImplementation(
    async (_db, params: { trades: Array<{ sleeperTransactionId: string }> }) =>
      new Map(params.trades.map((t) => [t.sleeperTransactionId, new Map()])),
  );
});

describe("loadPlayerTradePickOutcomes", () => {
  it("looks each league up once, with only the trades shown", async () => {
    const out = await loadPlayerTradePickOutcomes({} as never, [
      trade("A", "1"),
      trade("B", "2"),
      trade("A", "3"),
    ]);
    expect(loadPickOutcomes).toHaveBeenCalledTimes(2);
    expect(loadPickOutcomes.mock.calls[0][1]).toEqual({
      leagueRowId: "A",
      trades: [
        { sleeperTransactionId: "1", createdAtSleeper: null, draftPicks: ["1"] },
        { sleeperTransactionId: "3", createdAtSleeper: null, draftPicks: ["3"] },
      ],
    });
    expect([...out.keys()].sort()).toEqual(["1", "2", "3"]);
  });

  it("reads nothing when there are no trades", async () => {
    expect((await loadPlayerTradePickOutcomes({} as never, [])).size).toBe(0);
    expect(loadPickOutcomes).not.toHaveBeenCalled();
  });
});
