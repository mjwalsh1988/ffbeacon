import { describe, expect, it } from "vitest";
import { aggregateIdpSeasons, type IdpWeekRow } from "./seasons";

function week(partial: Partial<IdpWeekRow>): IdpWeekRow {
  return {
    playerId: "p1",
    season: 2025,
    seasonType: "regular",
    week: 1,
    team: "DET",
    gp: 1,
    position: "LB",
    eligiblePositions: ["LB"],
    defSnapPct: null,
    ...partial,
  };
}

describe("aggregateIdpSeasons (IDP-117)", () => {
  it("sums a season from three weeks and counts real-role games", () => {
    const out = aggregateIdpSeasons([
      week({ def_snp: 60, defSnapPct: 0.9, idp_tkl: 10, idp_tkl_solo: 6, idp_sack: 1 }),
      week({ def_snp: 15, defSnapPct: 0.2, idp_tkl: 2, idp_tkl_solo: 2 }),
      week({ def_snp: 55, defSnapPct: 0.85, idp_tkl: 8, idp_tkl_solo: 5, idp_int: 1 }),
    ]);
    expect(out).toHaveLength(1);
    const row = out[0];
    expect(row.games).toBe(3);
    expect(row.games_20_snaps).toBe(2);
    expect(row.idp_tkl).toBe(20);
    expect(row.idp_tkl_solo).toBe(13);
    expect(row.idp_sack).toBe(1);
    expect(row.idp_int).toBe(1);
    expect(row.idp_ff).toBeNull();
    expect(row.def_snp).toBe(130);
    expect(row.avg_def_snap_pct).toBeCloseTo(0.65, 4);
  });

  it("ignores weeks with no snap recorded and anyone who is not a defender", () => {
    const out = aggregateIdpSeasons([
      week({ def_snp: null, idp_tkl: 1 }),
      // A teammate has a count, so the feed reached this game.
      week({ playerId: "mate", position: "DB", def_snp: null }),
      week({ playerId: "mate2", position: "DB", def_snp: 50 }),
      week({ playerId: "wr", position: "WR", def_snp: 3, idp_tkl: 1 }),
    ]);
    expect(out.map((r) => r.player_id)).toEqual(["mate2"]);
  });

  it("counts a played week with an IDP stat when his whole team game has no snap counts", () => {
    const out = aggregateIdpSeasons([
      week({ week: 17, def_snp: 60, defSnapPct: 0.9, idp_tkl: 4 }),
      week({ week: 18, def_snp: null, idp_sack: 1 }),
      // Same week, another team that did get counts: no effect on DET.
      week({ week: 18, playerId: "p2", team: "SF", def_snp: 40 }),
    ]);
    const row = out.find((r) => r.player_id === "p1");
    expect(row?.games).toBe(2);
    expect(row?.games_20_snaps).toBe(1);
    expect(row?.idp_sack).toBe(1);
    expect(row?.def_snp).toBe(60);
    expect(row?.avg_def_snap_pct).toBeCloseTo(0.9, 4);
  });

  it("does not count an inactive row, a row with no IDP stat or a row with no team", () => {
    const out = aggregateIdpSeasons([
      week({ week: 18, def_snp: null, gp: 0, idp_tkl: 1 }),
      week({ week: 18, def_snp: null }),
      week({ week: 18, def_snp: null, team: null, idp_tkl: 1 }),
    ]);
    expect(out).toEqual([]);
  });

  it("does not count the cancelled 2022 week 17 Bills at Bengals game", () => {
    const out = aggregateIdpSeasons([
      week({ season: 2022, week: 17, team: "BUF", def_snp: null, idp_tkl: 1 }),
      week({ season: 2022, week: 17, team: "CIN", playerId: "p2", def_snp: null, idp_tkl: 1 }),
      week({ season: 2022, week: 17, team: "KC", playerId: "p3", def_snp: null, idp_tkl: 1 }),
    ]);
    expect(out.map((r) => r.player_id)).toEqual(["p3"]);
  });

  it("keeps season types and players apart, and defaults eligibility to the primary", () => {
    const out = aggregateIdpSeasons([
      week({ def_snp: 40, eligiblePositions: [] }),
      week({ def_snp: 40, seasonType: "post" }),
      week({ playerId: "p2", position: "DL", eligiblePositions: ["DL", "LB"], def_snp: 30 }),
    ]);
    expect(out).toHaveLength(3);
    expect(out.find((r) => r.player_id === "p1" && r.season_type === "regular")?.eligible_positions).toEqual(["LB"]);
    expect(out.find((r) => r.player_id === "p2")?.eligible_positions).toEqual(["DL", "LB"]);
  });
});
