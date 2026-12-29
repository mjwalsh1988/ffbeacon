/**
 * Weeks a player was ruled out: missed weeks in the shown availability, and
 * nowhere else (audit 88).
 */

import { describe, expect, it, vi } from "vitest";
import { accumulate, replaceAccuracyRows, toInsert } from "./calculate-projection-accuracy";
import { DEFAULT_POWER_PULSE_SETTINGS } from "./power-pulse/default-settings";
import { actualKey, type ProjectedWeek } from "./finished-projection-weeks";
import { missedWeekActuals, projectedWeeksWithoutStats, settledWeeks } from "./settled-weeks";

type Row = Parameters<typeof accumulate>[0][number];

const week = (n: number, ppr: number, out = false, season = 2026): Row => ({
  playerId: "p",
  season,
  week: n,
  source: "sleeper",
  ppr,
  halfPpr: ppr,
  std: ppr,
  idp123: null,
  out,
});

const played = (n: number) =>
  [
    `p|2026|${n}`,
    { playerId: "p", season: 2026, week: n, gp: 1, ppr: 12, halfPpr: 12, std: 12, idp123: null },
  ] as const;

describe("accumulate and ruled-out weeks", () => {
  // Weeks 1 and 2 played, 3 to 6 ruled out, 6 not finished, 4 played anyway.
  const rows = [week(1, 10), week(2, 10), week(3, 0, true), week(4, 0, true), week(5, 0, true), week(6, 0, true)];
  const actuals = new Map([played(1), played(2), played(4)]);
  const isFinished = (_season: number, w: number) => w < 6;

  it("counts each finished ruled-out week once, as played only with a stat row", () => {
    const acc = accumulate([...rows, week(3, 0, true)], actuals, "pts_ppr", () => 1, isFinished);
    expect(acc.weeksRuledOut).toBe(3);
    expect(acc.weightRuledOut).toBe(3);
    expect(acc.weightRuledOutPlayed).toBe(1);
  });

  it("leaves the projected figures (beat rate and the multiplier) unchanged", () => {
    const acc = accumulate(rows, actuals, "pts_ppr", () => 1, isFinished);
    expect(acc.weeksProjected).toBe(2);
    expect(acc.weeksPlayed).toBe(2);
    expect(acc.weeksBeat).toBe(2);
  });

  it("stores the shown rate as played weeks over projected and ruled-out weeks", () => {
    const acc = accumulate(rows, actuals, "pts_ppr", () => 1, isFinished);
    const stored = toInsert(
      "p",
      null,
      "pts_ppr",
      "RB",
      acc,
      null,
      "sleeper",
      DEFAULT_POWER_PULSE_SETTINGS,
    );
    // Weeks 1, 2 and 4 of the five counted. The engine's figure is 2 of 2.
    expect(stored.shown_availability_rate).toBe(0.6);
    expect(stored.availability_rate).toBe(1);
    expect(stored.weeks_ruled_out).toBe(3);
  });

  it("ignores a zero that is not marked out", () => {
    const acc = accumulate([week(3, 0)], actuals, "pts_ppr", () => 1, isFinished);
    expect(acc.weeksRuledOut).toBe(0);
  });
});

describe("a projected week with no stat row", () => {
  /** Weeks 1 to 4 are over and week 5 is live. Week 4 is still missing a team. */
  const games = [1, 2, 3, 4, 5].flatMap((w) => [
    { week: w, home_team: "CIN", away_team: "IND" },
    ...(w === 3 ? [] : [{ week: w, home_team: "BAL", away_team: "CLE" }]),
  ]);
  const settled = settledWeeks({
    games,
    defenses: games
      .flatMap((g) => [
        { week: g.week, team: g.home_team },
        { week: g.week, team: g.away_team },
      ])
      .filter((d) => !(d.week === 4 && d.team === "CLE")),
    liveWeek: 5,
  });

  const grade = (weeks: Array<[week: number, team: string | null, out?: boolean]>) => {
    const projected: ProjectedWeek[] = weeks.map(([n, team, out = false]) => ({
      ...week(n, out ? 0 : 10, out),
      out,
      id: String(n),
      team,
    }));
    const [, first] = played(1);
    const actuals = [first, ...missedWeekActuals(projectedWeeksWithoutStats(projected, [first]), settled)];
    const acc = accumulate(
      projected,
      new Map(actuals.map((a) => [actualKey(a.playerId, a.season, a.week), a])),
      "pts_ppr",
      () => 1,
      (_season, w) => w < 5,
    );
    return { acc, stored: toInsert("p", 2026, "pts_ppr", "RB", acc, null, "sleeper", DEFAULT_POWER_PULSE_SETTINGS) };
  };

  it("is a miss in both rates once the week is settled", () => {
    const { acc, stored } = grade([[1, "CIN"], [2, "CIN"]]);
    expect(stored).toMatchObject({
      weeks_projected: 2,
      weeks_played: 1,
      weeks_beat: 1,
      beat_rate: 0.5,
      availability_rate: 0.5,
      shown_availability_rate: 0.5,
      weeks_ruled_out: 0,
    });
    // It says nothing about how he scores when he plays.
    expect(acc.ratioWeight).toBe(1);
    expect(acc.diffWeight).toBe(1);
  });

  it("is skipped while the week waits on stats, is live, or is still to come", () => {
    expect(grade([[1, "CIN"], [4, "CIN"], [5, "CIN"], [6, "CIN"]]).acc.weeksProjected).toBe(1);
  });

  it("is skipped when he had no team or his team did not play", () => {
    expect(grade([[1, "CIN"], [2, null], [3, "BAL"]]).acc.weeksProjected).toBe(1);
  });

  it("does not count a bye, which has no projection", () => {
    expect(grade([[1, "BAL"], [2, "BAL"]]).stored.availability_rate).toBe(0.5);
  });

  it("leaves a ruled-out week as it was", () => {
    const { acc, stored } = grade([[1, "CIN"], [2, "CIN", true]]);
    expect(acc.weeksProjected).toBe(1);
    expect(stored).toMatchObject({ beat_rate: 1, availability_rate: 1, shown_availability_rate: 0.5, weeks_ruled_out: 1 });
  });
});

describe("replaceAccuracyRows before migration 0411", () => {
  it("writes the other figures without the new columns", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const writes: Array<Record<string, unknown>> = [];
    const client = {
      from: () => ({
        upsert: (rows: Array<Record<string, unknown>>) => {
          if ("shown_availability_rate" in rows[0]) {
            return Promise.resolve({
              error: {
                code: "PGRST204",
                message: "Could not find the 'shown_availability_rate' column in the schema cache",
              },
            });
          }
          writes.push(...rows);
          return Promise.resolve({ error: null });
        },
        delete: () => ({ neq: () => Promise.resolve({ error: null }) }),
      }),
    } as unknown as Parameters<typeof replaceAccuracyRows>[0];
    await replaceAccuracyRows(
      client,
      [{ player_id: "p", season: null, scoring: "pts_ppr", source: "sleeper", shown_availability_rate: 0.5, weeks_ruled_out: 2 }],
      "RUN",
    );
    expect(writes).toEqual([
      { player_id: "p", season: null, scoring: "pts_ppr", source: "sleeper", computed_at: "RUN" },
    ]);
  });
});
