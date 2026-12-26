import { describe, expect, it, vi } from "vitest";
import { leftOutNote } from "./hot-claim-words";
import { readSavedBoard } from "./saved-boards";
import type { WaiverBoard } from "./types";

type Client = Parameters<typeof readSavedBoard>[0];

function client(result: {
  data: unknown;
  error: { code?: string; message: string } | null;
}): Client {
  const chain: Record<string, unknown> = {};
  for (const method of ["from", "select", "eq", "limit"]) chain[method] = () => chain;
  chain.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return chain as unknown as Client;
}

const board = {
  season: 2026,
  week: 3,
  currentWeek: 3,
  rows: [
    {
      position: "RB",
      opportunity: {
        lastTouches: null,
        lastWeek: null,
        priorTouches: null,
        touchDelta: null,
        snapPct: null,
        snapWeek: null,
        lastPoints: null,
        weeksPlayed: 0,
      },
      rosterRate: null,
      projection: { points: 11, rawPoints: 11, beatRate: null },
      pointsAboveReplacement: null,
      opponent: null,
      reason: "projects for 11.0 points",
    },
  ],
} as unknown as WaiverBoard;

const key = { season: 2026, week: 3, formatConfigId: "f", source: "s" };

describe("readSavedBoard", () => {
  it("shows the stored figures under the live week, in the past tense", async () => {
    const saved = await readSavedBoard(
      client({ data: [{ board: { ...board, shapeVersion: 1 }, saved_at: "2026-09-22T10:00:00Z" }], error: null }),
      key,
      16,
    );
    expect(saved.board?.currentWeek).toBe(16);
    expect(saved.board?.savedAt).toBe("2026-09-22T10:00:00Z");
    expect(saved.board?.rows[0].reason.toLowerCase()).toContain("projected for 11.0 points");
    expect(leftOutNote(saved.board!)).toContain("were left out");
  });

  it("keeps no copy apart from a failed read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const read = (data: unknown, error: { code?: string; message: string } | null = null) =>
      readSavedBoard(client({ data, error }), key, 16);
    expect(await read([])).toEqual({ board: null, failed: false });
    expect(await read(null, { code: "PGRST205", message: "no table" })).toEqual({
      board: null,
      failed: false,
    });
    expect(await read(null, { message: "timeout" })).toEqual({ board: null, failed: true });
  });

  it("treats a copy of an unknown shape as no copy", async () => {
    const stored = { data: [{ board: { ...board, shapeVersion: 2 }, saved_at: "x" }], error: null };
    expect(await readSavedBoard(client(stored), key, 16)).toEqual({ board: null, failed: false });
  });
});
