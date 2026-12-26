import { describe, expect, it } from "vitest";
import { finishedGameWeeks } from "./game-log";
import { upcomingProjectionRows, type WeeklyProjectionRow } from "@/lib/player-profile";

function row(week: number, team: string | null = "PHI"): WeeklyProjectionRow {
  return {
    season: 2026,
    week,
    opponent: "HOU",
    team,
    ppr: 0,
    half_ppr: 0,
    std: 0,
    stats: null,
    played: false,
  };
}

// Thursday Dec 24 2026, 8:15 PM Eastern, then Sunday Jan 3 at 1:00 PM.
const THURSDAY = "2026-12-25T01:15:00Z";
const SUNDAY = "2027-01-03T18:00:00Z";
const schedule = {
  kickoffs: { "16|PHI": THURSDAY, "17|PHI": SUNDAY, "18|PHI": "2027-01-10T05:00:00Z" },
  weeksCovered: [16, 17, 18],
};
const rows = [row(16), row(17), row(18)];

function next(nowIso: string, list = rows) {
  const finishedWeeks = finishedGameWeeks(list, schedule, Date.parse(nowIso));
  return upcomingProjectionRows(
    { season: 2026, rows: list, seasonStarted: false },
    { season: 2026, currentWeek: 16, finishedWeeks },
  )[0]?.week;
}

describe("finishedGameWeeks", () => {
  it("moves on once the Thursday game is over, four hours after kickoff", () => {
    expect(next("2026-12-25T05:14:00Z")).toBe(16);
    expect(next("2026-12-25T05:15:00Z")).toBe(17);
  });

  it("keeps a game that has not started", () => {
    expect([...finishedGameWeeks(rows, schedule, Date.parse("2027-01-03T17:00:00Z"))]).toEqual([16]);
  });

  it("ignores a 12:00 AM Eastern placeholder kickoff", () => {
    const after = Date.parse("2027-01-10T12:00:00Z");
    expect(finishedGameWeeks([row(18)], schedule, after).size).toBe(0);
  });

  it("drops nothing for a team it cannot find", () => {
    const after = Date.parse("2027-02-01T00:00:00Z");
    expect(finishedGameWeeks([row(16, null), row(16, "XXX")], schedule, after).size).toBe(0);
  });
});
