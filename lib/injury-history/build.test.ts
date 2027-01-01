import { describe, expect, it } from "vitest";
import { runBuildPlayerInjuryHistory } from "./build";

type Row = Record<string, unknown>;

function client(
  projections: Row[],
  writes: Record<string, Row[]>,
  stored: { stats?: Row[]; levels?: Row[]; settings?: unknown; reports?: Row[] } = {},
) {
  const tables: Record<string, Row[] | undefined> = {
    player_weekly_projections: projections,
    player_stats: stored.stats,
    player_injury_levels: stored.levels,
    player_injury_reports: stored.reports,
  };
  return {
    from(table: string) {
      let rows: Row[] = tables[table] ?? [];
      const q = {
        select: () => q,
        not: () => q,
        order: (column: string, opts?: { ascending: boolean }) => {
          if (opts?.ascending === false) rows = [...rows].sort((a, b) => Number(b[column]) - Number(a[column]));
          return q;
        },
        eq(column: string, value: unknown) {
          if (column === "season") rows = rows.filter((r) => r.season === value);
          if (column === "metadata->load->>complete") rows = rows.filter((r) => r.complete === value);
          return q;
        },
        gt(column: string, value: number) {
          rows = rows.filter((r) => Number(r[column]) > value);
          return q;
        },
        limit: async (n: number) => ({ data: rows.slice(0, n), error: null }),
        maybeSingle: async () => ({
          data: stored.settings ? { settings: stored.settings } : null,
          error: null,
        }),
        range: async (from: number, to: number) => ({
          data: rows.slice(from, Math.min(to + 1, from + 1000)),
          error: null,
        }),
        upsert: async (batch: Row[]) => {
          (writes[table] ??= []).push(...batch);
          return { error: null };
        },
      };
      return q;
    },
  } as never;
}

const now = new Date("2026-12-30T12:00:00Z");

/** One row per player, season and week. Week 17 of the open season is still to be played. */
function rows(
  players: number,
  season: number,
  status: (p: number, week: number) => string | null,
  openSeason = 2026,
) {
  return Array.from({ length: players }, (_, p) =>
    Array.from({ length: 17 }, (_, i) => ({
      player_id: `p${p}`,
      season,
      week: i + 1,
      injury_status: status(p, i + 1),
      game_id: `${season}-${i + 1}`,
      game_date: season === openSeason && i === 16 ? `${season}-12-31` : `${season}-10-01`,
    })),
  ).flat();
}

describe("runBuildPlayerInjuryHistory", () => {
  it("uses the thresholds saved in the mock draft settings", async () => {
    const data = [2026, 2027].flatMap((season) => rows(5, season, (_, week) => (week <= 3 ? "Out" : null)));
    const result = await runBuildPlayerInjuryHistory(
      client(data, {}, { settings: { injury: { highRiskGames: 6 } } }),
      { now: new Date("2027-12-30T12:00:00Z") },
    );
    expect(result.levels).toMatchObject({ level3: 5, level2: 0 });
  });

  it("counts played weeks only and leaves a snapshot season out", async () => {
    const writes: Record<string, Row[]> = {};
    const result = await runBuildPlayerInjuryHistory(
      client(
        [
          ...rows(100, 2026, () => "IR"),
          ...rows(100, 2027, (_, week) => (week <= 3 ? "Out" : null)),
          ...rows(100, 2028, (_, week) => (week >= 15 ? "IR" : null), 2028),
        ],
        writes,
      ),
      { now: new Date("2028-12-30T12:00:00Z") },
    );
    expect(result.seasons.map((s) => [s.season, s.snapshot])).toEqual([
      [2028, false],
      [2027, false],
      [2026, true],
    ]);
    expect(result).toMatchObject({ players: 100, seasonRows: 200, levels: { level2: 100 } });
    // Weeks 15 and 16. Week 17 has not been played.
    expect(writes.player_injury_history.find((r) => r.season === 2028)).toMatchObject({
      games_missed: 2,
      weeks_with_data: 16,
    });
    expect(writes.player_injury_levels[0]).toMatchObject({
      history_level: 2,
      counted_seasons: [2027, 2028],
      games_missed_total: 5,
    });
  });

  it("writes nothing on a dry run", async () => {
    const writes: Record<string, Row[]> = {};
    const result = await runBuildPlayerInjuryHistory(
      client(rows(2, 2026, () => null), writes),
      { now, dryRun: true },
    );
    expect(result).toMatchObject({ players: 2, levels: { limitedHistory: 2 } });
    expect(writes).toEqual({});
  });

  it("throws when there is nothing to write", async () => {
    await expect(runBuildPlayerInjuryHistory(client([], {}), { now })).rejects.toThrow("no weekly rows");
    await expect(
      runBuildPlayerInjuryHistory(client(rows(25, 2026, () => "IR"), {}), { now }),
    ).rejects.toThrow("nothing to write");
  });

  /** A row with no projection: no date and no opponent, only the game. */
  const undated = (week: number, status: string | null, player_id = "hurt") => ({
    player_id,
    season: 2026,
    week,
    injury_status: status,
    game_id: `2026-${week}`,
    game_date: null,
  });
  const played = (player_id: string, week: number, gp = 1) => ({
    player_id,
    season: 2026,
    week,
    gp,
  });
  const hurtRow = (writes: Record<string, Row[]>) =>
    writes.player_injury_history.find((r) => r.player_id === "hurt");

  it("dates a row with no date from its game", async () => {
    const writes: Record<string, Row[]> = {};
    await runBuildPlayerInjuryHistory(
      client(
        [...rows(1, 2026, () => null), undated(1, "IR"), undated(2, "Out"), undated(17, "IR")],
        writes,
      ),
      { now },
    );
    // Week 17 is dated by its game, which is still to be played.
    expect(hurtRow(writes)).toMatchObject({ games_missed: 2, weeks_with_data: 2 });
  });

  it("takes the later date when a game carries two", async () => {
    const writes: Record<string, Row[]> = {};
    await runBuildPlayerInjuryHistory(
      client(
        [
          ...rows(1, 2026, () => null),
          { ...undated(1, null, "late"), game_date: "2027-01-04" },
          undated(1, "IR"),
          undated(2, "IR"),
        ],
        writes,
      ),
      { now },
    );
    expect(hurtRow(writes)).toMatchObject({ games_missed: 1, weeks_with_data: 1 });
  });

  it("does not count a week the player played, past 1,000 stat rows", async () => {
    const writes: Record<string, Row[]> = {};
    const others = Array.from({ length: 100 }, (_, p) =>
      Array.from({ length: 12 }, (_, i) => played(`p${p}`, i + 1)),
    ).flat();
    await runBuildPlayerInjuryHistory(
      client([...rows(1, 2026, () => null), undated(1, "Out"), undated(2, "IR"), undated(3, "Out")], writes, {
        // Hurt during week 1. A week 2 row with no game played is still a miss.
        stats: [...others, played("hurt", 1), played("hurt", 2, 0)],
      }),
      { now },
    );
    expect(others.length).toBeGreaterThan(1000);
    expect(hurtRow(writes)).toMatchObject({ games_missed: 2, weeks_with_data: 3 });
  });

  it("gives a season with under three played weeks no place in the window", async () => {
    const writes: Record<string, Row[]> = {};
    const season = (year: number) => rows(25, year, (_, week) => (week <= 2 ? "IR" : null));
    const result = await runBuildPlayerInjuryHistory(
      client(
        [...season(2026), ...season(2027), ...season(2028), ...season(2029).filter((r) => r.week === 1)],
        writes,
      ),
      { now: new Date("2029-10-05T12:00:00Z") },
    );
    expect(result.seasons.map((s) => s.season)).toEqual([2028, 2027, 2026]);
    expect(writes.player_injury_levels[0]).toMatchObject({
      history_level: 3,
      counted_seasons: [2026, 2027, 2028],
    });
  });

  it("clears the level of a player who has left the window", async () => {
    const writes: Record<string, Row[]> = {};
    const result = await runBuildPlayerInjuryHistory(
      client(rows(2, 2026, () => null), writes, {
        levels: [{ player_id: "p0" }, { player_id: "gone" }],
      }),
      { now },
    );
    expect(result).toMatchObject({ players: 2, cleared: 1 });
    expect(writes.player_injury_levels).toHaveLength(3);
    expect(writes.player_injury_levels.find((r) => r.player_id === "gone")).toMatchObject({
      history_level: null,
      counted_seasons: [2026],
      seasons_with_data: 0,
      games_missed_total: 0,
      limited_history: true,
    });
  });

  describe("past seasons read from the injury reports", () => {
    const report = (season: number, week: number, missed: boolean, player_id = "hurt") => ({
      player_id,
      season,
      week,
      missed_through_injury: missed,
    });
    /** One healthy row per season carrying the finished load flag, as the backfill leaves it. */
    const loaded = [2024, 2025].map((season) => ({ ...report(season, 1, false, "flag"), complete: "true" }));
    const weeks = (season: number, from: number, to: number, missed = true) =>
      Array.from({ length: to - from + 1 }, (_, i) => report(season, from + i, missed));
    const statWeek = (season: number, week: number, player_id = "hurt") => ({
      player_id,
      season,
      week,
      gp: 1,
    });

    it("reads 2024 and 2025 from the reports and 2026 from our own statuses", async () => {
      const writes: Record<string, Row[]> = {};
      const result = await runBuildPlayerInjuryHistory(
        client(
          [
            ...rows(1, 2026, () => null),
            undated(1, "Out"),
            undated(2, "IR"),
            // Filled in after the fact: never read, whatever it says.
            ...rows(30, 2025, (p, week) => (week <= p ? "IR" : null)),
          ],
          writes,
          // The 2026 report is not ours to read either.
          { reports: [...loaded, ...weeks(2024, 1, 4), ...weeks(2025, 5, 9), ...weeks(2026, 1, 17)] },
        ),
        { now },
      );
      expect(result.seasons.map((s) => [s.season, s.gamesMissed])).toEqual([
        [2026, 2],
        [2025, 5],
        [2024, 4],
      ]);
      expect(writes.player_injury_levels.find((r) => r.player_id === "hurt")).toMatchObject({
        history_level: 3,
        counted_seasons: [2024, 2025, 2026],
        seasons_missed: 3,
        games_missed_total: 11,
      });
      expect(writes.player_injury_history.some((r) => r.player_id === "p9" && r.season === 2025)).toBe(false);
    });

    it("does not count a week on injured reserve that the player played", async () => {
      const writes: Record<string, Row[]> = {};
      await runBuildPlayerInjuryHistory(
        client(rows(1, 2026, () => null), writes, {
          reports: [...loaded, ...weeks(2025, 1, 4)],
          stats: [statWeek(2025, 1), { ...statWeek(2025, 2), gp: 0 }, statWeek(2025, 10)],
        }),
        { now },
      );
      // Weeks 2, 3 and 4 missed. Week 1 was played, and week 10 has no report.
      expect(hurtRow(writes)).toMatchObject({ season: 2025, games_missed: 3, weeks_with_data: 5 });
    });

    it("gives a healthy player who played a season with no games missed", async () => {
      const writes: Record<string, Row[]> = {};
      await runBuildPlayerInjuryHistory(
        client(rows(1, 2026, () => null), writes, {
          reports: [...loaded, ...weeks(2025, 1, 4)],
          stats: [statWeek(2025, 1, "p0"), statWeek(2025, 2, "p0")],
        }),
        { now },
      );
      expect(writes.player_injury_levels.find((r) => r.player_id === "p0")).toMatchObject({
        seasons_with_data: 2,
        games_missed_total: 0,
        limited_history: false,
      });
    });

    it("moves the window on, and reads reports past 1,000 rows", async () => {
      const many = Array.from({ length: 1200 }, (_, i) => report(2025, (i % 3) + 1, true, `r${i}`));
      const result = await runBuildPlayerInjuryHistory(
        client(
          [2026, 2027].flatMap((season) => rows(1, season, () => null)),
          {},
          { reports: [...loaded, ...weeks(2024, 1, 4), ...many] },
        ),
        { now: new Date("2027-12-30T12:00:00Z") },
      );
      expect(result.seasons.map((s) => [s.season, s.gamesMissed])).toEqual([
        [2027, 0],
        [2026, 0],
        [2025, 1200],
      ]);
    });

    it("previews a season that is not loaded on a dry run only", async () => {
      const asked: number[] = [];
      const previewReports = async (season: number) => {
        asked.push(season);
        return [1, 2, 3].map((week) => ({ playerId: "hurt", week, missedThroughInjury: true }));
      };
      const run = (dryRun: boolean, reports: Row[] = []) =>
        runBuildPlayerInjuryHistory(client(rows(1, 2026, () => null), {}, { reports }), {
          now,
          dryRun,
          previewReports,
        });
      expect((await run(false)).seasons.map((s) => s.season)).toEqual([2026]);
      await run(true, [...loaded]);
      expect(asked).toEqual([]);
      expect((await run(true)).seasons.map((s) => s.season)).toEqual([2026, 2025, 2024]);
      expect(asked).toEqual([2025, 2024]);
    });

    it("refuses a partly loaded reports table and writes nothing", async () => {
      // No flag at all, and a flag for one season only.
      for (const reports of [weeks(2024, 1, 4), [loaded[0], ...weeks(2025, 1, 4)], [loaded[1]]]) {
        const writes: Record<string, Row[]> = {};
        await expect(
          runBuildPlayerInjuryHistory(client(rows(1, 2026, () => null), writes, { reports }), { now }),
        ).rejects.toThrow("only partly loaded");
        expect(writes).toEqual({});
      }
    });
  });
});
