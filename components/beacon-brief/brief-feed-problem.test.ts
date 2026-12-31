import { describe, expect, it, vi } from "vitest";
import { loadRelayFeed } from "@/lib/relays/load";

function client(code: string) {
  return answering({ data: null, count: null, error: { code, message: code } });
}

function answering(result: { data: unknown; count: number | null; error: unknown }) {
  const api: Record<string, unknown> = {
    then: (resolve: (v: typeof result) => unknown) => resolve(result),
  };
  for (const m of ["select", "eq", "gte", "lt", "contains", "order", "range"]) api[m] = () => api;
  return { from: () => api } as never;
}

describe("a feed page with nothing to read", () => {
  it("tells a page past the end apart from a failed read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await loadRelayFeed(client("PGRST103"), {}, 9999)).problem).toBe("out_of_range");
    expect((await loadRelayFeed(client("57014"), {}, 2)).problem).toBe("failed");
  });

  // 60 reports make two pages: page 3 starts at the count and gets no error.
  it.each([
    ["all reports", {}],
    ["one team", { teamId: "t" }],
  ])("says a page starting exactly at the end does not exist (%s)", async (_label, filter) => {
    const empty = answering({ data: [], count: 60, error: null });
    expect(await loadRelayFeed(empty, filter, 3)).toEqual({ relays: [], total: 0, problem: "out_of_range" });
  });

  it("leaves a view with no reports as an empty one", async () => {
    const none = answering({ data: [], count: 0, error: null });
    expect((await loadRelayFeed(none, {}, 1)).problem).toBeUndefined();
    expect((await loadRelayFeed(none, {}, 3)).problem).toBeUndefined();
  });
});
