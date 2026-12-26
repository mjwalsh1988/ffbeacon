/**
 * A game that has kicked off keeps its stored Sleeper projection on an
 * automatic run. A player hurt mid-game comes back "out", and writing that
 * would take his game out of the accuracy record.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { SleeperWeeklyProjection } from "./sleeper";

const fetchWeek = vi.fn();

vi.mock("./sleeper", () => ({
  currentNflSeason: () => "2026",
  getNflState: async () => ({ season_type: "regular", week: 16, season: "2026", league_season: "2026" }),
  getSleeperWeeklyProjections: (_season: number, week: number) => fetchWeek(week),
}));
vi.mock("./sync-sleeper-stats", () => ({
  loadSleeperIdMap: async () => new Map<string, string>(),
}));

import { runWeeklyProjectionsSync } from "./sync-weekly-projections";

type Stored = { sleeper_player_id: string; team: string | null; availability: string; updated_at: string };

const WEEK = 7 * 86400000;
const GAMES = [
  ...Array.from({ length: 18 }, (_, i) => ({
    week: i + 1,
    home_team: "ARI",
    away_team: "ATL",
    kickoff_at: new Date(Date.parse("2026-09-15T00:15:00Z") + i * WEEK).toISOString(),
  })).filter((g) => g.week !== 16),
  // Thursday, already played, and Sunday, still to come.
  { week: 16, home_team: "PHI", away_team: "HOU", kickoff_at: "2026-12-25T01:15:00Z" },
  { week: 16, home_team: "DET", away_team: "CHI", kickoff_at: "2026-12-27T18:00:00Z" },
];

type Game = { week: number; home_team: string; away_team: string; kickoff_at: string | null };

function fakeClient(stored: Stored[], oddsError?: string, extraGames: Game[] = []) {
  const upserted: string[] = [];
  const writes = { upserts: 0, updates: 0 };
  const sweptWeeks: unknown[] = [];
  const games: Game[] = [...GAMES, ...extraGames];
  const from = (table: string) => {
    const equals = new Map<string, unknown>();
    let columns = "";
    let patch: Partial<Stored> | null = null;
    let upsert = false;
    let before: string | null = null;
    let excluded: string[] = [];
    let span: [number, number] = [0, 999];
    const b: Record<string, unknown> = {
      select(value: string) {
        columns = value;
        return b;
      },
      eq(column: string, value: unknown) {
        equals.set(column, value);
        return b;
      },
      not: () => b,
      order: () => b,
      lt(_column: string, value: string) {
        before = value;
        return b;
      },
      or(filter: string) {
        const match = /^team\.is\.null,team\.not\.in\.\(([A-Za-z,]+)\)$/.exec(filter);
        if (!match) throw new Error(`unexpected filter: ${filter}`);
        excluded = match[1].split(",");
        return b;
      },
      range(first: number, last: number) {
        span = [first, Math.min(last, first + 999)];
        return b;
      },
      upsert(rows: Array<{ sleeper_player_id: string }>) {
        upsert = true;
        writes.upserts += 1;
        upserted.push(...rows.map((r) => r.sleeper_player_id));
        return b;
      },
      update(values: Partial<Stored>) {
        patch = values;
        writes.updates += 1;
        return b;
      },
      then(resolve: (v: unknown) => void) {
        if (upsert) return resolve({ error: null });
        const week = equals.get("week");
        if (patch) sweptWeeks.push(week);
        if (table === "nfl_game_odds") {
          if (oddsError && columns.includes("home_team")) {
            return resolve({ data: null, error: { message: oddsError } });
          }
          return resolve({ data: games.filter((g) => week === undefined || g.week === week), error: null });
        }
        const inWeek = week === 16 ? stored : [];
        if (patch) {
          const hit = inWeek.filter(
            (r) =>
              (before === null || r.updated_at < before) &&
              (r.team === null || !excluded.includes(r.team)) &&
              !upserted.includes(r.sleeper_player_id),
          );
          for (const r of hit) Object.assign(r, patch);
          return resolve({ data: hit, error: null });
        }
        const sorted = [...inWeek].sort((x, y) => x.sleeper_player_id.localeCompare(y.sleeper_player_id));
        return resolve({ data: sorted.slice(span[0], span[1] + 1), error: null });
      },
    };
    return b;
  };
  return { client: { from } as unknown as SupabaseClient<Database>, upserted, writes, sweptWeeks };
}

function feed(id: string, team: string | null, injury?: string): SleeperWeeklyProjection {
  return {
    player_id: id,
    team,
    game_id: "g",
    stats: injury ? {} : { pts_ppr: 9 },
    player: { injury_status: injury ?? null },
  } as unknown as SleeperWeeklyProjection;
}

function kept(id: string, team: string | null): Stored {
  return { sleeper_player_id: id, team, availability: "projected", updated_at: "2026-12-20T12:00:00.000Z" };
}

const FEED = [feed("hurt", "PHI", "Out"), feed("sunday", "DET"), feed("new", "HOU")];

const storedWeek = () => [
  kept("hurt", "PHI"),
  kept("dropped", "PHI"),
  kept("sunday", "DET"),
  kept("gone-sunday", "DET"),
  kept("no-team", null),
];

const availability = (rows: Stored[]) =>
  Object.fromEntries(rows.map((r) => [r.sleeper_player_id, r.availability]));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-25T14:00:00Z"));
  fetchWeek.mockReset();
  fetchWeek.mockImplementation(async (week: number) => (week === 16 ? FEED : []));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("runWeeklyProjectionsSync, games that have kicked off", () => {
  it.each([
    ["the daily run", {}],
    ["the game-day window", { fromWeek: 16, toWeek: 17, skipPlayedWeeks: true }],
  ])("leaves them as stored on %s and updates the later game", async (_name, opts) => {
    const stored = storedWeek();
    const { client, upserted } = fakeClient(stored);
    const result = await runWeeklyProjectionsSync(client, opts);
    expect(upserted).toEqual(["sunday"]);
    expect(availability(stored)).toEqual({
      hurt: "projected",
      dropped: "projected",
      sunday: "projected",
      "gone-sunday": "unprojected",
      "no-team": "unprojected",
    });
    expect(result.perWeek[0]).toMatchObject({ week: 16, stored: 1, kept: 2, out: 0, cleared: 2 });
  });

  it("still writes on a hand run that names the week, without blanking the kicked-off rows", async () => {
    const stored = storedWeek();
    const { client, upserted } = fakeClient(stored);
    await runWeeklyProjectionsSync(client, { season: 2026, fromWeek: 16, toWeek: 16 });
    expect(upserted).toEqual(["hurt", "sunday", "new"]);
    expect(availability(stored).dropped).toBe("projected");
  });

  it("sweeps after keeping every row, so the run is not taken for an empty one", async () => {
    fetchWeek.mockImplementation(async (week: number) => (week === 16 ? [feed("hurt", "PHI", "Out")] : []));
    const stored = storedWeek();
    const { client, upserted } = fakeClient(stored);
    const result = await runWeeklyProjectionsSync(client, {});
    expect(upserted).toEqual([]);
    expect(result).toMatchObject({ skipped: false, totalStored: 0 });
    expect(availability(stored)["gone-sunday"]).toBe("unprojected");
  });

  it("rejects with no writes when the kickoff read fails", async () => {
    const { client, writes } = fakeClient(storedWeek(), "permission denied");
    await expect(runWeeklyProjectionsSync(client, {})).rejects.toThrow("kickoff read failed");
    expect(writes).toEqual({ upserts: 0, updates: 0 });
  });

  it.each(["WSH", "JAC", "LA", "phi"])(
    "leaves a week with the unknown team code %s alone, writes the later one, then fails",
    async (code) => {
      fetchWeek.mockImplementation(async (week: number) =>
        week === 16 ? FEED : week === 17 ? [feed("later", "DET")] : [],
      );
      const stored = storedWeek();
      const { client, upserted, sweptWeeks } = fakeClient(stored, undefined, [
        { week: 16, home_team: code, away_team: "DAL", kickoff_at: "2026-12-27T18:00:00Z" },
      ]);
      await expect(runWeeklyProjectionsSync(client, {})).rejects.toThrow(`${code} in week 16`);
      expect(upserted).toEqual(["later"]);
      expect(sweptWeeks).toEqual([17]);
      expect(availability(stored)).toEqual(availability(storedWeek()));
    },
  );

  it("warns about a game with no kickoff time and a week with no games", async () => {
    const { client } = fakeClient(storedWeek(), undefined, [
      { week: 16, home_team: "KC", away_team: "DEN", kickoff_at: null },
    ]);
    await runWeeklyProjectionsSync(client, {});
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("no kickoff time for KC and DEN"));

    vi.mocked(console.warn).mockClear();
    await runWeeklyProjectionsSync(fakeClient([]).client, { season: 2026, fromWeek: 19, toWeek: 19 });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("no games stored for 2026 week 19"));
  });

  it("writes a played game on a backfill run", async () => {
    const { client, upserted, writes } = fakeClient(storedWeek());
    await runWeeklyProjectionsSync(client, { season: 2026, fromWeek: 16, toWeek: 16, clearStale: false });
    expect(upserted).toEqual(["hurt", "sunday", "new"]);
    expect(writes.updates).toBe(0);
  });

  it("finds a released player's old team past the first 1,000 stored rows", async () => {
    fetchWeek.mockImplementation(async (week: number) => (week === 16 ? [feed("z-cut", null)] : []));
    const filler = Array.from({ length: 1200 }, (_, i) => kept(`m-${String(i).padStart(5, "0")}`, "DET"));
    const { client, upserted } = fakeClient([...filler, kept("z-cut", "PHI")]);
    const result = await runWeeklyProjectionsSync(client, {});
    expect(upserted).toEqual([]);
    expect(result.perWeek[0]).toMatchObject({ kept: 1 });
  });
});

describe("a week Sleeper does not answer for", () => {
  const run = (answer: (week: number) => SleeperWeeklyProjection[] | null) => {
    fetchWeek.mockReset();
    fetchWeek.mockImplementation(async (week: number) => answer(week));
    const fake = fakeClient(storedWeek());
    return { fake, result: runWeeklyProjectionsSync(fake.client, { season: 2026, fromWeek: 16, toWeek: 17, clearStale: false }) };
  };

  it("is asked for twice, then named as a failed step while the rest is written", async () => {
    const { result } = run((week) => (week === 16 ? null : FEED));
    await expect(result).resolves.toMatchObject({
      skipped: false,
      failedSteps: ["week 16: Sleeper did not answer, nothing written"],
    });
    expect(fetchWeek.mock.calls.map((c) => c[0])).toEqual([16, 16, 17]);
  });

  it("fails the run when no week answers, and writes nothing", async () => {
    const { fake, result } = run(() => null);
    await expect(result).rejects.toThrow("Sleeper did not answer for any week (16-17)");
    expect(fake.writes).toEqual({ upserts: 0, updates: 0 });
  });

  it("stops asking after three failed weeks in a row", async () => {
    fetchWeek.mockReset();
    fetchWeek.mockImplementation(async (week: number) => (week === 14 ? [] : null));
    const fake = fakeClient([]);
    const result = await runWeeklyProjectionsSync(fake.client, {
      season: 2026,
      fromWeek: 14,
      toWeek: 18,
      clearStale: false,
    });
    expect(result.failedSteps).toEqual([
      "week 15: Sleeper did not answer, nothing written",
      "week 16: Sleeper did not answer, nothing written",
      "week 17: Sleeper did not answer, nothing written",
      "week 18: not asked, too many weeks had failed, nothing written",
    ]);
    expect(fetchWeek.mock.calls.map((c) => c[0])).not.toContain(18);
  });

  it("stops after four failed weeks even when answers come between", async () => {
    fetchWeek.mockReset();
    fetchWeek.mockImplementation(async (week: number) => (week % 2 === 0 ? [] : null));
    const result = await runWeeklyProjectionsSync(fakeClient([]).client, {
      season: 2026,
      fromWeek: 9,
      toWeek: 18,
      clearStale: false,
    });
    expect(fetchWeek.mock.calls.map((c) => c[0])).not.toContain(16);
    expect(result.failedSteps).toContain("week 16: not asked, too many weeks had failed, nothing written");
  });

  it("says which weeks were never asked when nothing answered", async () => {
    fetchWeek.mockReset();
    fetchWeek.mockResolvedValue(null);
    await expect(
      runWeeklyProjectionsSync(fakeClient([]).client, { season: 2026, fromWeek: 14, toWeek: 18, clearStale: false }),
    ).rejects.toThrow("any week (14-16), so nothing was written. Weeks 17-18 were due too and were not asked");
  });

  it("stays a clean skip when Sleeper answers with nothing published", async () => {
    const { result } = run(() => []);
    const sync = await result;
    expect(sync.skipped).toBe(true);
    expect(sync.failedSteps).toBeUndefined();
  });
});
