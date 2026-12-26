/** A posted verdict stays posted, so a failed grading read must throw (audit 285). */
import { describe, expect, it, vi } from "vitest";

const analyzeLeagueTrades = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/league-signal-check", () => ({ analyzeLeagueTrades }));

import { buildTradeFor, type TxParams, type TxRow } from "./relay";

describe("buildTradeFor", () => {
  it("asks the grader to throw, and lets the failure reach the claim", async () => {
    analyzeLeagueTrades.mockRejectedValue(new Error("down"));
    const params = {
      teams: new Map([
        [1, { name: "A" }],
        [2, { name: "B" }],
      ]),
      sleeperLeague: {},
      league: { id: "l" },
    } as unknown as TxParams;
    const tx = {
      sleeper_transaction_id: "1",
      adds: { "10": 1, "11": 2 },
      draft_picks: [],
      created_at_sleeper: null,
    } as unknown as TxRow;

    await expect(buildTradeFor({} as never, params, tx, "k")).rejects.toThrow("down");
    expect(analyzeLeagueTrades.mock.calls[0]![1]).toMatchObject({ throwOnReadError: true });
  });
});
