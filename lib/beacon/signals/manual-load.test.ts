import { describe, expect, it } from "vitest";
import { loadManualSignals } from "./manual";

describe("loadManualSignals", () => {
  it("reads oldest first by creation then id, past 1,000 rows", async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => ({ id: `s${i}`, created_at: "2026-01-01T00:00:00Z" }));
    const orders: string[] = [];
    const builder = {
      select: () => builder,
      eq: () => builder,
      or: () => builder,
      order: (column: string) => (orders.push(column), builder),
      range: async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null }),
    };
    const loaded = await loadManualSignals({ from: () => builder } as never, Date.now());
    expect(loaded).toHaveLength(1001);
    expect(orders.slice(0, 2)).toEqual(["created_at", "id"]);
  });
});
