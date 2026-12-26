import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  held: { data: [] as unknown[], error: null as { code: string; message: string } | null },
  upserts: [] as Array<{ row: Record<string, unknown>; options: unknown }>,
  season: 2026 as number | null,
  weeks: new Map<number, string>(),
  settingsError: null as { message: string } | null,
  noSources: false,
  calendarError: null as string | null,
}));

vi.mock("./load", () => ({
  loadBoardToSave: vi.fn(async () => ({ assumptions: { projectionSourceName: "Sleeper" } })),
}));
vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: async () => ({ season: state.season, currentWeek: 1, gradedSeason: 2026 }),
}));
vi.mock("@/lib/nfl-week", async (original) => ({
  ...(await original<typeof import("@/lib/nfl-week")>()),
  readLastKickoffByWeek: async () => {
    if (state.calendarError) throw new Error(state.calendarError);
    return state.weeks;
  },
}));
vi.mock("@/lib/source", async (original) => ({
  ...(await original<typeof import("@/lib/source")>()),
  getAvailableSources: async () => state.noSources ? [] : [
    {
      slug: "s",
      display_name: "Source",
      data_type: ["rankings"],
      supported_format_slugs: ["redraft-ppr"],
      is_default: true,
    },
  ],
  getActiveFormats: async () => [{ id: "f1", slug: "redraft-ppr", display_name: "Redraft PPR" }],
}));

import { loadBoardToSave } from "./load";
import { saveWaiverBoards } from "./save-boards";

// Thursday night, so the claims of Wednesday the 23rd come first.
const KICKOFF = "2026-09-25T00:15:00Z";

let firstKickoff = KICKOFF;

const client = {
  from(table: string) {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "not", "order", "limit"]) chain[method] = () => chain;
    chain.maybeSingle = () => Promise.resolve({ data: null, error: state.settingsError });
    chain.upsert = (row: Record<string, unknown>, options: unknown) => {
      state.upserts.push({ row, options });
      return Promise.resolve({ error: null });
    };
    chain.then = (resolve: (v: unknown) => unknown) =>
      resolve(
        table === "nfl_game_odds"
          ? { data: [{ kickoff_at: firstKickoff }], error: null }
          : state.held,
      );
    return chain;
  },
} as unknown as Parameters<typeof saveWaiverBoards>[0];

const run = (iso: string) => saveWaiverBoards(client, Date.parse(iso));

describe("saveWaiverBoards", () => {
  beforeEach(() => {
    state.held = { data: [], error: null };
    state.upserts = [];
    state.season = 2026;
    // Weeks 1 and 2 are over by the dates below, so week 3 is live.
    state.weeks = new Map([
      [1, "2026-09-15T00:15:00Z"],
      [2, "2026-09-22T00:15:00Z"],
      [3, "2026-09-29T00:15:00Z"],
    ]);
    state.settingsError = null;
    state.noSources = false;
    state.calendarError = null;
    firstKickoff = KICKOFF;
  });

  it("skips quietly when the season has no games stored yet", async () => {
    state.weeks = new Map();
    expect(await run("2026-09-22T10:00:00Z")).toMatchObject({
      skipped: "no-calendar",
      saved: 0,
      failed: 0,
      deferred: 0,
      incomplete: 0,
    });
  });

  it("fails when the calendar could not be read", async () => {
    state.calendarError = "nfl_game_odds kickoff read failed: down";
    await expect(run("2026-09-22T10:00:00Z")).rejects.toThrow("kickoff read failed");
  });

  it("saves week 1 on its claims Tuesday, not when the preseason window would open", async () => {
    firstKickoff = "2026-09-10T00:20:00Z";
    state.weeks = new Map([[1, "2026-09-15T00:15:00Z"]]);
    expect((await run("2026-09-03T10:00:00Z")).skipped).toBe("outside-window");
    expect(await run("2026-09-08T10:00:00Z")).toMatchObject({ week: 1, saved: 1 });
  });

  it("throws rather than treat a failed read as nothing to do", async () => {
    const tuesday = "2026-09-22T10:00:00Z";
    state.season = null;
    await expect(run(tuesday)).rejects.toThrow("season");
    state.season = 2026;
    state.settingsError = { message: "down" };
    await expect(run(tuesday)).rejects.toThrow("settings read failed");
    state.settingsError = null;
    state.noSources = true;
    await expect(run(tuesday)).rejects.toThrow("no format and source pairs");
    // Games are stored, but week 1 has none, so no week can be named.
    state.weeks = new Map([[2, "2026-09-22T00:15:00Z"]]);
    await expect(run(tuesday)).rejects.toThrow("kickoff calendar");
    expect(state.upserts).toHaveLength(0);
  });

  it("saves the live week before its first kickoff, never overwriting", async () => {
    expect(await run("2026-09-22T10:00:00Z")).toMatchObject({ week: 3, saved: 1, failed: 0 });
    expect(state.upserts[0].row).toMatchObject({ week: 3, format_config_id: "f1", source: "s" });
    expect(state.upserts[0].options).toMatchObject({ ignoreDuplicates: true });
  });

  it("saves nothing once claims run, after kickoff or more than a week ahead", async () => {
    // 11:59 PM Eastern Tuesday is inside; midnight Wednesday is not.
    expect((await run("2026-09-23T03:59:00Z")).saved).toBe(1);
    state.upserts = [];
    expect((await run("2026-09-23T04:00:00Z")).skipped).toBe("outside-window");
    expect((await run("2026-09-23T10:00:00Z")).skipped).toBe("outside-window");
    expect((await run("2026-09-26T10:00:00Z")).skipped).toBe("outside-window");
    expect((await run("2026-09-10T10:00:00Z")).skipped).toBe("outside-window");
    expect(state.upserts).toHaveLength(0);
  });

  it("skips a pair already saved", async () => {
    state.held = { data: [{ format_config_id: "f1", source: "s" }], error: null };
    expect((await run("2026-09-22T10:00:00Z")).saved).toBe(0);
    expect(state.upserts).toHaveLength(0);
  });

  it("stores the shape version with the board", async () => {
    await run("2026-09-22T10:00:00Z");
    expect(state.upserts[0].row.board).toMatchObject({ shapeVersion: 1 });
  });

  it("stores nothing for a board it could not build, and says which kind", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const tuesday = Date.parse("2026-09-22T10:00:00Z");
    vi.mocked(loadBoardToSave).mockResolvedValueOnce(null);
    expect(await saveWaiverBoards(client, tuesday)).toMatchObject({ saved: 0, incomplete: 1 });
    vi.mocked(loadBoardToSave).mockRejectedValueOnce(new Error("read failed"));
    expect(await saveWaiverBoards(client, tuesday)).toMatchObject({ saved: 0, failed: 1 });
    expect(await saveWaiverBoards(client, tuesday, 0)).toMatchObject({ saved: 0, deferred: 1 });
    expect(state.upserts).toHaveLength(0);
  });

  it("is not a failure before the migration is applied", async () => {
    state.held = { data: [], error: { code: "PGRST205", message: "no table" } };
    expect((await run("2026-09-22T10:00:00Z")).skipped).toBe("no-table");
  });
});
