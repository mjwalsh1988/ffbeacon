import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { comparisonStats, statColumns, type WeeklyGameRow } from "./stat-shaping";
import { GameLogTable } from "./game-log-table";
import { WeeklyStats } from "./weekly-stats";

/** A row as the source writes it for an inactive player: all zeros. */
function gameRow(over: Partial<WeeklyGameRow> = {}): WeeklyGameRow {
  return {
    season: 2026,
    week: 9,
    opponent: "MIA",
    snap_pct: null,
    gp: 0,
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
    pts_ppr: 0,
    pts_active: 0,
    proj_active: 12.3,
    proj_line: null,
    ...over,
  };
}

/** The text of each cell in the one body row. */
function cells(row: WeeklyGameRow): string[] {
  const html = renderToStaticMarkup(
    <GameLogTable position="WR" season={2026} rows={[row]} pending={[]} scoringLabel="PPR" scheduleFailed={false} teamNotes={[]} />,
  );
  const body = html.slice(html.indexOf("<tbody"));
  return [...body.matchAll(/<(th|td)[^>]*>(.*?)<\/\1>/g)].map((m) =>
    m[2].replace(/<[^>]+>/g, " ").trim(),
  );
}

describe("GameLogTable missed games", () => {
  const columns = 3 + statColumns("WR").length + 4;

  it("says Did not play, keeps the stored projection and prints no other figure", () => {
    const out = cells(gameRow());
    expect(out).toHaveLength(columns);
    expect(out[0]).toBe("9");
    expect(out[2]).toBe("MIA Did not play");
    expect(out.slice(3)).toEqual([...Array(columns - 5).fill("-"), "12.3", "-"]);
  });

  it("invents no projection for a missed game that had none", () => {
    const out = cells(gameRow({ proj_active: null }));
    expect(out).toHaveLength(columns);
    expect(out.slice(3)).toEqual(Array(columns - 3).fill("-"));
  });

  it("keeps the figures of a scoreless game he played", () => {
    const out = cells(gameRow({ gp: 1 }));
    expect(out).toHaveLength(columns);
    expect(out[2]).toBe("MIA");
    expect(out[columns - 3]).toBe("0.0");
    expect(out[columns - 1]).toBe("-12.3");
  });

  it("never prints a snap share above 100 percent", () => {
    const out = cells(gameRow({ snap_pct: 1.079 }));
    expect(JSON.stringify(out)).toContain("100%");
    expect(JSON.stringify(out)).not.toContain("108%");
  });

  it("keeps the figures of a gp 0 row that has offensive snaps", () => {
    const out = cells(gameRow({ snap_pct: 0.4 }));
    expect(out[2]).toBe("MIA");
    expect(out[columns - 4]).toBe("40%");
  });

  it("keeps the figures of a gp 0 row that has points", () => {
    const out = cells(gameRow({ pts_ppr: 6.2, pts_active: 6.2 }));
    expect(out[2]).toBe("MIA");
    expect(out[columns - 3]).toBe("6.2");
  });
});

describe("GameLogTable headers", () => {
  it("puts each full name on its own column", () => {
    const html = renderToStaticMarkup(
      <GameLogTable position="WR" season={2026} rows={[]} pending={[]} scoringLabel="PPR" scheduleFailed={false} teamNotes={[]} />,
    );
    const headers = [...html.matchAll(/<th [^>]*aria-label="([^"]+)"[^>]*>([^<]*)<\/th>/g)];
    expect(headers.map((m) => [m[2], m[1]])).toEqual([
      ["Wk", "Week"],
      ["Opp", "Opponent"],
      ["Tgt", "Targets"],
      ["Rec", "Receptions"],
      ["Rec Yd", "Receiving yards"],
      ["Rec TD", "Receiving touchdowns"],
      ["Rush Yd", "Rushing yards"],
      ["Snap%", "Share of team snaps"],
      ["Proj", "Projected points"],
      ["+/-", "Points above or below projection"],
    ]);
  });

  it("names every stat column at every position", () => {
    const names: Record<string, string> = {
      "Cmp/Att": "Completions and attempts",
      "Pass Yd": "Passing yards",
      "Pass TD": "Passing touchdowns",
      INT: "Interceptions thrown",
      "Rush Yd": "Rushing yards",
      "Rush TD": "Rushing touchdowns",
      Car: "Carries",
      Tgt: "Targets",
      Rec: "Receptions",
      "Rec Yd": "Receiving yards",
      "Rec TD": "Receiving touchdowns",
    };
    for (const position of ["QB", "RB", "WR", "TE", "K"]) {
      for (const col of statColumns(position)) expect(col.name).toBe(names[col.label]);
    }
  });
});

describe("GameLogTable kickers and team defenses", () => {
  it.each(["K", "DEF"])("shows no rushing or receiving columns for %s", (position) => {
    expect(statColumns(position)).toEqual([]);
    expect(comparisonStats(position)).toEqual([]);
    const html = renderToStaticMarkup(
      <GameLogTable
        position={position}
        season={2026}
        rows={[gameRow({ gp: 1, pts_ppr: 9, pts_active: 9 })]}
        pending={[{ week: 10, opponent: "GB", team: "DET", kickoffAt: null, isBye: false }]}
        scoringLabel="PPR"
        scheduleFailed={false}
        teamNotes={[]}
      />,
    );
    expect(html).not.toMatch(/Rush|Rec/);
    // Wk, Team, Opp, Snap%, points, Proj and +/-, in the head and in both rows.
    expect(html.match(/<th scope="col"/g)).toHaveLength(7);
    for (const row of html.slice(html.indexOf("<tbody")).split("</tr>").slice(0, 2)) {
      expect(row.match(/<t[hd][ >]/g)).toHaveLength(7);
    }
  });

  it("offers no per-stat comparison where there are no stat columns", () => {
    const render = (position: string) =>
      renderToStaticMarkup(
        <WeeklyStats
          position={position}
          rowsBySeason={{ 2026: [gameRow({ gp: 1 })] }}
          seasons={[2026]}
          scoringLabel="PPR"
          teamNotesBySeason={{}}
          scheduleFailedSeason={null}
        />,
      );
    expect(render("K")).not.toContain("Vs projection");
    expect(render("K")).not.toContain("The small number under each stat");
    expect(render("WR")).toContain("Vs projection");
  });
});
