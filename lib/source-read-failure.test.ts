import { describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { getAvailableSources, getAvailableSourcesStrict } from "./source";

function client(answer: { data: unknown; error: { message: string } | null }) {
  const query: Record<string, unknown> = {};
  for (const name of ["select", "eq"]) query[name] = () => query;
  query.order = async () => answer;
  return { from: () => query } as never;
}

describe("a failed source_registry read", () => {
  it("is logged, throws for the strict caller and is not remembered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    bustMemo("ref:sources");
    const down = client({ data: null, error: { message: "down" } });
    await expect(getAvailableSourcesStrict(down)).rejects.toThrow("down");
    expect(await getAvailableSources(down)).toEqual([]);
    expect(console.error).toHaveBeenCalled();
    const up = client({ data: [{ slug: "a" }], error: null });
    expect(await getAvailableSources(up)).toEqual([{ slug: "a" }]);
  });
});
