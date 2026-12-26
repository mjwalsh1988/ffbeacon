import { describe, expect, it } from "vitest";
import { readTryLog } from "./try-log";

const entry = { template_key: "game_line" as const, params: null, answer_count: 3, outcome: "too_few" as const };

describe("readTryLog", () => {
  it("lists every try and names the runs whose log was not kept", () => {
    const out = readTryLog([
      { started_at: "a", result: { runs: [{ gameDate: "2026-12-01", log: [entry] }, { skipped: true }] } },
      { started_at: "b", result: { truncated: true, runs: "[omitted: 5000 bytes]" } },
      { started_at: "c", result: null },
    ]);
    expect(out.tries).toEqual([{ gameDate: "2026-12-01", ranAt: "a", ...entry }]);
    expect(out.omittedRuns).toEqual(["b"]);
  });
});
