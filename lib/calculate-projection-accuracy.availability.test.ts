/**
 * Weeks a player was ruled out: missed weeks in the shown availability, and
 * nowhere else (audit 88).
 */

import { describe, expect, it, vi } from "vitest";
import { accumulate, replaceAccuracyRows, toInsert } from "./calculate-projection-accuracy";
import { DEFAULT_POWER_PULSE_SETTINGS } from "./power-pulse/default-settings";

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
