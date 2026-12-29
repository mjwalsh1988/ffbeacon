import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  CRON_JOBS,
  PLAYERS_GAME_DAY_SCHEDULES,
  PROJECTIONS_GAME_DAY_SCHEDULES,
  allSchedules,
} from "./cron-runs";

/**
 * vercel.json is what the platform runs; CRON_JOBS is what the health check and
 * the admin panels believe runs. They drifted apart twice without anyone
 * noticing (sync-dynastyprocess at 09:15 against a registry saying 09:00,
 * sync-nfl-odds at 13:15 against 13:00), so the missed-run check measured
 * against the wrong time. This fails the moment the two disagree in either
 * direction.
 */

const ROOT = join(__dirname, "..");
const CRON_DIR = join(ROOT, "app", "api", "cron");

type VercelCron = { path: string; schedule: string };

function vercelCrons(): VercelCron[] {
  const raw = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8")) as { crons?: VercelCron[] };
  return raw.crons ?? [];
}

/**
 * The job name a cron path records under. Read from the route's own
 * recordCronRun call, because the folder and the name legitimately differ
 * (app/api/cron/beacon-brief records "beacon-brief-curate"). A route that does
 * not exist yet falls back to its folder name.
 */
function jobNameForPath(path: string): string {
  const folder = path.replace(/^\/api\/cron\//, "").split("?")[0];
  const route = join(CRON_DIR, folder, "route.ts");
  if (!existsSync(route)) return folder;
  const match = /recordCronRun\(\s*\w+\s*,\s*"([^"]+)"/.exec(readFileSync(route, "utf8"));
  return match ? match[1] : folder;
}

describe("vercel.json and CRON_JOBS agree", () => {
  const crons = vercelCrons();

  const fromVercel = new Map<string, string[]>();
  for (const c of crons) {
    const name = jobNameForPath(c.path);
    fromVercel.set(name, [...(fromVercel.get(name) ?? []), c.schedule.trim()]);
  }

  it("reads a non-trivial vercel.json", () => {
    expect(crons.length).toBeGreaterThan(10);
  });

  it.each(CRON_JOBS.filter((j) => allSchedules(j).length > 0).map((j) => [j.name, j] as const))(
    "%s runs on exactly the schedules the registry lists",
    (name, job) => {
      const expected = [...allSchedules(job)].sort();
      const actual = [...(fromVercel.get(name) ?? [])].sort();
      expect(actual, `${name}: vercel.json ${JSON.stringify(actual)} vs CRON_JOBS ${JSON.stringify(expected)}`).toEqual(
        expected,
      );
    },
  );

  it("has no vercel.json cron the registry does not know about", () => {
    const registered = new Set<string>(CRON_JOBS.map((j) => j.name));
    const unknown = [...fromVercel.keys()].filter((name) => !registered.has(name));
    expect(unknown).toEqual([]);
  });
});

/** Minutes after midnight UTC, and the UTC day(s) of week, of one cron entry. */
function parse(schedule: string): { times: number[]; days: number[]; months: number[] } {
  const [minute, hour, , month, dow] = schedule.split(/\s+/);
  return {
    times: hour.split(",").map((h) => Number(h) * 60 + Number(minute)),
    days: dow === "*" ? [0, 1, 2, 3, 4, 5, 6] : dow.split(",").map(Number),
    months: month === "*" ? [] : month.split(",").map(Number),
  };
}

/** Every firing of a list of cron entries, as an Eastern day and minute. */
function easternRuns(schedules: readonly string[], offset: number): { day: number; minute: number }[] {
  return schedules.map(parse).flatMap((s) =>
    s.days.flatMap((day) =>
      s.times.map((time) => {
        const minute = time - offset * 60;
        return minute < 0 ? { day: (day + 6) % 7, minute: minute + 24 * 60 } : { day, minute };
      }),
    ),
  );
}

/** US days that get game-day runs: Sunday, Monday, Thursday, Friday, Saturday. */
const GAME_DAYS = [0, 1, 4, 5, 6];

describe("game-day refresh schedule (owner's rule)", () => {
  const all = [...PLAYERS_GAME_DAY_SCHEDULES, ...PROJECTIONS_GAME_DAY_SCHEDULES];

  it("never adds a run for a Tuesday or Wednesday in Eastern time, in EDT or EST", () => {
    for (const offset of [4, 5]) {
      for (const run of easternRuns(all, offset)) expect(GAME_DAYS).toContain(run.day);
    }
  });

  it("runs each player sync before its projection sync, ten minutes apart", () => {
    expect(PLAYERS_GAME_DAY_SCHEDULES).toHaveLength(PROJECTIONS_GAME_DAY_SCHEDULES.length);
    PLAYERS_GAME_DAY_SCHEDULES.forEach((s, i) => {
      const players = parse(s);
      const projections = parse(PROJECTIONS_GAME_DAY_SCHEDULES[i]);
      expect(projections.times).toEqual(players.times.map((t) => t + 10));
      expect(projections.days).toEqual(players.days);
    });
  });

  // Eastern kickoff, its Eastern day, and the offsets the window is played in.
  const windows = [
    { name: "Sunday 1:00 PM", day: 0, kickoff: 13 * 60, offsets: [4, 5] },
    { name: "Sunday 4:05 PM", day: 0, kickoff: 16 * 60 + 5, offsets: [4, 5] },
    { name: "Sunday 4:25 PM", day: 0, kickoff: 16 * 60 + 25, offsets: [4, 5] },
    { name: "Sunday 8:20 PM", day: 0, kickoff: 20 * 60 + 20, offsets: [4, 5] },
    { name: "Monday 8:15 PM", day: 1, kickoff: 20 * 60 + 15, offsets: [4, 5] },
    { name: "Thursday 8:15 PM", day: 4, kickoff: 20 * 60 + 15, offsets: [4, 5] },
    // The day after Thanksgiving, always after the clocks go back.
    { name: "Friday 3:00 PM", day: 5, kickoff: 15 * 60, offsets: [5] },
    { name: "Friday 8:15 PM", day: 5, kickoff: 20 * 60 + 15, offsets: [4, 5] },
    { name: "Saturday 1:00 PM", day: 6, kickoff: 13 * 60, offsets: [4, 5] },
    { name: "Saturday 4:30 PM", day: 6, kickoff: 16 * 60 + 30, offsets: [4, 5] },
    { name: "Saturday 8:00 PM", day: 6, kickoff: 20 * 60, offsets: [4, 5] },
    { name: "Saturday 8:20 PM", day: 6, kickoff: 20 * 60 + 20, offsets: [4, 5] },
  ];

  it.each(windows)("$name has both syncs between inactives and kickoff", (w) => {
    for (const offset of w.offsets) {
      for (const list of [PLAYERS_GAME_DAY_SCHEDULES, PROJECTIONS_GAME_DAY_SCHEDULES]) {
        const hit = easternRuns(list, offset).some(
          (r) => r.day === w.day && r.minute >= w.kickoff - 90 && r.minute < w.kickoff,
        );
        expect(hit, `${list[0]} at UTC-${offset}`).toBe(true);
      }
    }
  });

  it.each(windows)("$name has both syncs again after the game", (w) => {
    const week = 7 * 24 * 60;
    for (const offset of w.offsets) {
      for (const name of ["sync-sleeper-players", "sync-weekly-projections"]) {
        const job = CRON_JOBS.find((j) => j.name === name)!;
        const gameEnd = w.day * 24 * 60 + w.kickoff + 210;
        const waits = easternRuns(allSchedules(job), offset).map(
          (r) => (r.day * 24 * 60 + r.minute - gameEnd + week) % week,
        );
        expect(Math.min(...waits), `${name} at UTC-${offset}`).toBeLessThanOrEqual(12 * 60);
      }
    }
  });

  it("is off outside September to February", () => {
    for (const s of all) {
      expect(parse(s).months.sort((a, b) => a - b)).toEqual([1, 2, 9, 10, 11, 12]);
    }
  });

  it("keeps the extra runs modest: at most six per job per UTC day", () => {
    for (const list of [PLAYERS_GAME_DAY_SCHEDULES, PROJECTIONS_GAME_DAY_SCHEDULES]) {
      for (let day = 0; day < 7; day += 1) {
        const runs = list
          .map(parse)
          .filter((s) => s.days.includes(day))
          .reduce((n, s) => n + s.times.length, 0);
        expect(runs).toBeLessThanOrEqual(6);
      }
    }
  });
});
