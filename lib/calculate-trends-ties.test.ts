import { describe, expect, it } from "vitest";
import { computeTrendRows, type HistoryRow } from "./calculate-trends";

const NOW = Date.parse("2026-06-30T12:00:00.000Z");

function row(id: string, player: string, value: number, daysAgo: number): HistoryRow {
  return {
    id,
    player_id: player,
    format_config_id: "f",
    source: "s",
    value,
    captured_at: new Date(NOW - daysAgo * 86_400_000).toISOString(),
    formula_offset: 0,
  };
}

describe("30-day range with a hand adjustment", () => {
  it("contains the published value and ignores the adjustment's own step", () => {
    const [out] = computeTrendRows(
      [
        row("1", "a", 9871, 20),
        row("2", "a", 9385, 10),
        { ...row("3", "a", 8884, 0), formula_offset: -600 },
      ],
      NOW,
    );
    expect(out.current_value).toBe(8884);
    expect(out.high_30d).toBe(9271);
    expect(out.low_30d).toBe(8785);
  });
});

describe("rank movement between tied players", () => {
  it("is zero when only the row id order changed between captures", () => {
    const out = computeTrendRows(
      [
        // Thirty days ago the rows were stored b, c, a. Today a, b, c.
        row("1", "b", 100, 30),
        row("2", "c", 100, 30),
        row("3", "a", 100, 30),
        row("4", "a", 100, 0),
        row("5", "b", 100, 0),
        row("6", "c", 100, 0),
      ],
      NOW,
    );
    expect(out.map((r) => r.rank_change_30d)).toEqual([0, 0, 0]);
    expect(
      Object.fromEntries(out.map((r) => [r.player_id, r.rank_30d_ago])),
    ).toEqual({ a: 1, b: 2, c: 3 });
  });

  it("still shows movement for a player whose value moved past a tie", () => {
    const out = computeTrendRows(
      [
        row("1", "a", 100, 30),
        row("2", "b", 100, 30),
        row("3", "a", 100, 0),
        row("4", "b", 200, 0),
      ],
      NOW,
    );
    const b = out.find((r) => r.player_id === "b");
    expect(b?.rank_change_30d).toBe(1);
  });
});
