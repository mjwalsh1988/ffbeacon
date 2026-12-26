/** A stored grade is served for a day, so a failed read must throw (audit 285). */
import { describe, expect, it, vi } from "vitest";

const analyzeLeagueTrades = vi.hoisted(() =>
  vi.fn(async () => ({ results: new Map(), formatDisplay: null, formatNotice: null, enabled: true })),
);
vi.mock("@/lib/league-signal-check", () => ({ analyzeLeagueTrades }));

import { gradeLeagueTrades, type WyrLeagueRow } from "./grade";

describe("gradeLeagueTrades", () => {
  it("asks the grader to throw on a failed read", async () => {
    await gradeLeagueTrades({} as never, { id: "l", metadata: {} } as unknown as WyrLeagueRow, [
      {
        sleeperTransactionId: "1",
        adds: null,
        draftPicks: [],
        createdAtSleeper: null,
        rosterPair: [1, 2],
      },
    ]);
    expect(analyzeLeagueTrades).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ throwOnReadError: true }),
    );
  });
});
