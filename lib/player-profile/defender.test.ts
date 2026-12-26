import { describe, expect, it } from "vitest";
import {
  buildDefenderWeeks,
  idpPartOfScoring,
  lineFromColumns,
  loadReaderIdpLeagues,
  nextProjectedWeek,
} from "./defender";

describe("lineFromColumns", () => {
  it("keeps the typed IDP columns and drops absent ones", () => {
    const line = lineFromColumns({
      idp_tkl_solo: "8",
      idp_tkl_ast: 7,
      idp_sack: null,
      rec_yd: 40,
      def_snp: 60,
    });
    expect(line).toEqual({ idp_tkl_solo: 8, idp_tkl_ast: 7 });
  });
});

describe("buildDefenderWeeks", () => {
  const base = {
    stats: [
      { week: 1, opponent: "DAL", snaps: 60, teamSnaps: 64, snapPct: 0.94, line: { idp_tkl_solo: 5 } },
      { week: 2, opponent: "NYG", snaps: null, teamSnaps: null, snapPct: null, line: {} as Record<string, number> },
    ],
    projections: [
      { week: 4, opponent: "PHI", line: { idp_tkl_solo: 4.2 } },
      { week: 5, opponent: "WAS", line: { idp_tkl_solo: 4.0 } },
    ],
    teamWeeks: new Map<number, string | null>([
      [1, "DAL"],
      [2, "NYG"],
      [3, "SEA"],
      [4, "PHI"],
      [5, "WAS"],
      [7, "SF"],
    ]),
    slateWeeks: new Set([1, 2, 3, 4, 5, 6, 7]),
    lastPlayedWeek: 3,
    maxWeek: 8,
  };

  it("labels every week honestly", () => {
    const weeks = buildDefenderWeeks(base);
    expect(weeks.map((w) => w.status)).toEqual([
      "played", // a stat row with snaps
      "special", // a stat row with no defensive snap
      "missed", // played league-wide, no row for him
      "upcoming",
      "upcoming",
      "bye", // inside the slate, team absent, no projection
      "upcoming", // week 7: team plays, not projected yet
      "upcoming", // week 8: past the slate's reach, never a bye
    ]);
  });

  it("reads an inactive row (no gp, no snaps) as did not play, not special teams", () => {
    const weeks = buildDefenderWeeks({
      ...base,
      stats: [
        { week: 1, opponent: "DAL", snaps: null, teamSnaps: 64, snapPct: null, line: {}, gamesPlayed: 0 },
        { week: 2, opponent: "NYG", snaps: null, teamSnaps: 60, snapPct: null, line: {}, gamesPlayed: 1 },
      ],
    });
    expect(weeks[0].status).toBe("missed");
    expect(weeks[1].status).toBe("special");
  });

  it("reads a week as played when the whole team game has no snap counts", () => {
    const row = { opponent: "DAL", snaps: null, teamSnaps: null, snapPct: null, line: { idp_sack: 1 } };
    const weeks = buildDefenderWeeks({
      ...base,
      stats: [
        { ...row, week: 1, gamesPlayed: 1, snapCountsMissing: true },
        { ...row, week: 2, gamesPlayed: 0, snapCountsMissing: true },
      ],
    });
    expect(weeks[0].status).toBe("played");
    expect(weeks[1].status).toBe("missed");
  });

  it("says no snap count, not special teams, when the game has no counts and he has no IDP stat", () => {
    const row = { opponent: "DAL", snaps: null, teamSnaps: null, snapPct: null, line: {}, gamesPlayed: 1 };
    const weeks = buildDefenderWeeks({
      ...base,
      stats: [
        { ...row, week: 1, snapCountsMissing: true },
        { ...row, week: 2, snapCountsUnknown: true },
      ],
    });
    expect(weeks[0].status).toBe("nocount");
    expect(weeks[1].status).toBe("unavailable");
  });

  it("carries the opponent from the stat row, then the projection, then the slate", () => {
    const weeks = buildDefenderWeeks(base);
    expect(weeks[0].opponent).toBe("DAL");
    expect(weeks[2].opponent).toBe("SEA");
    expect(weeks[5].opponent).toBeNull();
    expect(weeks[6].opponent).toBe("SF");
  });

  it("finds the next projected week", () => {
    const next = nextProjectedWeek(buildDefenderWeeks(base));
    expect(next?.week).toBe(4);
    expect(next?.projected).toEqual({ idp_tkl_solo: 4.2 });
  });
});

describe("idpPartOfScoring", () => {
  it("keeps nonzero idp rules and the two bonuses, drops offense", () => {
    expect(
      idpPartOfScoring({
        pass_td: 4,
        rec: 1,
        idp_tkl_solo: 1.5,
        idp_tkl: 0,
        bonus_tkl_10p: 2,
        idp_sack: "4",
      }),
    ).toEqual({ idp_tkl_solo: 1.5, bonus_tkl_10p: 2, idp_sack: 4 });
  });
});

/**
 * A fake client that honors eq, in and range the way PostgREST does, with
 * the 1000-row cap, so a read that forgot to page would come back short.
 */
function fakeLeagueClient(tables: Record<string, Array<Record<string, unknown>>>) {
  return {
    from(table: string) {
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let window: [number, number] = [0, 999];
      const builder = {
        select: () => builder,
        eq: (col: string, v: unknown) => {
          filters.push((r) => r[col] === v);
          return builder;
        },
        in: (col: string, vs: unknown[]) => {
          const set = new Set(vs);
          filters.push((r) => set.has(r[col]));
          return builder;
        },
        order: () => builder,
        range: (from: number, to: number) => {
          window = [from, Math.min(to, from + 999)];
          return builder;
        },
        then: (resolve: (v: unknown) => void) => {
          const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          resolve({ data: rows.slice(window[0], window[1] + 1), error: null });
        },
      };
      return builder;
    },
  };
}

describe("loadReaderIdpLeagues", () => {
  it("reads every membership past the 1000-row cap, so this season's IDP league is not dropped", async () => {
    // 1,200 older memberships first, then the one that matters last.
    const leagueUsers: Array<Record<string, unknown>> = [];
    const leagues: Array<Record<string, unknown>> = [];
    for (let i = 0; i < 1200; i++) {
      leagueUsers.push({ id: i, league_id: `old-${i}`, sleeper_user_id: "u1" });
      leagues.push({
        id: `old-${i}`,
        sleeper_league_id: `s-old-${i}`,
        name: `Old ${i}`,
        season: 2024,
        roster_positions: ["QB", "LB"],
        scoring_settings: { idp_tkl_solo: 1 },
      });
    }
    leagueUsers.push({ id: 5000, league_id: "now", sleeper_user_id: "u1" });
    leagues.push({
      id: "now",
      sleeper_league_id: "s-now",
      name: "This season",
      season: 2026,
      roster_positions: ["QB", "IDP_FLEX"],
      scoring_settings: { idp_sack: 4, pass_td: 4 },
    });
    const client = fakeLeagueClient({ league_users: leagueUsers, leagues });
    const out = await loadReaderIdpLeagues(client as never, "u1", 2026);
    expect(out).toEqual([
      { id: "now", sleeperLeagueId: "s-now", name: "This season", scoring: { idp_sack: 4 } },
    ]);
  });
});

describe("buildDefenderWeeks for a player traded mid season", () => {
  const row = { snaps: 50, teamSnaps: 60, snapPct: 0.8, line: { idp_tkl_solo: 3 } };
  const slates = new Map([
    ["CAR", new Map([1, 2, 3, 4].map((w) => [w, `c${w}`]))],
    ["ATL", new Map([1, 2, 3, 4].map((w) => [w, `a${w}`]))],
  ]);
  const weeks = buildDefenderWeeks({
    stats: [
      { ...row, week: 1, team: "CAR", opponent: "XYZ" },
      { ...row, week: 3, team: "ATL", opponent: "a3" },
    ],
    projections: [],
    teamWeeks: slates.get("ATL")!,
    slates,
    currentTeam: "ATL",
    slateWeeks: new Set([1, 2, 3, 4]),
    lastPlayedWeek: 3,
    maxWeek: 4,
  });

  it("keeps played rows and uses the team of each week for the rest", () => {
    expect(weeks.map((w) => [w.team, w.opponent])).toEqual([
      ["CAR", "XYZ"],
      ["CAR", "c2"],
      ["ATL", "a3"],
      ["ATL", "a4"],
    ]);
  });
});

describe("buildDefenderWeeks review cases", () => {
  const row = { snaps: 50, teamSnaps: 60, snapPct: 0.8, line: { idp_tkl_solo: 3 } };
  const all = Array.from({ length: 18 }, (_, i) => i + 1);
  const slate = (bye: number) =>
    new Map<number, string | null>(all.filter((w) => w !== bye).map((w) => [w, `OPP${w}`]));

  // Jeffery Simmons, live 2026 rows: TEN through week 7, CHI from week 8, and a
  // left over TEN projection row (at JAX) in week 10, which is CHI's bye.
  const chi = slate(10);
  const simmons = {
    stats: [1, 2, 3, 4, 5, 6, 7, 8, 9, 11].map((week) => ({
      ...row,
      week,
      team: week < 8 ? "TEN" : "CHI",
      opponent: `OPP${week}`,
    })),
    projections: [
      { week: 9, team: "CHI", opponent: "TB", line: null },
      { week: 10, team: "TEN", opponent: "JAX", line: { idp_tkl_solo: 2 } },
      { week: 11, team: "CHI", opponent: "NO", line: null },
    ],
    teamWeeks: chi,
    slates: new Map([
      ["TEN", slate(9)],
      ["CHI", chi],
    ]),
    currentTeam: "CHI",
    slateWeeks: new Set(all),
    lastPlayedWeek: 15,
  };

  it("shows the new team's bye, not the old team's game", () => {
    const week = buildDefenderWeeks(simmons)[9];
    expect(week).toMatchObject({ team: "CHI", status: "bye", opponent: null, projected: null });
  });

  it("claims no bye for a team whose slate could not be read", () => {
    const weeks = buildDefenderWeeks({
      ...simmons,
      stats: simmons.stats.filter((s) => s.week !== 2),
      slates: new Map([["CHI", chi]]),
      slateUnknown: true,
    });
    expect(weeks[1]).toMatchObject({ team: "TEN", status: "unchecked" });
  });

  it("gives a free agent no game after his last stat row", () => {
    const weeks = buildDefenderWeeks({
      ...simmons,
      currentTeam: null,
      freeAgent: true,
      lastPlayedWeek: 15,
    });
    expect(weeks[11]).toMatchObject({ team: "CHI", status: "missed" });
    for (const week of weeks.slice(14)) {
      expect(week).toMatchObject({ team: null, opponent: null, status: "noteam" });
    }
  });
});
