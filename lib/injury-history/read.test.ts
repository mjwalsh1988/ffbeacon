import { describe, expect, it } from "vitest";
import { readPlayerInjuries } from "./read";

type Row = Record<string, unknown>;

/** Filters by .in() and caps a page at 1,000 rows, as the API does. */
function client(tables: Record<string, Row[]>, chunkSizes: number[] = []) {
  return {
    from(table: string) {
      let rows = tables[table] ?? [];
      const q = {
        select: () => q,
        order: () => q,
        in(column: string, values: string[]) {
          chunkSizes.push(values.length);
          rows = rows.filter((r) => values.includes(r[column] as string));
          return q;
        },
        range: async (from: number, to: number) => ({
          data: rows.slice(from, Math.min(to + 1, from + 1000)),
          error: null,
        }),
      };
      return q;
    },
  } as never;
}

const level = (player_id: string, history_level: number | null, counted_seasons = [2025, 2026]) => ({
  player_id,
  history_level,
  counted_seasons,
  seasons_missed: history_level ? 2 : 0,
  limited_history: false,
});

describe("readPlayerInjuries", () => {
  it("combines the current status with the saved history", async () => {
    const out = await readPlayerInjuries(
      client({
        players: [
          {
            id: "a",
            sleeper: {
              injury_status: "Questionable",
              injury_body_part: "Ankle",
              injury_start_date: "2026-12-27",
            },
          },
          { id: "b", sleeper: { injury_status: null, injury_body_part: "Knee" } },
          { id: "c", sleeper: { injury_status: "Out" } },
        ],
        player_injury_levels: [level("a", 2), level("b", 3)],
        player_injury_history: [
          { player_id: "a", season: 2024, games_missed: 9 },
          { player_id: "a", season: 2025, games_missed: 4 },
          { player_id: "a", season: 2026, games_missed: 2 },
        ],
      }),
      ["a", "b", "c", "d"],
    );

    // 2024 is not a counted season, so its old row is left out.
    expect(out.get("a")).toEqual({
      status: "Questionable",
      bodyPart: "Ankle",
      startedOn: "2026-12-27",
      level: 2,
      missedBySeason: [
        { season: 2025, gamesMissed: 4 },
        { season: 2026, gamesMissed: 2 },
      ],
      seasonsMissed: 2,
      limitedHistory: false,
    });
    expect(out.get("b")).toMatchObject({ status: null, bodyPart: null, level: 3 });
    expect(out.get("c")).toMatchObject({ level: 1, missedBySeason: null, seasonsMissed: 0, limitedHistory: true });
  });

  it("gives no entry for a player whose row or Sleeper object is missing", async () => {
    const out = await readPlayerInjuries(
      client({
        players: [{ id: "a", sleeper: { injury_status: null } }, { id: "b", sleeper: null }],
        player_injury_levels: [level("a", null), level("b", 3), level("c", 3)],
      }),
      ["a", "b", "c"],
    );
    expect([...out.keys()]).toEqual(["a"]);
    expect(out.get("a")).toMatchObject({ status: null, level: null });
  });

  it("chunks a long id list and pages past 1,000 rows", async () => {
    const ids = Array.from({ length: 450 }, (_, i) => `p${i}`);
    const chunkSizes: number[] = [];
    const out = await readPlayerInjuries(
      client(
        {
          players: ids.map((id) => ({ id, sleeper: {} })),
          player_injury_levels: ids.map((id) => level(id, 2, [2024, 2025, 2026])),
          player_injury_history: ids.flatMap((id) =>
            Array.from({ length: 6 }, (_, i) => ({ player_id: id, season: 2021 + i, games_missed: 1 })),
          ),
        },
        chunkSizes,
      ),
      ids,
    );
    expect(Math.max(...chunkSizes)).toBe(200);
    expect(out.size).toBe(450);
    expect(out.get("p199")?.missedBySeason).toHaveLength(3);
    expect(out.get("p449")?.missedBySeason).toHaveLength(3);
  });

  it("throws on a failed read", async () => {
    const failing = {
      from: () => {
        const q = {
          select: () => q,
          order: () => q,
          in: () => q,
          range: async () => ({ data: null, error: { message: "down" } }),
        };
        return q;
      },
    } as never;
    await expect(readPlayerInjuries(failing, ["a"])).rejects.toThrow("down");
  });
});
