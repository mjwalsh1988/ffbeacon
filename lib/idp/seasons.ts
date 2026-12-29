/**
 * player_idp_seasons aggregation (plan IDP-117). Pure: takes weekly defender
 * rows, returns one season row per (player, season, season type).
 *
 * The rows it reads are the typed player_stats columns (migration 0296). A week
 * counts as a game when a defensive snap is recorded. Sleeper sometimes sends a
 * whole team game with no defensive snap counts (most of 2025 week 18); when no
 * defender on his team has one, a week he played with any IDP stat counts too.
 * The cancelled 2022 week 17 Bills at Bengals game is left out of that rule.
 * rebuild_positional_finishes applies the same rule, so change both together.
 * This file identifies a team game by the team in the stat row, and the SQL
 * (migrations 0432 and 0433) by the opponent column. They agree because each
 * team has one opponent and each opponent one team in a season and week, checked
 * on every regular-season defender row from 2020 to 2026. A row that broke that
 * pairing could make a defender's season games and his finish disagree.
 * No points: a season's points depend on a league's scoring, and every consumer
 * scores the stat totals under the preset it names.
 */

export const IDP_SEASON_STAT_COLUMNS = [
  "def_snp",
  "tm_def_snp",
  "idp_tkl",
  "idp_tkl_solo",
  "idp_tkl_ast",
  "idp_tkl_loss",
  "idp_sack",
  "idp_sack_yd",
  "idp_qb_hit",
  "idp_int",
  "idp_int_ret_yd",
  "idp_pass_def",
  "idp_pass_def_3p",
  "idp_ff",
  "idp_fum_rec",
  "idp_fum_ret_yd",
  "idp_def_td",
  "idp_safe",
  "idp_blk_kick",
  "bonus_tkl_10p",
  "bonus_sack_2p",
] as const;

export type IdpSeasonStatColumn = (typeof IDP_SEASON_STAT_COLUMNS)[number];

/** The columns that record something a defender did: every one but the snaps. */
const IDP_ACTION_COLUMNS = IDP_SEASON_STAT_COLUMNS.filter((c) => c !== "def_snp" && c !== "tm_def_snp");

export function hasIdpStat(row: Partial<Record<IdpSeasonStatColumn, unknown>>): boolean {
  return IDP_ACTION_COLUMNS.some((c) => finite(row[c]) !== null);
}

/** A snap count at or above this is "played a real role" for the search gate. */
export const REAL_ROLE_SNAPS = 20;

export type IdpWeekRow = {
  playerId: string;
  season: number;
  seasonType: "regular" | "post" | "pre";
  week: number;
  /** The team he played that week for, from the stat row. */
  team: string | null;
  gp: number | null;
  position: string;
  eligiblePositions: string[];
  defSnapPct: number | null;
} & Partial<Record<IdpSeasonStatColumn, number | null>>;

export type IdpSeasonRow = {
  player_id: string;
  season: number;
  season_type: "regular" | "post" | "pre";
  position: string;
  eligible_positions: string[];
  games: number;
  games_20_snaps: number;
  avg_def_snap_pct: number | null;
} & Record<IdpSeasonStatColumn, number | null>;

const DEFENDER_POSITIONS = new Set(["DL", "LB", "DB"]);

function finite(value: unknown): number | null {
  const n = typeof value === "number" ? value : value === null || value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * The 2022 week 17 Bills at Bengals game was abandoned in the first quarter and
 * cancelled, so it is not a game played. It arrived with no snap counts; listing
 * both teams as if they had them keeps the missing-count rule off it.
 */
const CANCELLED_TEAM_GAMES = ["2022|regular|17|BUF", "2022|regular|17|CIN"];

const teamGameKey = (row: IdpWeekRow) => `${row.season}|${row.seasonType}|${row.week}|${row.team}`;

export function aggregateIdpSeasons(rows: IdpWeekRow[]): IdpSeasonRow[] {
  type Acc = {
    row: IdpSeasonRow;
    snapPctSum: number;
    snapPctCount: number;
  };
  const byKey = new Map<string, Acc>();
  const teamGamesWithSnaps = new Set<string>(CANCELLED_TEAM_GAMES);
  for (const week of rows) {
    if (DEFENDER_POSITIONS.has(week.position) && finite(week.def_snp) !== null) {
      teamGamesWithSnaps.add(teamGameKey(week));
    }
  }
  for (const week of rows) {
    if (!DEFENDER_POSITIONS.has(week.position)) continue;
    const snaps = finite(week.def_snp);
    if (snaps === null) {
      const snapsMissing = week.team !== null && !teamGamesWithSnaps.has(teamGameKey(week));
      if (!snapsMissing || !((finite(week.gp) ?? 0) > 0) || !hasIdpStat(week)) continue;
    }

    const key = `${week.playerId}|${week.season}|${week.seasonType}`;
    let acc = byKey.get(key);
    if (!acc) {
      const empty = Object.fromEntries(IDP_SEASON_STAT_COLUMNS.map((c) => [c, null])) as Record<
        IdpSeasonStatColumn,
        number | null
      >;
      acc = {
        row: {
          player_id: week.playerId,
          season: week.season,
          season_type: week.seasonType,
          position: week.position,
          eligible_positions: week.eligiblePositions.length > 0 ? week.eligiblePositions : [week.position],
          games: 0,
          games_20_snaps: 0,
          avg_def_snap_pct: null,
          ...empty,
        },
        snapPctSum: 0,
        snapPctCount: 0,
      };
      byKey.set(key, acc);
    }

    acc.row.games += 1;
    if (snaps !== null && snaps >= REAL_ROLE_SNAPS) acc.row.games_20_snaps += 1;
    const pct = finite(week.defSnapPct);
    if (pct !== null) {
      acc.snapPctSum += pct;
      acc.snapPctCount += 1;
    }
    for (const col of IDP_SEASON_STAT_COLUMNS) {
      const v = finite(week[col]);
      if (v === null) continue;
      acc.row[col] = (acc.row[col] ?? 0) + v;
    }
  }

  return [...byKey.values()].map(({ row, snapPctSum, snapPctCount }) => ({
    ...row,
    avg_def_snap_pct: snapPctCount > 0 ? Math.round((snapPctSum / snapPctCount) * 10000) / 10000 : null,
  }));
}
