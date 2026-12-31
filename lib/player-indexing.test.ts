import { describe, expect, it, vi } from "vitest";
import { isPlayerRanked, rankedCutoffIso } from "./player-indexing";

function client(result: { data: unknown[] | null; error: { message: string } | null }) {
  const api = { select: () => api, eq: () => api, gte: () => api, limit: async () => result };
  return { from: () => api } as never;
}

describe("isPlayerRanked", () => {
  it("answers yes, no, or null for a failed read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await isPlayerRanked(client({ data: [{ id: "r" }], error: null }), "p")).toBe(true);
    expect(await isPlayerRanked(client({ data: [], error: null }), "p")).toBe(false);
    expect(await isPlayerRanked(client({ data: null, error: { message: "down" } }), "p")).toBeNull();
  });

  it("cuts off 90 days back", () => {
    expect(rankedCutoffIso(Date.parse("2026-04-01T00:00:00Z"))).toBe("2026-01-01T00:00:00.000Z");
  });
});
