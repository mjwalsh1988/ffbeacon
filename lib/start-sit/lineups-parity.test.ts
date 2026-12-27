/**
 * Lineups and Who Should I Start quote one gap for one pair of players.
 *
 * The same stored projection rows, accuracy, defense splits and league scoring
 * go through both real paths: lib/league-lineups/build.ts on one side, and
 * loadStartSitBoard plus computeStartSit on the other. Only the database reads
 * are mocked. The bug this pins: the board scored with a generic format map
 * (full PPR) while the league paid half a point per catch, so one page said 8.5
 * and the other 7.4.
 */

import { beforeEach, describe, it, expect, vi } from "vitest";
import { DEFAULT_POWER_PULSE_SETTINGS } from "@/lib/power-pulse/default-settings";
import {
  loadAccuracy,
  loadDefenseSplits,
  loadProjections,
  type AccuracyRow,
  type DefenseRow,
  type PlayerRow,
  type ProjectionRow,
} from "@/lib/power-pulse/load";
import { IDP_SCORING_KEY } from "@/lib/power-pulse/idp-reads";
import type { PulsePosition } from "@/lib/power-pulse/types";
import { loadLineupView } from "@/lib/league-lineups/data";
import type { ScoringSettings } from "@/lib/league-scoring";
import { loadStartSitBoard } from "./load";
import { loadGameEnvironment } from "@/lib/nfl-game-environment";
import { weekSlate } from "@/lib/test-week-slate";
import { computeStartSit } from "./engine";

const WEEK = 16;
const SEASON = 2026;

/** Half a point per catch, with a half point more for a tight end. */
const LEAGUE_SCORING: ScoringSettings = {
  pass_yd: 0.04,
  pass_td: 4,
  rush_yd: 0.1,
  rush_td: 6,
  rec: 0.5,
  rec_yd: 0.1,
  rec_td: 6,
  bonus_rec_te: 0.5,
};

const IDP_LEAGUE_SCORING: ScoringSettings = {
  ...LEAGUE_SCORING,
  idp_tkl_solo: 1.5,
  idp_tkl_ast: 0.75,
  idp_sack: 4,
};

/** What both paths are expected to resolve and read under. */
const SOURCE = "ffbeacon";
const SETTINGS = {
  ...DEFAULT_POWER_PULSE_SETTINGS,
  idp: { ...DEFAULT_POWER_PULSE_SETTINGS.idp, enabled: true },
};

/** The league, roster and players the Lineups loader reads, set per case. */
const lineupsState = vi.hoisted(() => ({
  league: null as unknown,
  rosters: [] as unknown[],
  players: new Map<string, unknown>(),
}));

type Fixture = {
  slug: string;
  position: PulsePosition;
  opponent: string;
  statLine: Record<string, number>;
  ppr: number;
  halfPpr: number;
  std: number;
  multiplier: number;
};

const FIXTURES: Fixture[] = [
  {
    slug: "george-pickens",
    position: "WR",
    opponent: "SF",
    statLine: { rec: 5.02, rec_yd: 68.4, rec_td: 0.5 },
    ppr: 14.86,
    halfPpr: 12.35,
    std: 9.84,
    multiplier: 1.0352,
  },
  {
    slug: "makai-lemon",
    position: "WR",
    opponent: "DAL",
    statLine: { rec: 2.94, rec_yd: 24.9, rec_td: 0.2 },
    ppr: 6.63,
    halfPpr: 5.16,
    std: 3.69,
    multiplier: 1.0263,
  },
  {
    slug: "some-tight-end",
    position: "TE",
    opponent: "SF",
    statLine: { rec: 4, rec_yd: 40 },
    ppr: 8,
    halfPpr: 6,
    std: 4,
    multiplier: 0.98,
  },
  {
    slug: "tackling-linebacker",
    position: "LB",
    opponent: "SF",
    statLine: { idp_tkl_solo: 6, idp_tkl_ast: 3, idp_sack: 0.3 },
    ppr: 0,
    halfPpr: 0,
    std: 0,
    multiplier: 1.04,
  },
  {
    slug: "rushing-lineman",
    position: "DL",
    opponent: "DAL",
    statLine: { idp_tkl_solo: 2, idp_tkl_ast: 1, idp_sack: 0.6 },
    ppr: 0,
    halfPpr: 0,
    std: 0,
    multiplier: 0.97,
  },
];

const projections: ProjectionRow[] = FIXTURES.map((f) => ({
  playerId: `p-${f.slug}`,
  week: WEEK,
  opponent: f.opponent,
  statLine: f.statLine,
  ppr: f.ppr,
  halfPpr: f.halfPpr,
  std: f.std,
}));

const accuracy = new Map<string, AccuracyRow>(
  FIXTURES.map((f) => [
    `p-${f.slug}`,
    {
      playerId: `p-${f.slug}`,
      shrunkMultiplier: f.multiplier,
      beatRate: 0.5,
      availabilityRate: 1,
      ratioStdev: 0.4,
      weeksPlayed: 12,
    },
  ]),
);

const defense = new Map<string, DefenseRow>(
  (["WR", "TE"] as const).map((position) => [
    `SF|${SEASON}|${position}`,
    {
      team: "SF",
      season: SEASON,
      position,
      multiplier: 1.08,
      adjustedMultiplier: 1.06,
      shrunkMultiplier: 1.04,
      gamesSampled: 12,
    } as DefenseRow,
  ]),
);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/power-pulse/load", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/power-pulse/load")>()),
  loadLeague: vi.fn(async () => lineupsState.league),
  loadRosters: vi.fn(async () => lineupsState.rosters),
  loadPlayers: vi.fn(async () => lineupsState.players),
  loadProjections: vi.fn(async (_db: unknown, ids: string[]) =>
    projections.filter((row) => ids.includes(row.playerId)),
  ),
  loadAccuracy: vi.fn(async () => accuracy),
  loadDefenseSplits: vi.fn(async () => defense),
  loadDefenseRanks: vi.fn(async () => new Map()),
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: vi.fn(async () => SETTINGS),
}));
vi.mock("@/lib/sleeper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sleeper")>()),
  getNflHomeAwayMap: vi.fn(async () => new Map()),
}));
vi.mock("@/lib/league-positional-war-data", () => ({ loadPositionalWarView: vi.fn(async () => null) }));
vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: vi.fn(async () => ({ season: SEASON, currentWeek: WEEK, gradedSeason: SEASON })),
}));
vi.mock("@/lib/projections/source", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projections/source")>()),
  resolveProjectionSourceForWindow: vi.fn(async () => SOURCE),
}));
vi.mock("@/lib/source", () => ({ getActiveFormats: vi.fn(async () => []) }));
vi.mock("@/lib/nfl-game-environment", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/nfl-game-environment")>();
  return { ...actual, loadGameEnvironment: vi.fn(async () => actual.EMPTY_GAME_ENVIRONMENT) };
});

type Options = { scoring: ScoringSettings | null; questionable?: string };

/** Answers both pages' own direct reads: the player rows and the set starters. */
function fakeClient(slugs: string[], options: { starter?: string; questionable?: string } = {}) {
  return {
    from(table: string) {
      const data =
        table === "players"
          ? FIXTURES.filter((f) => slugs.includes(f.slug)).map((f) => ({
              id: `p-${f.slug}`,
              slug: f.slug,
              full_name: f.slug,
              position: f.position,
              team: "BUF",
              metadata:
                f.slug === options.questionable ? { sleeper: { injury_status: "Questionable" } } : {},
            }))
          : table === "player_weekly_projections" || table === "league_power_pulse_cache"
            ? []
            : null;
      const result = { data, error: null };
      const single =
        table === "rosters" ? { metadata: { starters: [options.starter] } } : null;
      const chain: Record<string, unknown> = {
        then: (resolve: (value: typeof result) => unknown) => resolve(result),
        maybeSingle: async () => ({ data: single, error: null }),
      };
      for (const method of ["select", "eq", "in", "order", "limit"]) chain[method] = () => chain;
      return chain;
    },
  };
}

/** The gap the Lineups page prints for starting `better` over the set starter `worse`. */
async function lineupsGap(better: string, worse: string, options: Options): Promise<number> {
  const defensive = FIXTURES.find((f) => f.slug === better)?.position === "LB";
  lineupsState.league = {
    rosterPositions: [defensive ? "IDP_FLEX" : "FLEX", "BN"],
    scoringSettings: options.scoring,
    chopped: false,
    bestBall: false,
    playoffRoundType: 0,
    playoffTeams: 6,
  };
  lineupsState.rosters = [
    {
      id: "r1",
      sleeperRosterId: 1,
      teamName: "Team",
      ownerHandle: null,
      ownerAvatarId: null,
      wins: 0,
      losses: 0,
      ties: 0,
      playerSleeperIds: [worse, better],
      starterSleeperIds: [worse],
      reserveSleeperIds: [],
      taxiSleeperIds: [],
      eliminatedWeek: null,
    },
  ];
  lineupsState.players = new Map(
    FIXTURES.filter((f) => f.slug === better || f.slug === worse).map((f) => [
      f.slug,
      {
        playerId: `p-${f.slug}`,
        sleeperId: f.slug,
        name: f.slug,
        position: f.position,
        team: "BUF",
        injuryStatus: f.slug === options.questionable ? "Questionable" : null,
        depthOrder: null,
      } satisfies PlayerRow,
    ]),
  );
  const client = fakeClient([], { starter: worse }) as never;
  const result = await loadLineupView(client, client, {
    leagueRowId: "league",
    season: SEASON,
    week: WEEK,
    currentWeek: WEEK,
    sleeperRosterId: 1,
    // Before this week, so no rest-of-season window is read.
    playoffWeekStart: WEEK - 1,
    playoffTeams: 6,
    formatConfigId: null,
    sourceSlug: "ffbeacon",
    isKeeperLeague: false,
    statusVariant: "redraft" as never,
  });
  if (!result.ok) throw new Error(result.reason);
  return result.view.optimization.moves[0].pointsGained;
}

/** The gap Who Should I Start prints for the same two players. */
async function boardGap(a: string, b: string, options: Options) {
  const board = await loadStartSitBoard({
    supabase: fakeClient([a, b], { questionable: options.questionable }) as never,
    slugs: [a, b],
    formatSlug: "redraft-1qb-ppr",
    sourceSlug: "ffbeacon",
    leagueScoring: options.scoring,
    allowDefenders: true,
    pulseSettings: SETTINGS,
  });
  const verdict = computeStartSit({
    candidates: board.candidates,
    projections: Object.fromEntries(board.projections.map((p) => [p.playerId, p])),
    startCount: 1,
    week: board.week,
    season: SEASON,
    formatDisplay: board.scoringLabel,
    projectionSource: board.projectionSource,
  });
  const [first, second] = board.projections.map((p) => p.points as number);
  return { board, verdict, gap: Math.abs(first - second) };
}

/** The scoring keys and, for accuracy, the source each loader was last asked for. */
function loaderReads() {
  return {
    accuracy: vi.mocked(loadAccuracy).mock.calls.map((c) => ({ keys: [c[2]].flat(), source: c[3] })),
    splits: vi.mocked(loadDefenseSplits).mock.calls.map((c) => [c[1]].flat()),
    projectionSources: vi.mocked(loadProjections).mock.calls.map((c) => c[5]),
  };
}

beforeEach(() => vi.clearAllMocks());

describe("Lineups and Who Should I Start quote the same gap", () => {
  it.each([
    ["two receivers", "george-pickens", "makai-lemon", { scoring: LEAGUE_SCORING }, "pts_half_ppr"],
    ["a receiver over a tight end with a bonus", "george-pickens", "some-tight-end", { scoring: LEAGUE_SCORING }, "pts_half_ppr"],
    ["a questionable receiver", "george-pickens", "makai-lemon", { scoring: LEAGUE_SCORING, questionable: "george-pickens" }, "pts_half_ppr"],
    ["two defenders under the league's IDP scoring", "tackling-linebacker", "rushing-lineman", { scoring: IDP_LEAGUE_SCORING }, IDP_SCORING_KEY],
  ] as const)("agrees for %s", async (_label, better, worse, options, key) => {
    const { board, gap } = await boardGap(better, worse, options);
    const fromBoard = loaderReads();
    vi.clearAllMocks();
    const lineups = await lineupsGap(better, worse, options);
    const fromLineups = loaderReads();

    expect(board.usesLeagueScoring).toBe(true);
    expect(gap).toBeCloseTo(lineups, 10);
    for (const reads of [fromBoard, fromLineups]) {
      expect(reads.accuracy.length).toBeGreaterThan(0);
      for (const call of reads.accuracy) {
        expect(call.keys).toContain(key);
        expect(call.source).toBe(SOURCE);
      }
      expect(reads.splits.length).toBeGreaterThan(0);
      for (const keys of reads.splits) expect(keys).toContain(key);
      expect(reads.projectionSources).toEqual([SOURCE]);
    }
  });

  it("discounts a questionable player on both pages", async () => {
    const healthy = await boardGap("george-pickens", "makai-lemon", { scoring: LEAGUE_SCORING });
    const hurt = await boardGap("george-pickens", "makai-lemon", {
      scoring: LEAGUE_SCORING,
      questionable: "george-pickens",
    });
    expect(hurt.gap).toBeLessThan(healthy.gap);
  });

  it("prints the league figure in the verdict, not the format one", async () => {
    const league = await boardGap("george-pickens", "makai-lemon", { scoring: LEAGUE_SCORING });
    const general = await boardGap("george-pickens", "makai-lemon", { scoring: null });
    expect(general.board.usesLeagueScoring).toBe(false);
    expect(general.gap).toBeGreaterThan(league.gap + 0.5);
    expect(JSON.stringify(league.verdict)).toContain(
      `${league.gap.toFixed(1)} points clear of makai-lemon in this league's scoring.`,
    );
  });
});

describe("the share of weeks played on a Who Should I Start card", () => {
  async function card(answer: { data: unknown; error: { message: string } | null }) {
    const slug = "george-pickens";
    const base = fakeClient([slug]);
    const chain: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => resolve(answer),
    };
    for (const method of ["select", "eq", "is", "in"]) chain[method] = () => chain;
    const board = await loadStartSitBoard({
      supabase: {
        from: (table: string) =>
          table === "player_projection_accuracy" ? chain : base.from(table),
      } as never,
      slugs: [slug],
      formatSlug: "redraft-1qb-ppr",
      sourceSlug: "ffbeacon",
      leagueScoring: LEAGUE_SCORING,
      allowDefenders: true,
      pulseSettings: SETTINGS,
    });
    return board.projections[0];
  }
  const row = {
    player_id: "p-george-pickens",
    scoring: "pts_half_ppr",
    shown_availability_rate: 0.67,
    weeks_ruled_out: 9,
  };

  it("is the stored shown rate, not the model's availability", async () => {
    expect((await card({ data: [row], error: null })).availabilityRate).toBe(0.67);
  });

  it("is empty with no stored rate, and unread when the read fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const none = await card({ data: [], error: null });
    expect(none.availabilityRate).toBeNull();
    expect(none.availabilityUnread).toBeUndefined();
    const failed = await card({ data: null, error: { message: "down" } });
    expect(failed.availabilityRate).toBeNull();
    expect(failed.availabilityUnread).toBe(true);
  });
});

describe("the opponent on a Who Should I Start card", () => {
  it("takes it from the week's games when the projection has none, and keeps the rank off", async () => {
    vi.mocked(loadProjections).mockImplementationOnce(async () =>
      projections.filter((r) => r.playerId === "p-george-pickens").map((r) => ({ ...r, opponent: null })),
    );
    vi.mocked(loadGameEnvironment).mockResolvedValueOnce({
      average: null,
      byTeam: weekSlate() as never,
    });
    const { board } = await boardGap("george-pickens", "makai-lemon", { scoring: LEAGUE_SCORING });
    const card = board.projections.find((p) => p.playerId === "p-george-pickens");
    expect(card).toMatchObject({ opponent: "CAR", nflGame: "game", defenseRankVsPosition: null });
  });
});
