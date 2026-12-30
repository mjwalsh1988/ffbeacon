import { describe, it, expect, vi } from "vitest";
import { projectResultActivity } from "./project";

/**
 * The result half of the projection against a minimal client: what it records,
 * what it leaves for later, and what it rewrites.
 */
function fakeClient(args: {
  recorded?: Array<{ week: number; dedupe_key: string; payload: unknown }>;
  matchups: Array<Record<string, unknown>>;
  /** Fails the thin score comparison read, the one that filters on is_final. */
  failThinRead?: boolean;
}) {
  const upsert = vi.fn((rows: unknown[]) => ({
    select: () => Promise.resolve({ data: rows, error: null }),
  }));
  const update = vi.fn();
  const weeksRead: number[][] = [];
  const client = {
    from(table: string) {
      const data = table === "league_matchups" ? args.matchups : (args.recorded ?? []);
      let isUpdate = false;
      let thin = false;
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: (column: string) => {
          if (column === "is_final") thin = true;
          return builder;
        },
        in: (_column: string, weeks: number[]) => {
          weeksRead.push(weeks);
          return builder;
        },
        not: () => builder,
        upsert,
        update: (patch: unknown) => {
          isUpdate = true;
          update(patch);
          return builder;
        },
        then: (resolve: (value: unknown) => unknown) =>
          resolve(
            isUpdate
              ? { error: null }
              : thin && args.failThinRead
                ? { data: null, error: { message: "timeout" } }
                : { data, error: null },
          ),
      };
      return builder;
    },
  };
  return { client: client as never, upsert, update, weeksRead };
}

const side = (roster: number, points: number, isFinal: boolean, week = 3) => ({
  week,
  matchup_id: 1,
  sleeper_roster_id: roster,
  points,
  starter_ids: [],
  player_points: {},
  is_final: isFinal,
});

const stored = (first: number, second: number) => ({
  week: 3,
  dedupe_key: "lg:game:2026:3:1",
  payload: {
    sides: [
      { rosterId: 1, points: first, benchPoints: null },
      { rosterId: 2, points: second, benchPoints: null },
    ],
  },
});

describe("projectResultActivity", () => {
  it("leaves a week that is not final for a later pass", async () => {
    const { client, upsert } = fakeClient({ matchups: [side(1, 40, false), side(2, 55, false)] });
    expect(await projectResultActivity(client, "lg", 2026, 4)).toBe(0);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("records a final week, including a game against a team that scored nothing", async () => {
    const { client, upsert } = fakeClient({ matchups: [side(1, 84.5, true), side(2, 0, false)] });
    expect(await projectResultActivity(client, "lg", 2026, 4)).toBe(1);
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it("holds a week that is part final and part unfinished with points", async () => {
    const { client, upsert } = fakeClient({ matchups: [side(1, 90, true), side(2, 55, false)] });
    expect(await projectResultActivity(client, "lg", 2026, 4)).toBe(0);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("records the final week of two read together, and not the other", async () => {
    const { client, upsert } = fakeClient({
      matchups: [
        side(1, 90, true, 2),
        side(2, 80, true, 2),
        side(1, 40, false, 3),
        side(2, 55, false, 3),
      ],
    });
    expect(await projectResultActivity(client, "lg", 2026, 4)).toBe(1);
    expect(upsert.mock.calls[0][0]).toEqual([expect.objectContaining({ week: 2 })]);
  });

  // A finished league's leg stays on its last week.
  it.each([
    ["records", true, 1],
    ["leaves", false, 0],
  ])("%s the league's own last week when final is %s", async (_label, isFinal, count) => {
    const { client, weeksRead } = fakeClient({
      matchups: [side(1, 101, isFinal, 17), side(2, 99, isFinal, 17)],
    });
    expect(await projectResultActivity(client, "lg", 2026, 17)).toBe(count);
    expect(weeksRead[0]).toContain(17);
  });

  it.each([
    [false, [3, 4]],
    [true, [1, 2, 3, 4]],
  ])("with force %s reads recorded weeks %o", async (force, weeks) => {
    const { client, weeksRead } = fakeClient({
      recorded: [1, 2, 3, 4].map((week) => ({ ...stored(1, 2), week })),
      matchups: [],
    });
    await projectResultActivity(client, "lg", 2026, 4, { force });
    expect(weeksRead[0]).toEqual(weeks);
  });

  it("rewrites a recorded result whose scores have changed", async () => {
    const { client, upsert, update } = fakeClient({
      recorded: [stored(40, 30)],
      matchups: [side(1, 90, true), side(2, 120, true)],
    });
    expect(await projectResultActivity(client, "lg", 2026, 4)).toBe(1);
    expect(upsert).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        roster_ids: [2, 1],
        payload: expect.objectContaining({ margin: 30 }),
      }),
    );
  });

  describe("with compareAll", () => {
    /** Weeks 1 to 4 recorded at 120 and 90; week 1's stored score is `first`. */
    const season = (first: number) => ({
      recorded: [1, 2, 3, 4].map((week) => ({
        ...stored(120, 90),
        week,
        dedupe_key: `lg:game:2026:${week}:1`,
      })),
      matchups: [1, 2, 3, 4].flatMap((week) => [
        side(1, week === 1 ? first : 120, true, week),
        side(2, 90, true, week),
      ]),
    });

    it("reads and rewrites an old recorded week whose score changed", async () => {
      const { client, update, weeksRead } = fakeClient(season(125));
      await projectResultActivity(client, "lg", 2026, 4, { compareAll: true });
      expect(weeksRead[0]).toEqual([1, 3, 4]);
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ payload: expect.objectContaining({ margin: 35 }) }),
      );
    });

    it("does not read the weeks that match", async () => {
      const { client, weeksRead } = fakeClient(season(120));
      await projectResultActivity(client, "lg", 2026, 4, { compareAll: true });
      expect(weeksRead[0]).toEqual([3, 4]);
    });

    it("still reads the recent weeks when the comparison read fails", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const { client, weeksRead } = fakeClient({ ...season(125), failThinRead: true });
      await projectResultActivity(client, "lg", 2026, 4, { compareAll: true });
      expect(weeksRead[0]).toEqual([3, 4]);
    });
  });

  it("writes nothing when the recorded scores still hold", async () => {
    const { client, upsert, update } = fakeClient({
      recorded: [stored(120, 90)],
      matchups: [side(1, 120, true), side(2, 90, true)],
    });
    expect(await projectResultActivity(client, "lg", 2026, 4)).toBe(0);
    expect(upsert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});
