import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { buildPendingWeeks, toGameRow, type ProjectionWeek } from "./game-log";
import { teamNotes } from "./team-weeks";
import { GameLogTable } from "@/components/player-profile/game-log-table";
import type { WeeklyStatRow } from "@/lib/player-profile";
import type { SeasonSchedule } from "@/lib/season-schedule";

const KICK = {
  14: "2026-12-13T18:00:00Z",
  15: "2026-12-20T18:00:00Z",
  16: "2026-12-27T18:00:00Z",
  17: "2027-01-03T18:00:00Z",
} as const;

/** Week 14: ATL is on bye and CAR plays. Week 15: CAR is on bye. */
function schedule(): SeasonSchedule {
  const games: [keyof typeof KICK, string, string][] = [
    [14, "CAR", "NO"],
    [15, "ATL", "ARI"],
    [16, "ATL", "TB"],
    [16, "CAR", "SEA"],
    [17, "NO", "ATL"],
    [17, "TB", "CAR"],
  ];
  const kickoffs: Record<string, string> = {};
  const opponents: Record<string, string> = {};
  for (const [week, home, away] of games) {
    for (const [team, other] of [
      [home, away],
      [away, home],
    ]) {
      kickoffs[`${week}|${team}`] = KICK[week];
      opponents[`${week}|${team}`] = other;
    }
  }
  return { kickoffs, opponents, weeksCovered: [14, 15, 16, 17] };
}

const proj = (week: number, opponent: string | null, team: string | null = "ATL") => ({
  week,
  opponent,
  team,
});

const build = (
  over: Partial<Parameters<typeof buildPendingWeeks>[0]> & {
    projectionWeeks?: ProjectionWeek[];
  } = {},
) =>
  buildPendingWeeks({
    statRows: [],
    projectionWeeks: [],
    schedule: schedule(),
    currentTeam: "ATL",
    ...over,
  });

const brief = (rows: ReturnType<typeof build>) =>
  rows.map((r) => [r.week, r.isBye ? "BYE" : r.opponent]);

describe("buildPendingWeeks", () => {
  it("shows the opponent for a player ruled out this week", () => {
    const rows = build({
      statRows: [{ week: 15, team: "ATL" }],
      projectionWeeks: [proj(16, null), proj(17, "NO")],
    });
    expect(brief(rows)).toEqual([
      [14, "BYE"],
      [16, "TB"],
      [17, "NO"],
    ]);
    expect(rows[1].kickoffAt).toBe(KICK[16]);
  });

  it("shows the opponent for a past week with no stat row, projected or not", () => {
    expect(brief(build({ projectionWeeks: [proj(15, null)] }))).toContainEqual([15, "ARI"]);
    expect(brief(build())).toContainEqual([15, "ARI"]);
  });

  it("calls a week with no game for the team a bye", () => {
    expect(build({ projectionWeeks: [proj(14, null)] })[0]).toEqual({
      week: 14,
      opponent: null,
      team: "ATL",
      kickoffAt: null,
      isBye: true,
    });
  });

  it("uses the current team only when the season has no stored team", () => {
    expect(brief(build({ currentTeam: "CAR" }))).toContainEqual([16, "SEA"]);
  });

  it("claims no opponent and no bye when no team can be determined", () => {
    const rows = build({ currentTeam: null, projectionWeeks: [proj(16, null, null)] });
    expect(rows.map((r) => [r.week, r.opponent, r.isBye])).toEqual(
      [14, 15, 16, 17].map((week) => [week, null, false]),
    );
  });

  it("lets the schedule win over a projection row that disagrees", () => {
    expect(brief(build({ projectionWeeks: [proj(16, "SF")] }))).toContainEqual([16, "TB"]);
  });

  it("falls back to the projection row when the schedule could not be read", () => {
    const failed = { kickoffs: {}, weeksCovered: [], failed: true };
    const rows = build({ schedule: failed, projectionWeeks: [proj(16, null), proj(17, "NO")] });
    expect(brief(rows)).toEqual([
      [16, null],
      [17, "NO"],
    ]);
  });

  it("does not repeat a week with a stat row", () => {
    const rows = build({ statRows: [14, 15, 16, 17].map((week) => ({ week, team: "ATL" })) });
    expect(rows).toEqual([]);
  });

  it("leaves a healthy player's rows as the projection had them", () => {
    const rows = build({ projectionWeeks: [proj(16, "TB"), proj(17, "NO")] });
    expect(rows.slice(2)).toEqual([
      { week: 16, opponent: "TB", team: "ATL", kickoffAt: KICK[16], isBye: false },
      { week: 17, opponent: "NO", team: "ATL", kickoffAt: KICK[17], isBye: false },
    ]);
  });
});

const table = (
  pending: ReturnType<typeof build>,
  extra: {
    rows?: ReturnType<typeof toGameRow>[];
    scheduleFailed?: boolean;
    teamNotes?: string[];
  } = {},
) =>
  renderToStaticMarkup(
    createElement(GameLogTable, {
      position: "RB",
      season: 2026,
      rows: extra.rows ?? [],
      pending,
      scoringLabel: "PPR",
      scheduleFailed: extra.scheduleFailed === true,
      teamNotes: extra.teamNotes ?? [],
      nowIso: "2026-12-26T12:00:00Z",
    }),
  );

/** The visible text of the Team cell in each body row. */
const teamCells = (html: string) =>
  [...html.slice(html.indexOf("<tbody")).matchAll(/<tr.*?<\/th><td[^>]*>(.*?)<\/td>/g)].map((m) =>
    m[1].replace(/<[^>]+>/g, ""),
  );

/** A stat row for a game he played. */
const stat = (week: number, team: string, opponent: string): WeeklyStatRow => ({
  season: 2026,
  week,
  team,
  opponent,
  snap_pct: 0.5,
  gp: 1,
  pass_cmp: null,
  pass_att: null,
  pass_yd: null,
  pass_td: null,
  pass_int: null,
  rush_att: 10,
  rush_yd: 40,
  rush_td: null,
  rec: 2,
  rec_tgt: 3,
  rec_yd: 15,
  rec_td: null,
  pts_ppr: 7.5,
  pts_half_ppr: 6.5,
  pts_std: 5.5,
});

const gameRow = (r: WeeklyStatRow) => toGameRow(r, new Map(), "pts_ppr", 0);

describe("a player traded mid season", () => {
  // CAR through week 15, ATL afterwards. He missed week 14 on CAR.
  const statRows = [stat(15, "CAR", "XYZ")];
  const played = statRows.map(gameRow);
  const projectionWeeks = [proj(14, null, "CAR"), proj(16, null, "ATL")];
  const pending = build({ statRows, projectionWeeks });
  const notes = teamNotes(statRows, "ATL");

  it("keeps a played week's opponent, team and figures", () => {
    // The stat row's opponent stands although the schedule says otherwise.
    expect(played[0]).toMatchObject({ opponent: "XYZ", team: "CAR", pts_active: 7.5 });
    const firstRow = (html: string) =>
      html.match(/<tr[^>]*><th scope="row"[^>]*>15<\/th>.*?<\/tr>/)?.[0];
    expect(firstRow(table([], { rows: played }))).toContain("XYZ");
    expect(firstRow(table(pending, { rows: played }))).toBe(firstRow(table([], { rows: played })));
    expect(pending.map((r) => r.week)).not.toContain(15);
  });

  it("uses the old team before the trade and the new team after it", () => {
    expect(brief(pending)).toEqual([
      [14, "NO"],
      [16, "TB"],
      [17, "NO"],
    ]);
    expect(pending.map((r) => r.team)).toEqual(["CAR", "ATL", "ATL"]);
  });

  it("labels each row with its team and says when it changed", () => {
    const out = table(pending, { rows: played, teamNotes: notes });
    expect(out).toMatch(/<th scope="col" class="[^"]*">Team<\/th>/);
    // Week order: 14, 15 (played), 16, 17.
    expect(teamCells(out)).toEqual(["CAR", "CAR", "ATL", "ATL"]);
    expect(out).toContain(
      "Now listed with ATL. The last stats on record with CAR are from Week 15.",
    );
    expect(out).not.toContain("Traded");
  });

  it("shows the old team's bye, not the new team's", () => {
    const rows = build({ projectionWeeks: [proj(14, null, "CAR"), proj(16, null)] });
    expect(brief(rows)).toContainEqual([15, "BYE"]);
  });

  it("keeps the earlier team for a week between two teams with nothing stored", () => {
    const rows = build({ statRows: [stat(14, "CAR", "NO"), stat(17, "ATL", "NO")] });
    expect(rows.map((r) => [r.week, r.team])).toEqual([
      [15, "CAR"],
      [16, "CAR"],
    ]);
  });

  it("takes today's team after the last stored week", () => {
    const rows = build({ statRows: [stat(14, "CAR", "NO")] });
    expect(rows.map((r) => r.team)).toEqual(["ATL", "ATL", "ATL"]);
  });

  it("says a change only from two stat rows, or from his team today", () => {
    const rows = [stat(14, "CAR", "NO"), stat(16, "ATL", "TB")];
    expect(teamNotes(rows, "ATL")).toEqual(["Changed teams from CAR to ATL after Week 14."]);
    expect(teamNotes([rows[0]], "CAR")).toEqual([]);
    expect(teamNotes([rows[0]], null)).toEqual([]);
    expect(teamNotes([], "ATL")).toEqual([]);
  });

  it("takes the stat row's team over the projection's, and keeps it for a finished season", () => {
    const rows = build({
      statRows: [{ week: 16, team: "CAR" }],
      projectionWeeks: [proj(16, null)],
      currentTeam: null,
    });
    expect(brief(rows)).toEqual([
      [14, "NO"],
      [15, "BYE"],
      [17, "TB"],
    ]);
  });
});

describe("game log team and opponent cells", () => {
  it("gives every header a floor width and keeps it on one line", () => {
    const out = table(build());
    const heads = [...out.matchAll(/<th scope="col"[^>]*class="([^"]*)"/g)].map((m) => m[1]);
    expect(heads.length).toBeGreaterThan(5);
    for (const classes of heads) expect(classes).toContain("whitespace-nowrap");
    for (const classes of heads.slice(1)) expect(classes).toMatch(/min-w-/);
    expect(heads[1]).toContain("min-w-24");
    expect(heads[2]).toContain("min-w-32");
  });

  it("shows the team for a one-team player with no change line", () => {
    const out = table(build(), { rows: [gameRow(stat(13, "ATL", "NO"))] });
    expect(new Set(teamCells(out))).toEqual(new Set(["ATL"]));
    expect(out).not.toContain("Changed teams");
  });

  it("says a finished week has no stats and a coming week is not played", () => {
    const out = table(build());
    expect(out).toContain('ARI<span class="sr-only">, no stats recorded</span>');
    expect(out).toContain('TB<span class="sr-only">, not played yet</span>');
  });

  it("says in words that the team and opponent are not on record", () => {
    const out = table(build({ currentTeam: null }));
    expect(new Set(teamCells(out))).toEqual(new Set(["Not on record"]));
    expect(out).not.toContain("Bye week");
    expect(out).not.toContain("not played yet");
  });

  it("says the schedule could not be loaded", () => {
    const failed = { kickoffs: {}, weeksCovered: [], failed: true };
    const out = table(
      build({ schedule: failed, projectionWeeks: [proj(16, null), proj(17, "NO")] }),
      { scheduleFailed: true },
    );
    expect(out).toContain("The season schedule could not be loaded just now");
    expect(out).toContain("Could not load");
    expect(out).not.toContain("Bye week");
    expect(out).not.toContain("not played yet");
  });
});
