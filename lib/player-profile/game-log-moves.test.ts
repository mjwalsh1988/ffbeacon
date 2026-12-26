/**
 * Players who changed teams, built from their live 2026 rows.
 */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { buildPendingWeeks } from "./game-log";
import { teamNotes } from "./team-weeks";
import { GameLogTable } from "@/components/player-profile/game-log-table";
import type { WeeklyGameRow } from "@/components/player-profile/stat-shaping";
import type { SeasonSchedule } from "@/lib/season-schedule";

const WEEKS = Array.from({ length: 18 }, (_, i) => i + 1);

/** Sunday 1:00 PM Eastern of each 2026 week (week 16 is Dec 27). */
const kickoffOf = (week: number) =>
  new Date(Date.UTC(2026, 11, 27, 18) + (week - 16) * 7 * 86400000).toISOString();

/** Each team plays every week but its bye. */
function schedule(byes: Record<string, number>): SeasonSchedule {
  const kickoffs: Record<string, string> = {};
  const opponents: Record<string, string> = {};
  for (const [team, bye] of Object.entries(byes)) {
    for (const week of WEEKS) {
      if (week === bye) continue;
      kickoffs[`${week}|${team}`] = kickoffOf(week);
      opponents[`${week}|${team}`] = `${team}-${week}`;
    }
  }
  return { kickoffs, opponents, weeksCovered: WEEKS };
}

const NOW = Date.parse("2026-12-26T17:00:00Z");

type Moved = {
  stats: [number, string, string][];
  projections: [number, string, string | null][];
  currentTeam: string | null;
  byes: Record<string, number>;
  freeAgent?: boolean;
};

function log(player: Moved) {
  const statRows = player.stats.map(([week, team, opponent]) => ({ week, team, opponent }));
  const pending = buildPendingWeeks({
    statRows,
    projectionWeeks: player.projections.map(([week, team, opponent]) => ({
      week,
      team,
      opponent,
    })),
    schedule: schedule(player.byes),
    currentTeam: player.currentTeam,
    freeAgent: player.freeAgent,
    nowMs: NOW,
  });
  const played = statRows.map((r) => ({
    ...r,
    season: 2026,
    gp: 1,
    snap_pct: 1,
    pts_ppr: 1,
    pts_active: 1,
    proj_active: null,
    proj_line: null,
    pass_cmp: 0,
    pass_att: 0,
    pass_yd: 0,
    pass_td: 0,
    pass_int: 0,
    rush_att: 0,
    rush_yd: 0,
    rush_td: 0,
    rec: 0,
    rec_tgt: 0,
    rec_yd: 0,
    rec_td: 0,
  })) as WeeklyGameRow[];
  const all = [
    ...statRows.map((r) => [r.week, r.team, r.opponent]),
    ...pending.map((p) => [p.week, p.noTeam ? "No team" : p.team, p.isBye ? "BYE" : p.opponent]),
  ].sort((a, b) => (a[0] as number) - (b[0] as number));
  return { pending, played, all, byes: pending.filter((p) => p.isBye).map((p) => p.week) };
}

const span = (from: number, to: number) => WEEKS.slice(from - 1, to);

// Kirk Cousins: LV weeks 1 to 9, MIN from week 10. LV's bye is week 13 and
// MIN's is week 6, so he has none.
const COUSINS_OPPONENTS = [
  "MIA", "LAC", "NO", "KC", "NE", "BUF", "LAR", "NYJ", "SF",
  "GB", "SF", "ATL", "CAR", "NE", "DET", "WAS", "NYJ", "CHI",
];
const cousins: Moved = {
  stats: span(1, 15).map((w) => [w, w < 10 ? "LV" : "MIN", COUSINS_OPPONENTS[w - 1]]),
  projections: WEEKS.map((w) => [w, w < 10 ? "LV" : "MIN", COUSINS_OPPONENTS[w - 1]]),
  currentTeam: "MIN",
  byes: { LV: 13, MIN: 6 },
};

describe("byes of a player who moved", () => {
  it("Kirk Cousins has a game every week and no bye", () => {
    const { all, byes } = log(cousins);
    expect(all.map((r) => r[0])).toEqual(WEEKS);
    expect(byes).toEqual([]);
    expect(all[5]).toEqual([6, "LV", "BUF"]);
    expect(all[12]).toEqual([13, "MIN", "CAR"]);
    expect(all.every((r) => r[2])).toBe(true);
  });

  it("still has none when only the stat rows are on file", () => {
    expect(log({ ...cousins, projections: [] }).byes).toEqual([]);
  });

  it("has one bye when only one falls on the team he was on", () => {
    // Stayed with MIN all season.
    const stayed: Moved = {
      stats: span(1, 15).filter((w) => w !== 6).map((w) => [w, "MIN", "X"]),
      projections: [],
      currentTeam: "MIN",
      byes: { MIN: 6 },
    };
    expect(log(stayed).byes).toEqual([6]);
  });

  it("has two byes the other way round: MIN then LV", () => {
    const mirror: Moved = {
      stats: span(1, 15)
        .filter((w) => w !== 6 && w !== 13)
        .map((w) => [w, w < 10 ? "MIN" : "LV", "X"]),
      projections: [],
      currentTeam: "LV",
      byes: { LV: 13, MIN: 6 },
    };
    const { byes, all } = log(mirror);
    expect(byes).toEqual([6, 13]);
    expect(all.map((r) => r[0])).toEqual(WEEKS);
  });
});

describe("a left over row on the new team's bye", () => {
  // Joe Milton: DAL weeks 1 to 5, PHI from week 6, and a DAL row in week 10,
  // which is PHI's bye.
  const milton: Moved = {
    stats: [1, 2, 3, 4, 5, 7, 8, 9, 11, 12, 13, 14, 15, 16].map((w) => [
      w,
      w < 6 ? "DAL" : "PHI",
      "X",
    ]),
    projections: WEEKS.map((w) => [w, w < 6 || w === 10 ? "DAL" : "PHI", null]),
    currentTeam: "PHI",
    byes: { DAL: 14, PHI: 10 },
  };

  it("shows Joe Milton's week 10 as PHI's bye with one change", () => {
    const { pending } = log(milton);
    expect(pending.find((p) => p.week === 10)).toMatchObject({
      team: "PHI",
      opponent: null,
      isBye: true,
    });
    expect(
      teamNotes(
        milton.stats.map(([week, team]) => ({ week, team })),
        "PHI",
      ),
    ).toEqual(["Changed teams from DAL to PHI after Week 5."]);
  });

  it("does so when the move came just before the bye", () => {
    const late: Moved = {
      stats: [
        [9, "DAL", "X"],
        [11, "PHI", "X"],
      ],
      projections: [[10, "DAL", "SF"]],
      currentTeam: "PHI",
      byes: { DAL: 14, PHI: 10 },
    };
    expect(log(late).byes).toContain(10);
    expect(log({ ...late, projections: [] }).byes).toContain(10);
  });

  it("keeps the old team's game on the new team's bye week while its rows run on", () => {
    // A.J. Dillon's shape: CAR rows on both sides of PHI's bye.
    const dillon: Moved = {
      stats: [[13, "PHI", "X"]],
      projections: span(6, 12).map((w) => [w, "CAR", null]),
      currentTeam: "PHI",
      byes: { CAR: 5, PHI: 10 },
    };
    expect(log(dillon).all).toContainEqual([10, "CAR", "CAR-10"]);
  });
});

describe("a free agent", () => {
  // Aaron Rodgers: last stat row week 11, no team today, PIT rows to week 18.
  const rodgers: Moved = {
    stats: [1, 2, 3, 4, 5, 6, 7, 8, 10, 11].map((w) => [w, "PIT", "X"]),
    projections: WEEKS.map((w) => [w, "PIT", null]),
    currentTeam: null,
    freeAgent: true,
    byes: { PIT: 9 },
  };

  it("keeps weeks already over and claims no game still to come", () => {
    const { all, byes } = log(rodgers);
    expect(all[14]).toEqual([15, "PIT", "PIT-15"]);
    expect(all.slice(15)).toEqual([16, 17, 18].map((w) => [w, "No team", null]));
    expect(byes).toEqual([9]);
  });

  it("says so in words, with every week in order", () => {
    const { pending, played } = log(rodgers);
    const html = renderToStaticMarkup(
      createElement(GameLogTable, {
        position: "QB",
        season: 2026,
        rows: played,
        pending,
        scoringLabel: "PPR",
        scheduleFailed: false,
        teamNotes: [],
        nowIso: new Date(NOW).toISOString(),
      }),
    );
    const weeks = [...html.matchAll(/<th scope="row"[^>]*>(\d+)<\/th>/g)].map((m) => Number(m[1]));
    expect(weeks).toEqual(WEEKS);
    expect(html.match(/>No team</g)).toHaveLength(3);
    expect(html).toContain('<caption class="sr-only">2026 weekly stat lines</caption>');
  });
});

describe("a correct new team row before its bye", () => {
  // Odell Beckham Jr.'s shape: NYG stat row in week 3, MIN from week 7, and
  // rows NYG 4, MIN 5, NYG 6. Week 6 is MIN's bye, so that NYG row is stale
  // and must not outvote the MIN row in week 5.
  const beckham: Moved = {
    stats: [
      [3, "NYG", "X"],
      [7, "MIN", "X"],
    ],
    projections: [
      [4, "NYG", null],
      [5, "MIN", null],
      [6, "NYG", null],
    ],
    currentTeam: "MIN",
    byes: { NYG: 8, MIN: 6 },
  };

  it("keeps the week 5 game and shows the week 6 bye", () => {
    const { all } = log(beckham);
    expect(all).toContainEqual([4, "NYG", "NYG-4"]);
    expect(all).toContainEqual([5, "MIN", "MIN-5"]);
    expect(all).toContainEqual([6, "MIN", "BYE"]);
  });

  it("puts no new team's bye in the middle of a long gap on the old team", () => {
    const gap: Moved = {
      stats: [
        [11, "DET", "X"],
        [15, "MIA", "X"],
      ],
      projections: [],
      currentTeam: "MIA",
      byes: { DET: 6, MIA: 12 },
    };
    expect(log(gap).all).toContainEqual([12, "DET", "DET-12"]);
  });
});

describe("what is not known", () => {
  it("claims no free agency for a week when the schedule could not be read", () => {
    const rows = buildPendingWeeks({
      statRows: [{ week: 11, team: "PIT" }],
      projectionWeeks: [{ week: 12, team: "PIT", opponent: null }],
      schedule: { kickoffs: {}, weeksCovered: [], failed: true },
      currentTeam: null,
      freeAgent: true,
      nowMs: NOW,
    });
    expect(rows).toMatchObject([{ week: 12, team: null, noTeam: false }]);
  });

  it("does not call a finished season's game not played yet", () => {
    const html = renderToStaticMarkup(
      createElement(GameLogTable, {
        position: "QB",
        season: 2025,
        rows: [],
        pending: [{ week: 3, team: "PIT", opponent: "NE", kickoffAt: null, isBye: false }],
        scoringLabel: "PPR",
        scheduleFailed: false,
        teamNotes: [],
        nowIso: new Date(NOW).toISOString(),
      }),
    );
    expect(html).toContain(", no stats recorded");
    expect(html).not.toContain("not played yet");
  });
});
