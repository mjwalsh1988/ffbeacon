import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadBoardBuckets, loadFormatsWithBoards } from "./guide-data";

type Result = { data: unknown[] | null; error: { message: string } | null };

const OK: Result = { data: [], error: null };
const DOWN: Result = { data: null, error: { message: "down" } };

/** A client whose answer is chosen by table, or by the category filtered on. */
function client(answers: Record<string, Result>) {
  return {
    from: (table: string) => {
      let key = table;
      const chain = {
        select: () => chain,
        eq: (column: string, value: string) => {
          if (column === "category") key = value;
          return chain;
        },
        order: () => chain,
        limit: () => chain,
        in: () => chain,
        then: (resolve: (r: Result) => unknown) => resolve(answers[key] ?? OK),
      };
      return chain;
    },
  } as unknown as Parameters<typeof loadBoardBuckets>[0];
}

const PARAMS = { formatSlug: "redraft-ppr", season: 2026 };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadBoardBuckets", () => {
  it("reports nothing failed for an empty board", async () => {
    const board = await loadBoardBuckets(client({}), PARAMS);
    expect(board.failed).toEqual({ steals: false, swings: false, fades: false });
  });

  it("flags only the list whose read failed, and logs it", async () => {
    const board = await loadBoardBuckets(client({ steal: DOWN }), PARAMS);
    expect(board.failed).toEqual({ steals: true, swings: false, fades: false });
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});

describe("loadFormatsWithBoards", () => {
  it("does not read a failed board list as no boards", async () => {
    const result = await loadFormatsWithBoards(client({ draft_value_board_formats: DOWN }));
    expect(result).toEqual({ formats: [], season: null, failed: true });
    expect(console.error).toHaveBeenCalled();
  });

  it("flags a failed format read", async () => {
    const result = await loadFormatsWithBoards(
      client({
        draft_value_board_formats: {
          data: [{ format_slug: "redraft-ppr", season: 2026 }],
          error: null,
        },
        format_configs: DOWN,
      }),
    );
    expect(result.failed).toBe(true);
    expect(result.season).toBe(2026);
  });
});
