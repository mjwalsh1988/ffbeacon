import { describe, expect, it, vi } from "vitest";

// A failed line read is "could not be loaded" (null), never a week with no games.

const state = vi.hoisted(() => ({
  lines: (async () => []) as () => Promise<unknown[]>,
  finals: (async () => []) as () => Promise<unknown[]>,
}));

vi.mock("server-only", () => ({}));
vi.mock("./load", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./load")>()),
  loadWeekRowsCached: async () => [],
  loadPlayerRefsCached: async () => [],
  loadSeasonProjectionsCached: async () => ({ source: "sleeper", liveSource: "sleeper", raw: {}, live: {} }),
  loadGameLinesCached: () => state.lines(),
  loadSeasonFinalsCached: () => state.finals(),
  loadTeamsCached: async () => [],
  loadWeekRecapsCached: async () => null,
}));

import { loadWeekResults } from "./data";

const context = { season: 2026, throughWeek: 2, currentWeek: 3, scoring: {} } as never;

describe("week results", () => {
  it("answers null when the lines cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.lines = async () => {
      throw new Error("database error");
    };
    expect(await loadWeekResults(context, 2)).toBeNull();
  });

  it("answers null when the finals cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.lines = async () => [];
    state.finals = async () => {
      throw new Error("database error");
    };
    expect(await loadWeekResults(context, 2)).toBeNull();
    state.finals = async () => [];
  });

  it("answers an empty list for a week with no games", async () => {
    state.lines = async () => [];
    expect(await loadWeekResults(context, 2)).toEqual([]);
  });
});
