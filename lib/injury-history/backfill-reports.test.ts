import { describe, expect, it } from "vitest";
import { runBackfillInjuryReports } from "./backfill-reports";
import type { FileRow } from "./weekly-reports";

type Row = Record<string, unknown>;

const PLAYERS = 1500;
const gsis = (i: number) => `00-${String(i).padStart(7, "0")}`;

/** Reads are capped at 1,000 rows. Writes land by key, as the real table does. */
function database(options: { failOnWrite?: number } = {}) {
  const reads: Record<string, Row[]> = {
    history_players: Array.from({ length: PLAYERS }, (_, i) => ({
      id: `h${i}`,
      gsis_id: gsis(i),
      player_id: `p${i}`,
    })),
    players: Array.from({ length: PLAYERS }, (_, i) => ({
      id: `p${i}`,
      full_name: "Test Player",
      birth_date: null,
      external_ids: { sleeper: `s${i}` },
      gsis_id: null,
    })),
  };
  const table = new Map<string, Row>();
  let writes = 0;
  const client = {
    from(name: string) {
      const q = {
        select: () => q,
        not: () => q,
        order: () => q,
        range: async (from: number, to: number) => ({
          data: reads[name].slice(from, Math.min(to + 1, from + 1000)),
          error: null,
        }),
        upsert: async (batch: Row[], opts: { onConflict: string }) => {
          expect(name).toBe("player_injury_reports");
          writes += 1;
          if (writes === options.failOnWrite) return { error: { message: "refused" } };
          const keys = batch.map((row) => opts.onConflict.split(",").map((c) => row[c]).join("|"));
          expect(new Set(keys).size).toBe(batch.length);
          batch.forEach((row, i) => table.set(keys[i], row));
          return { error: null };
        },
      };
      return q;
    },
  };
  return { client: client as never, table, writes: () => writes };
}

const row = (i: number, week: number, code: string): FileRow => ({
  gsis_id: gsis(i),
  sleeper_id: "",
  full_name: "Test Player",
  birth_date: "",
  position: i % 2 ? "WR" : "LB",
  game_type: "REG",
  week: String(week),
  status: "RES",
  status_description_abbr: code,
});
const fetchFiles = async () => ({
  reports: [],
  rosters: [
    ...Array.from({ length: PLAYERS }, (_, i) => row(i, 1, "R01")),
    row(3, 2, "R40"),
    { ...row(PLAYERS + 1, 1, "R01"), full_name: "Nobody We Have" },
  ],
});

describe("runBackfillInjuryReports", () => {
  it("writes 2024 and 2025 only, and a second run changes nothing", async () => {
    const db = database();
    const now = new Date("2026-12-31T12:00:00Z");
    const asked: number[] = [];
    const run = () =>
      runBackfillInjuryReports(db.client, {
        now,
        fetchFiles: async (season) => {
          asked.push(season);
          return fetchFiles();
        },
      });

    const first = await run();
    // Players past the first 1,000 are linked too.
    expect(first.written).toBe(2 * (PLAYERS + 1));
    expect(asked).toEqual([2024, 2025]);
    expect(first.seasons[0]).toMatchObject({
      weeks: PLAYERS + 2,
      linkedWeeks: PLAYERS + 1,
      missedWeeks: PLAYERS,
      linkedPlayers: PLAYERS,
      unlinkedSkill: [{ name: "Nobody We Have", position: "WR", weeksMissed: 1 }],
    });
    const before = new Map(db.table);
    expect(before.get("p1400|2024|1|nflverse")).toMatchObject({
      roster_status: "injured_reserve",
      report_status: null,
      missed_through_injury: true,
      metadata: { weekly_roster: { status_description_abbr: "R01" } },
    });
    expect(before.get("p3|2025|2|nflverse")).toMatchObject({
      roster_status: "suspended",
      missed_through_injury: false,
    });

    const flagged = [...before.values()].filter((r) => (r.metadata as { load?: unknown }).load);
    expect(flagged.map((r) => r.season)).toEqual([2024, 2025]);

    await run();
    expect(db.table).toEqual(before);
  });

  it("leaves a season without its completion flag when a later run stops part way", async () => {
    // 3,002 rows: seven batches, then the flags.
    for (const failOnWrite of [2, 7, 8]) {
      const db = database({ failOnWrite });
      await expect(runBackfillInjuryReports(db.client, { fetchFiles })).rejects.toThrow("refused");
      expect([...db.table.values()].some((r) => (r.metadata as { load?: unknown }).load)).toBe(false);
    }
  });

  it("writes nothing on a dry run", async () => {
    const db = database();
    const result = await runBackfillInjuryReports(db.client, { dryRun: true, fetchFiles });
    expect(result).toMatchObject({ dryRun: true, written: 0 });
    expect(result.rows).toHaveLength(2 * (PLAYERS + 1));
    expect(db.writes()).toBe(0);
  });

  it("throws before writing when a season has nothing to write", async () => {
    const db = database();
    await expect(
      runBackfillInjuryReports(db.client, {
        fetchFiles: async (season) => (season === 2024 ? fetchFiles() : { reports: [], rosters: [] }),
      }),
    ).rejects.toThrow("2025: no rows to write");
    expect(db.writes()).toBe(0);
  });

  it("throws when a write fails", async () => {
    const db = database({ failOnWrite: 2 });
    await expect(runBackfillInjuryReports(db.client, { fetchFiles })).rejects.toThrow(
      "write failed after 500 rows: refused",
    );
  });

  it("throws when two people in the files share one player", async () => {
    const db = database();
    const shared = { ...row(PLAYERS + 5, 1, "R01"), sleeper_id: "s3" };
    await expect(
      runBackfillInjuryReports(db.client, {
        fetchFiles: async () => ({ reports: [], rosters: [row(3, 1, "R01"), shared] }),
      }),
    ).rejects.toThrow("share one player");
  });
});
