import { describe, expect, it } from "vitest";
import { DEFAULT_FAAB_SETTINGS } from "@/lib/faab/default-settings";
import { figureColumns, formatColumnsFor } from "./dataset-read";
import {
  buildAllDatasets,
  buildBoxScoreLinesDataset,
  snapPercent,
  buildInjuryTimelineDataset,
  waiverExclusions,
  buildTopScorersDataset,
  buildValueMoversByFormatDataset,
  buildValueMoversDataset,
  buildWaiverTargetsDataset,
  buildWeekStatTilesDataset,
  parseReturnTimeline,
  rankTrendRows,
  type DatasetPlayer,
  type DatasetRelay,
  type FormatTrend,
  type WeekLine,
} from "./datasets";

const AT = "2026-09-15T13:05:00.000Z";

const P = (id: string, name: string, position: string, team = "PHI"): DatasetPlayer => ({
  id,
  name,
  slug: name.toLowerCase().replace(/ /g, "-"),
  position,
  team,
});

const players = new Map<string, DatasetPlayer>([
  ["p1", P("p1", "Alpha Back", "RB")],
  ["p2", P("p2", "Bravo Wide", "WR")],
  ["p3", P("p3", "Charlie Pass", "QB")],
  ["p4", P("p4", "Delta End", "TE")],
  ["p5", P("p5", "Echo Kick", "K")],
  ["p6", P("p6", "Foxtrot Deep", "WR")],
]);

function trend(formatSlug: string, rows: Array<[string, number, number | null]>): FormatTrend {
  return {
    formatSlug,
    formatDisplay: formatSlug === "dynasty-ppr-sflex" ? "Dynasty Superflex PPR" : "Redraft PPR (1QB)",
    sourceSlug: "ktc",
    sourceDisplay: "KeepTradeCut",
    rows: rankTrendRows(rows.map(([player_id, current_value, change_7d]) => ({ player_id, current_value, change_7d, change_30d: null }))),
  };
}

const dynasty = trend("dynasty-ppr-sflex", [
  ["p1", 9000, 400],
  ["p2", 8000, -600],
  ["p3", 7000, 50],
  ["p4", 3000, null],
  ["p6", 1000, 900],
]);

const line = (player_id: string, pts: number, extra: Partial<WeekLine> = {}): WeekLine => ({
  player_id,
  opponent: "DAL",
  pts_ppr: pts,
  pts_half_ppr: pts - 1,
  pts_std: pts - 2,
  pass_att: 0,
  pass_cmp: 0,
  pass_yd: 0,
  pass_td: 0,
  pass_int: 0,
  rush_att: 0,
  rush_yd: 0,
  rush_td: 0,
  rec_tgt: null,
  rec: 0,
  rec_yd: 0,
  rec_td: 0,
  fum_lost: 0,
  snap_pct: null,
  ...extra,
});

const relay = (id: string, over: Partial<DatasetRelay>): DatasetRelay => ({
  id,
  slug: `relay-${id}`,
  kind: "injury",
  headline: "Something happened to a player this week",
  availability: null,
  timeline: null,
  source_posted_at: "2026-09-10T12:00:00.000Z",
  players: [],
  teams: [],
  ...over,
  // As the bundle derives it: the flagged primaries, else the only player.
  subject_player_ids: over.subject_player_ids ?? (over.players?.length === 1 ? over.players : []),
});

describe("rankTrendRows", () => {
  it("ranks by current value, highest first", () => {
    expect(dynasty.rows.map((r) => [r.player_id, r.rank_in_format])).toEqual([
      ["p1", 1],
      ["p2", 2],
      ["p3", 3],
      ["p4", 4],
      ["p6", 5],
    ]);
  });
});

describe("value movers", () => {
  it("lists risers by change_7d and skips players with no change or no index entry", () => {
    const d = buildValueMoversDataset("up", dynasty, players, AT);
    expect(d.id).toBe("value_movers_up");
    expect(d.kind).toBe("value_movers_up");
    expect(d.rows.map((r) => r.player_id)).toEqual(["p6", "p1", "p3"]);
    expect(d.rows[0]).toMatchObject({ name: "Foxtrot Deep", current: 1000, change_7d: 900, rank_in_format: 5 });
    // The chart reads `current` and `change_7d` (dataset-read.ts header).
    expect(d.columns).toEqual(["player_id", "name", "slug", "position", "team", "current", "change_7d", "change_30d", "rank_in_format"]);
    expect(d.source_note).toContain("KeepTradeCut");
    expect(d.computed_at).toBe(AT);
  });

  it("lists fallers most negative first", () => {
    const d = buildValueMoversDataset("down", dynasty, players, AT);
    expect(d.rows.map((r) => r.player_id)).toEqual(["p2"]);
  });

  it("honors the limit", () => {
    expect(buildValueMoversDataset("up", dynasty, players, AT, 1).rows).toHaveLength(1);
  });

  it("puts both formats side by side under prefixed columns", () => {
    const redraft = trend("redraft-ppr-std", [
      ["p1", 5000, -100],
      ["p6", 200, 150],
    ]);
    const d = buildValueMoversByFormatDataset([dynasty, redraft], players, AT);
    // "{format_slug}.{figure}", which formatColumnsFor in dataset-read.ts splits on.
    expect(d.columns).toEqual([
      "player_id",
      "name",
      "slug",
      "position",
      "team",
      "dynasty-ppr-sflex.current",
      "dynasty-ppr-sflex.change_7d",
      "dynasty-ppr-sflex.rank_in_format",
      "redraft-ppr-std.current",
      "redraft-ppr-std.change_7d",
      "redraft-ppr-std.rank_in_format",
    ]);
    const p6 = d.rows.find((r) => r.player_id === "p6")!;
    expect(p6).toMatchObject({ "dynasty-ppr-sflex.change_7d": 900, "redraft-ppr-std.change_7d": 150, "redraft-ppr-std.rank_in_format": 2 });
    const p3 = d.rows.find((r) => r.player_id === "p3")!;
    expect(p3["redraft-ppr-std.current"]).toBeNull();
    expect(d.rows[0].player_id).toBe("p6");
    expect(formatColumnsFor(d.columns, "redraft-ppr-std").map((c) => c.figure)).toEqual(["current", "change_7d", "rank_in_format"]);
  });
});

describe("top scorers and box score lines", () => {
  const lines = [line("p1", 20.25), line("p2", 31.4, { rec_tgt: 12, rec: 9 }), line("p3", 18), line("p6", 8.1)];

  it("filters to one position and ranks by PPR points", () => {
    const d = buildTopScorersDataset("WR", lines, players, 2, AT);
    expect(d.id).toBe("top_scorers_wr");
    expect(d.kind).toBe("top_scorers");
    expect(d.rows.map((r) => r.player_id)).toEqual(["p2", "p6"]);
    expect(d.rows[0]).toMatchObject({ rank: 1, pts_ppr: 31.4, rec_tgt: 12, week: 2, opponent: "DAL" });
    expect(d.rows[1].rank).toBe(2);
    expect(d.title).toContain("week 2");
    // The table prints rank and the stat columns; week is context, not a figure.
    expect(d.columns.slice(0, 7)).toEqual(["rank", "player_id", "name", "slug", "position", "team", "week"]);
    expect(figureColumns(d.columns).slice(0, 3)).toEqual(["rank", "opponent", "pts_ppr"]);
    expect(figureColumns(d.columns)).not.toContain("week");
  });

  it("rounds points to one decimal", () => {
    const d = buildTopScorersDataset("RB", lines, players, 2, AT);
    expect(d.rows[0].pts_ppr).toBe(20.3);
  });

  it("snap shares read as whole percentages under the % headers (review item 34)", () => {
    expect(snapPercent(0.93)).toBe(93);
    expect(snapPercent(1)).toBe(100);
    expect(snapPercent(0.045)).toBe(5);
    expect(snapPercent(null)).toBeNull();
    expect(snapPercent(undefined)).toBeNull();
    const d = buildBoxScoreLinesDataset(["p1"], [line("p1", 0, { snap_pct: 0.71 })], players, 2, AT);
    expect(d.rows[0]?.snap_pct).toBe(71);
  });

  it("box score lines keep only bundle players who have a line", () => {
    const d = buildBoxScoreLinesDataset(["p1", "p4", "p2"], lines, players, 2, AT);
    expect(d.rows.map((r) => r.player_id)).toEqual(["p2", "p1"]);
  });

  it("box score lines give a defender his defensive line and no offensive column (plan IDP-213)", () => {
    const withLb = new Map(players);
    withLb.set("lb", P("lb", "Golf Backer", "LB"));
    const lbLine = line("lb", 0, {
      idp_tkl: 15,
      idp_tkl_solo: 8,
      idp_tkl_ast: 7,
      idp_tkl_loss: 3,
      idp_qb_hit: 2,
      idp_fum_rec: 1,
      idp_def_td: 1,
      def_snap_pct: 0.93,
    });
    const d = buildBoxScoreLinesDataset(["p1", "lb"], [...lines, lbLine], withLb, 2, AT);
    const lbRow = d.rows.find((r) => r.player_id === "lb")!;
    expect(lbRow.pts_idp123).toBe(40);
    expect(lbRow.idp_tkl).toBe(15);
    expect(lbRow).not.toHaveProperty("rec_yd");
    expect(lbRow).not.toHaveProperty("pts_ppr");
    // A 0 to 1 fraction in the table, a whole percentage under "Defensive snap %".
    expect(lbRow.def_snap_pct).toBe(93);
    expect(d.columns).toContain("pts_idp123");
    expect(d.source_note).toContain("Sleeper's default IDP scoring");
    // Reader-facing: no column names.
    expect(d.source_note).not.toContain("pts_idp123");
    // The source note no longer claims a missing row means no stat.
    expect(d.source_note).not.toContain("did not record a stat");
  });

  it("an offense-only table carries no IDP column", () => {
    const d = buildBoxScoreLinesDataset(["p1", "p2"], lines, players, 2, AT);
    expect(d.columns.some((c) => c.startsWith("idp_") || c === "pts_idp123")).toBe(false);
  });
});

describe("parseReturnTimeline", () => {
  it("reads a range of weeks from the current week, later bound expected", () => {
    expect(parseReturnTimeline("4 to 6 weeks", 2)).toMatchObject({
      timeline_class: "weeks",
      weeks_min: 4,
      weeks_max: 6,
      earliest_return_week: 6,
      expected_return_week: 8,
      season_ending: false,
      no_timeline: false,
    });
    expect(parseReturnTimeline("four-to-six weeks", 2).expected_return_week).toBe(8);
    expect(parseReturnTimeline("Expected to miss 2 or 3 games", 5)).toMatchObject({ weeks_min: 2, weeks_max: 3, expected_return_week: 8 });
  });

  it("reads a named week", () => {
    expect(parseReturnTimeline("expected to return in Week 8", 3)).toMatchObject({ timeline_class: "week", expected_return_week: 8, earliest_return_week: 8 });
  });

  it("says nothing about a return for wording that denies, doubts or only mentions a week", () => {
    for (const text of [
      "out for week 14",
      "will miss week 14",
      "ruled out for Week 14",
      "sidelined in wk 14",
      "won't play in week 14",
      "out through week 14",
      "will miss weeks 14 and 15",
      "injured in the season opener and didn't play in Week 2",
      "Since Week 6",
      "after Week 12 vs Packers",
      "ruled out of Week 14",
      "out at least through week 14",
      "out through at least week 14",
      "not expected to play in week 14",
      "did not play in week 14",
      "won\u2019t play in week 14",
      "out weeks 14, 15 and 16",
      "injured in Week 5",
      "hurt his back in week 5",
      "will miss week 14, back in week 15",
      "ruled out week 14 and expected to return in week 15",
      "will miss the next game, back in week 15",
      "won't return in week 14",
      "not expected to return in week 15",
      "isn't expected to play in week 15",
      "unlikely to play in week 15",
      "won't suit up in week 15",
      "will not be available for week 15",
      "ruled out for Sunday's Week 15 game",
      "doubtful for week 15",
      "a week 15 return is unlikely",
      "not expected to practice and play in week 15",
      "injured on a kick return in week 14",
      "will not return until week 16",
      "Week 16 return ruled out",
      "hardly expected to play in Week 16",
      "questionable to return in Week 16",
      "no earlier than Week 17",
      "not ruled out for a Week 17 return",
      "expected to miss Week 15 but should be ready for Week 16",
      "hopes to play Week 17 against Dallas",
      "out 2 weeks, could return in Week 17",
      "no chance to return in Week 16",
      "return in Week 16 is in doubt",
      "will be held out of Week 16",
      "could miss Week 16",
      "has not been cleared to return for Week 16",
      "back injury will keep him out in Week 16",
      "left Week 15 with a back injury",
      "his return in Week 16 looks doubtful",
      "returned to practice in Week 15",
      "will return in Week 16 if the swelling goes down",
      "Week 16 return is off the table",
      "day-to-day, but a Week 16 return is uncertain",
      "may be back in Week 16",
      "was back in Week 9 before this injury",
    ]) {
      const out = parseReturnTimeline(text, 14);
      expect({ text, back: out.expected_return_week, earliest: out.earliest_return_week }).toEqual({ text, back: null, earliest: null });
    }
  });

  it("reads a return week from clearly positive wording", () => {
    const cases: Array<[string, number]> = [
      ["out until week 16", 16],
      ["ruled out until week 16", 16],
      ["return in week 16", 16],
      ["Week 16", 16],
      ["could not say more. Back in Week 16.", 16],
      ["on track to return for Week 17", 17],
      ["will be activated ahead of Week 17", 17],
      ["aiming to be back by Week 16", 16],
      ["sidelined until at least Week 17", 17],
      ["cleared to play in Week 16", 16],
      ["targeting a week 16 return", 16],
      ["expected back in Week 16", 16],
      ["set to return to action in Week 17", 17],
      ["should return in Week 16 vs. the Jets", 16],
      ["will be available for Week 15", 15],
      ["slated to play in Week 16", 16],
    ];
    for (const [text, week] of cases) {
      expect({ text, back: parseReturnTimeline(text, 14).expected_return_week }).toEqual({ text, back: week });
    }
    expect(parseReturnTimeline("Week 2", 1).expected_return_week).toBe(2);
    expect(parseReturnTimeline("expected to play in week 2", 1).expected_return_week).toBe(2);
    expect(parseReturnTimeline("returns week 2", 2).expected_return_week).toBe(2);
    expect(parseReturnTimeline("back in week 5", 5).expected_return_week).toBe(5);
  });

  it("still reads a length of time beside a missed week, and not time already missed", () => {
    expect(parseReturnTimeline("out for week 6, expected to miss 2 to 3 weeks", 6)).toMatchObject({ timeline_class: "weeks", expected_return_week: 9 });
    for (const text of ["missed 3 games since week 11", "has missed the last four games"]) {
      expect(parseReturnTimeline(text, 14).expected_return_week).toBeNull();
    }
  });

  it("reads season-ending phrases", () => {
    for (const text of ["season-ending ACL tear", "out for the season", "will miss the rest of the year", "torn Achilles"]) {
      expect(parseReturnTimeline(text, 4)).toMatchObject({ timeline_class: "season_ending", season_ending: true, expected_return_week: null, no_timeline: false });
    }
  });

  it("reads day to day as back next week and week to week as no week", () => {
    expect(parseReturnTimeline("day-to-day", 6)).toMatchObject({ timeline_class: "day_to_day", expected_return_week: 7 });
    expect(parseReturnTimeline("week to week", 6)).toMatchObject({ timeline_class: "week_to_week", expected_return_week: null, no_timeline: false });
  });

  it("counts months as four weeks and rounds days up", () => {
    expect(parseReturnTimeline("about 2 months", 1)).toMatchObject({ weeks_min: 8, weeks_max: 8, expected_return_week: 9 });
    expect(parseReturnTimeline("10 days", 1)).toMatchObject({ weeks_min: 2, expected_return_week: 3 });
  });

  it("flags no timeline and does not invent one from vague words", () => {
    expect(parseReturnTimeline(null, 3)).toMatchObject({ timeline_class: "none", no_timeline: true, expected_return_week: null });
    expect(parseReturnTimeline("  ", 3).no_timeline).toBe(true);
    expect(parseReturnTimeline("multiple weeks", 3)).toMatchObject({ timeline_class: "indefinite", expected_return_week: null, no_timeline: false });
    expect(parseReturnTimeline("a few weeks", 3).expected_return_week).toBeNull();
    expect(parseReturnTimeline("indefinitely", 3).timeline_class).toBe("indefinite");
  });

  it("marks a return past week 18 as season ending, and caps the later bound", () => {
    expect(parseReturnTimeline("6 weeks", 15)).toMatchObject({ season_ending: true, earliest_return_week: null, expected_return_week: null });
    expect(parseReturnTimeline("2 to 5 weeks", 15)).toMatchObject({ season_ending: false, earliest_return_week: 17, expected_return_week: 18 });
  });

  it("carries the week count but no week off-season", () => {
    expect(parseReturnTimeline("6 weeks", null)).toMatchObject({ weeks_min: 6, earliest_return_week: null, expected_return_week: null });
  });
});

describe("injury timeline", () => {
  const relays: DatasetRelay[] = [
    relay("r1", { availability: "out", timeline: "4 to 6 weeks", players: ["p1"], source_posted_at: "2026-09-09T12:00:00.000Z" }),
    relay("r2", { availability: "ir", timeline: null, players: ["p2"] }),
    relay("r3", { availability: "doubtful", timeline: "day to day", players: ["p3"], source_posted_at: "2026-09-10T12:00:00.000Z" }),
    // A later report clears p3.
    relay("r4", { availability: "active", timeline: null, players: ["p3"], source_posted_at: "2026-09-12T12:00:00.000Z" }),
    relay("r5", { kind: "transaction", availability: "signed", players: ["p6"] }),
    relay("r6", { availability: "questionable", players: ["p4"] }),
  ];

  it("keeps out, ir, pup and doubtful by the newest report per player", () => {
    const d = buildInjuryTimelineDataset(relays, players, 2, AT);
    expect(d.kind).toBe("injury_timeline");
    expect(d.rows.map((r) => r.player_id)).toEqual(["p1", "p2"]);
    expect(d.rows[0]).toMatchObject({ availability: "out", expected_return_week: 8, earliest_return_week: 6, no_timeline: "no", relay_slug: "relay-r1" });
    expect(d.rows[1]).toMatchObject({ availability: "ir", expected_return_week: null, no_timeline: "yes", timeline_class: "none" });
  });

  it("names the Super Bowl in the footnote in place of week 22", () => {
    const d = buildInjuryTimelineDataset(relays, players, 22, AT);
    expect(d.source_note).toContain("counted from the Super Bowl;");
    expect(d.source_note).not.toContain("week 22");
    expect(buildInjuryTimelineDataset(relays, players, 21, AT).source_note).toContain("counted from week 21;");
  });

  it("does no week arithmetic off-season", () => {
    const d = buildInjuryTimelineDataset(relays, players, null, AT);
    expect(d.rows[0]).toMatchObject({ weeks_max: 6, expected_return_week: null });
    expect(d.source_note).toContain("off-season");
  });

  it("gives a Relay's status to its subjects only", () => {
    const d = buildInjuryTimelineDataset(
      [
        // "p1 had surgery; p2's role expected to grow": p2 is not out.
        relay("s1", { availability: "out", timeline: "a game or two", players: ["p2", "p1"], subject_player_ids: ["p1"] }),
        // "p3 off the injury report; p4 ruled out": the active status is p3's,
        // and it must not clear p4's own earlier report.
        relay("s2", { availability: "out", timeline: "3 weeks", players: ["p4"], source_posted_at: "2026-09-09T12:00:00.000Z" }),
        relay("s3", { availability: "active", players: ["p3", "p4"], subject_player_ids: ["p3"], source_posted_at: "2026-09-11T12:00:00.000Z" }),
        // Several players and no flagged subject: nobody inherits the status.
        relay("s4", { availability: "out", players: ["p5", "p6"], subject_player_ids: [] }),
      ],
      players,
      2,
      AT,
    );
    expect(d.rows.map((r) => r.player_id).sort()).toEqual(["p1", "p4"]);
  });

  it("gives a group report's status to every subject in it", () => {
    const d = buildInjuryTimelineDataset(
      [relay("g1", { availability: "out", players: ["p1", "p2", "p3"], subject_player_ids: ["p1", "p2"] })],
      players,
      2,
      AT,
    );
    expect(d.rows.map((r) => r.player_id).sort()).toEqual(["p1", "p2"]);
  });
});

describe("waiver targets", () => {
  it("takes risers outside the default starter demand, skips the injured, and prices a bid band", () => {
    const rows: Array<[string, number, number | null]> = [];
    // 120 filler players above the target, so the demand line (108) is real.
    for (let i = 0; i < 120; i += 1) rows.push([`f${i}`, 9000 - i * 10, 0]);
    rows.push(["p6", 500, 300]); // riser, rank 122 (120 fillers plus p1 above him)
    rows.push(["p4", 400, 250]); // riser, but injured
    rows.push(["p1", 8999, 900]); // riser, but inside the starter demand (rank 2)
    const redraft = trend("redraft-ppr-std", rows);
    const d = buildWaiverTargetsDataset({
      redraft,
      dynasty,
      players,
      injuredPlayerIds: new Set(["p4"]),
      faabSettings: DEFAULT_FAAB_SETTINGS,
      computedAt: AT,
    });
    expect(d.kind).toBe("waiver_targets");
    expect(d.rows.map((r) => r.player_id)).toEqual(["p6"]);
    const r = d.rows[0];
    expect(r).toMatchObject({ redraft_change_7d: 300, redraft_rank: 122, dynasty_change_7d: 900, dynasty_rank: 5 });
    expect(typeof r.bid_low).toBe("number");
    expect(typeof r.bid_high).toBe("number");
    expect(Number(r.bid_low)).toBeLessThanOrEqual(Number(r.bid_high));
    expect(d.columns.slice(5, 9)).toEqual(["bid_low", "bid_high", "bid_tier", "bid_aggression"]);
    // No add-rate data is read, so no add_rate column is claimed.
    expect(d.columns).not.toContain("add_rate");
    expect(d.source_note).toContain("not a league-specific figure");
    expect(d.source_note).toContain("KeepTradeCut");
  });
});

describe("week stat tiles", () => {
  const relays: DatasetRelay[] = [
    relay("r1", { kind: "injury", availability: "out", players: ["p1"], teams: ["PHI"] }),
    relay("r2", { kind: "injury", availability: "ir", players: ["p2"], teams: ["PHI"] }),
    relay("r3", { kind: "injury", availability: "questionable", players: ["p3"], teams: ["DAL"] }),
    relay("r4", { kind: "transaction", availability: "signed", players: ["p6"], teams: ["DAL"] }),
    relay("r5", { kind: "contract", availability: "none", players: ["p4"], teams: ["NYG"] }),
    relay("r6", { kind: "depth_chart", availability: null, players: [], teams: ["PHI"] }),
  ];
  const lines = [line("p1", 20), line("p2", 31.4)];

  it("in season: six tiles with the top riser and the top scorer as one string each", () => {
    const d = buildWeekStatTilesDataset({ relays, inSeason: true, dynasty, players, lines, week: 2, computedAt: AT });
    expect(d.kind).toBe("week_stat_tiles");
    expect(d.rows).toHaveLength(6);
    expect(d.rows.map((r) => r.value)).toEqual(["6", "3", "2", "2", "Foxtrot Deep, +900", "Bravo Wide, 31.4"]);
    expect(d.rows[4].label).toContain("Dynasty Superflex PPR");
    expect(d.rows[5].label).toBe("Top PPR scorer, week 2");
  });

  it("counts a ruled-out Relay against its subjects only", () => {
    const d = buildWeekStatTilesDataset({
      relays: [relay("t1", { availability: "out", players: ["p1", "p2"], subject_player_ids: ["p1"] })],
      inSeason: true,
      dynasty,
      players,
      lines,
      week: 2,
      computedAt: AT,
    });
    expect(d.rows.find((r) => r.id === "ruled_out")?.value).toBe("1");
  });

  it("off-season: the last two are the top faller and the most-mentioned team", () => {
    const d = buildWeekStatTilesDataset({ relays, inSeason: false, dynasty, players, lines: null, week: null, computedAt: AT });
    expect(d.rows).toHaveLength(6);
    expect(d.rows[4]).toMatchObject({ id: "top_faller", value: "Bravo Wide, -600" });
    expect(d.rows[5]).toMatchObject({ id: "most_mentioned_team", value: "PHI, 3 reports" });
  });

  it("says no data rather than inventing a figure", () => {
    const d = buildWeekStatTilesDataset({ relays: [], inSeason: true, dynasty: null, players, lines: [], week: 1, computedAt: AT });
    expect(d.rows[4].value).toBe("no data");
    expect(d.rows[5].value).toBe("no data");
  });
});

describe("buildAllDatasets", () => {
  it("ships every kind in season, one top_scorers dataset per position", () => {
    const redraft = trend("redraft-ppr-std", [
      ["p1", 5000, -100],
      ["p6", 200, 150],
    ]);
    const out = buildAllDatasets({
      relays: [relay("r1", { availability: "out", timeline: "3 weeks", players: ["p1"] })],
      players,
      bundlePlayerIds: ["p1"],
      trends: [dynasty, redraft],
      dynasty,
      redraft,
      lines: [line("p1", 12), line("p3", 22)],
      week: 2,
      inSeason: true,
      faabSettings: DEFAULT_FAAB_SETTINGS,
      computedAt: AT,
    });
    const ids = Object.keys(out).sort();
    expect(ids).toEqual(
      [
        "box_score_lines",
        "injury_timeline",
        "top_scorers_def",
        "top_scorers_k",
        "top_scorers_qb",
        "top_scorers_rb",
        "top_scorers_te",
        "top_scorers_wr",
        "value_movers_by_format",
        "value_movers_down",
        "value_movers_up",
        "waiver_targets",
        "week_stat_tiles",
      ].sort(),
    );
    for (const d of Object.values(out)) {
      expect(d.computed_at).toBe(AT);
      expect(d.source_note.length).toBeGreaterThan(10);
    }
    // The injured player is not a waiver target even though he is a riser.
    expect(out.waiver_targets.rows.map((r) => r.player_id)).not.toContain("p1");
  });

  it("off-season: no scoreboard datasets", () => {
    const out = buildAllDatasets({
      relays: [],
      players,
      bundlePlayerIds: [],
      trends: [dynasty],
      dynasty,
      redraft: null,
      lines: null,
      week: null,
      inSeason: false,
      faabSettings: DEFAULT_FAAB_SETTINGS,
      computedAt: AT,
    });
    expect(Object.keys(out).sort()).toEqual(["injury_timeline", "value_movers_by_format", "value_movers_down", "value_movers_up", "week_stat_tiles"]);
  });
});

describe("status badges in the weekly Brief", () => {
  const at = (day: number) => `2026-09-${String(day).padStart(2, "0")}T12:00:00.000Z`;
  const report = (id: string, availability: string, player: string, day: number, extra: Partial<DatasetRelay> = {}) =>
    relay(id, { kind: "injury", availability, players: [player], source_posted_at: at(day), headline: `Headline ${id}`, ...extra });
  const timeline = (relays: DatasetRelay[]) => buildInjuryTimelineDataset(relays, players, 2, "now");
  const listed = (relays: DatasetRelay[]) => timeline(relays).rows.map((r) => [r.player_id, r.availability, r.later_report]);

  it("neither lists nor clears on a practice report, and names it beside the row", () => {
    expect(listed([report("a", "practice_dnp", "p1", 9)])).toEqual([]);
    expect(listed([report("a", "out", "p1", 9), report("b", "practice_limited", "p1", 10)])).toEqual([["p1", "out", "Headline b"]]);
    expect(listed([report("a", "out", "p1", 9), report("b", "none", "p1", 10)])).toEqual([["p1", "out", "Headline b"]]);
  });

  it("clears out on a full practice or a later activation, and keeps a reserve list or a lost season", () => {
    expect(listed([report("a", "out", "p1", 9), report("b", "practice_full", "p1", 10)])).toEqual([]);
    expect(listed([report("a", "sidelined", "p1", 9), report("b", "activated", "p1", 10)])).toEqual([]);
    for (const kept of ["ir", "pup", "out_season", "return_designated"]) {
      expect(listed([report("a", kept, "p1", 9), report("b", "practice_full", "p1", 10)])).toEqual([["p1", kept, "Headline b"]]);
    }
  });

  it("marks a lost season as season ending, with no return week", () => {
    const [row] = timeline([report("a", "out_season", "p1", 9)]).rows;
    expect(row).toMatchObject({ season_ending: "yes", no_timeline: "no", expected_return_week: null });
  });

  it("keeps an injured player out of the waiver targets until a report clears him", () => {
    const relays = [
      report("a", "none", "p1", 9),
      report("b", "none", "p2", 9),
      report("c", "active", "p2", 10),
      report("d", "questionable", "p3", 9),
      report("e", "out", "p4", 9),
      report("f", "practice_full", "p5", 8),
      report("g", "practice_dnp", "p5", 9),
    ];
    expect([...waiverExclusions(relays, timeline(relays))].sort()).toEqual(["p1", "p3", "p4", "p5"]);
  });
});
