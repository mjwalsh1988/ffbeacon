import { describe, expect, it } from "vitest";
import { paramsKey } from "../generate";
import { mulberry32 } from "../random";
import { statSeasons } from "./shared";
import { GAME_LINE_THRESHOLDS, gameLine } from "./game-line";
import { OPPONENT_THRESHOLDS, opponentLine } from "./opponent-line";
import { fakeCtx } from "./test-context";

const ASCII = /^[\x20-\x7E]+$/;

describe("game_line text", () => {
  it("builds every threshold at every position", () => {
    const ctx = fakeCtx();
    for (const [position, list] of Object.entries(GAME_LINE_THRESHOLDS)) {
      for (const t of list) {
        const text = gameLine.text({ position, season: 2024, threshold: t.id }, ctx);
        expect(text).toContain(t.phrase);
        expect(text).toContain("in one game in the 2024 season.");
        expect(text).toMatch(ASCII);
      }
    }
  });

  it("names the last week counted in the current season", () => {
    const text = gameLine.text({ position: "QB", season: 2026, threshold: "pass_yd_300", through_week: 7 }, fakeCtx());
    expect(text).toBe(
      "Name a quarterback who had 300 or more passing yards in one game through week 7 of the current season.",
    );
  });

  it("freezes the completed week in current season draws only", () => {
    const draws = gameLine.draws(mulberry32(5), fakeCtx({ seasons: [2025, 2026] }));
    for (const p of draws) expect(p.through_week).toBe(p.season === 2026 ? 8 : undefined);
    expect(draws.some((p) => p.through_week === 8)).toBe(true);
  });

  it("offers valid parameter sets that name their position", () => {
    const draws = gameLine.draws(mulberry32(5), fakeCtx());
    expect(draws.length).toBeGreaterThan(0);
    for (const p of draws) {
      expect(() => gameLine.text(p, fakeCtx())).not.toThrow();
      expect(gameLine.position!(p)).toBe(p.position);
    }
  });
});

describe("opponent_line text", () => {
  it("builds every threshold with the team name, in one season or across seasons", () => {
    const ctx = fakeCtx();
    for (const [position, list] of Object.entries(OPPONENT_THRESHOLDS)) {
      for (const t of list) {
        const text = opponentLine.text({ position, opponent: "KC", season: 2023, threshold: t.id }, ctx);
        expect(text).toContain(t.phrase);
        expect(text).toContain("Kansas City Chiefs in the 2023 season.");
        expect(text).toMatch(ASCII);
      }
    }
    expect(opponentLine.text({ position: "RB", opponent: "HOU", season: 0, threshold: "td_1" }, ctx)).toBe(
      "Name a running back who scored a touchdown against the Houston Texans in any season from 2020 through week 8 of the current season.",
    );
    expect(
      opponentLine.text({ position: "RB", opponent: "HOU", season: 0, threshold: "td_1" }, fakeCtx({ completedWeek: null })),
    ).toBe("Name a running back who scored a touchdown against the Houston Texans in any season from 2020 through 2025.");
  });
});

describe("statSeasons", () => {
  it("leaves the current season out until it has a completed week", () => {
    expect(statSeasons(fakeCtx({ completedWeek: null }))).not.toContain(2026);
    expect(statSeasons(fakeCtx())).toContain(2026);
  });
});

describe("current season week limit", () => {
  function recorder() {
    const limits: Array<[unknown, number | null]> = [];
    const admin = {
      from: () => {
        let season: unknown = null;
        let week: number | null = null;
        const q = {
          select: () => q,
          eq: (col: string, v: unknown) => {
            if (col === "season") season = v;
            return q;
          },
          gte: () => q,
          or: () => q,
          order: () => q,
          lte: (_col: string, v: number) => {
            week = v;
            return q;
          },
          range: () => {
            limits.push([season, week]);
            return Promise.resolve({ data: [], error: null });
          },
        };
        return q;
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { admin: admin as any, limits };
  }

  it("limits the query to the week the prompt names", async () => {
    const { admin, limits } = recorder();
    await gameLine.answers(admin, { position: "QB", season: 2026, threshold: "pass_yd_300", through_week: 7 }, fakeCtx());
    expect(limits).toEqual([[2026, 7]]);
  });

  it("limits only the current season of an all seasons prompt", async () => {
    const { admin, limits } = recorder();
    await opponentLine.answers(admin, { position: "RB", opponent: "KC", season: 0, threshold: "td_1", through_week: 7 }, fakeCtx());
    expect(limits.filter(([, week]) => week !== null)).toEqual([[2026, 7]]);
    expect(limits).toHaveLength(7);
  });

  it("does not let the week reset the repeat memory", () => {
    const params = { position: "QB", season: 2026, threshold: "pass_yd_300" };
    expect(paramsKey("game_line", { ...params, through_week: 7 })).toBe(
      paramsKey("game_line", { ...params, through_week: 8 }),
    );
  });
});
