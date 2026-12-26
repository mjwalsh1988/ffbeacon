import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ validate: vi.fn(), evaluate: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/trade-impact/evaluate", () => ({
  validateProposal: mocks.validate,
  evaluateValidatedTrade: mocks.evaluate,
}));

import { evaluateExecutedTrade } from "./trade-impact";

const run = async (outRosterIds: number[]) => {
  mocks.validate.mockResolvedValue({
    ok: true,
    validated: { finder: { seasonComplete: false, seasonDone: outRosterIds.includes(1), outRosterIds } },
  });
  await evaluateExecutedTrade({} as never, {
    sleeperLeagueId: "1",
    sourceSlug: null,
    rosterA: 1,
    rosterB: 2,
    aReceived: [],
    bReceived: [],
  } as never);
  return mocks.evaluate.mock.calls.at(-1)![2].finder.seasonDone;
};

describe("a report's trade, whose teams are still playing", () => {
  beforeEach(() => mocks.evaluate.mockResolvedValue({ ok: false, error: "stop here" }));

  it("does not turn on which team is read first", async () => {
    expect(await run([1])).toBe(false);
    expect(await run([2])).toBe(false);
    expect(await run([1, 2])).toBe(true);
  });
});
