/**
 * Read layer for Power Pulse surfaces.
 *
 * Shapes league_power_pulse_cache into what the league overview table and the
 * Power Pulse tab render, including the value comparison. The divergence
 * between a team's Power Pulse rank and its trade-value rank is the single most
 * interesting number on the page: it separates the contenders from the teams
 * hoarding assets they cannot start.
 *
 * Everything returned here is plain JSON so it survives the server to client
 * component boundary (no Maps, no Dates).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  classifyTeamStatus,
  type TeamStatus,
  type TeamStatusVariant,
} from "@/lib/league-team-status";
import { deriveStatusVariant } from "@/lib/sleeper-to-format";
import type { SleeperLeague } from "@/lib/sleeper";
import type { PlayoffPhase, TeamPlayoffState } from "@/lib/power-pulse/playoffs";
import { isLegacyBracketRowForChoppedLeague } from "@/lib/power-pulse/legacy-rows";
import { readSos, regularSeasonOver, withoutEmptySosDrivers } from "@/lib/power-pulse/sos";

type AnySupabase =
  | SupabaseClient<Database>
  | Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type PulseDriver = {
  label: string;
  detail: string;
  tone: "good" | "bad" | "neutral";
};

export type PulseWeek = {
  week: number;
  opponentRosterId: number | null;
  opponentName: string | null;
  mean: number;
  sigma: number;
  winProb: number | null;
};

export type PulseTeam = {
  rosterRowId: string;
  sleeperRosterId: number;
  teamName: string;
  ownerHandle: string | null;
  ownerAvatarId: string | null;
  record: { wins: number; losses: number; ties: number };

  powerPulse: number;
  pulseRank: number | null;

  scorePoints: number | null;
  scorePointsRank: number | null;
  scoreSchedule: number | null;
  scoreScheduleRank: number | null;
  scoreDepth: number | null;
  scoreDepthRank: number | null;
  scoreForm: number | null;
  scoreFormRank: number | null;

  expectedPointsPerWeek: number | null;
  expectedPointsStdev: number | null;
  projectedWins: number | null;
  projectedLosses: number | null;
  /**
   * The projected final regular season record, played games included. Null in
   * a chopped league, which keeps no record that decides anything.
   */
  projectedRecord: { wins: number; losses: number; ties: number } | null;
  playoffOdds: number | null;
  byeOdds: number | null;
  titleOdds: number | null;
  lastPlaceOdds: number | null;

  sosPoints: number | null;
  sosRank: number | null;
  lineupEfficiency: number | null;
  lineupEfficiencyRank: number | null;
  lineupPointsLost: number | null;
  reliabilityScore: number | null;
  reliabilityRank: number | null;

  /**
   * Scored as a chopped (guillotine) league.
   *
   * It is the difference between "this league has no playoff odds" and "we
   * have not worked its playoff odds out yet", and a surface that renders the
   * nulls above without reading this says the second when it means the first.
   */
  chopped: boolean;
  /** Chopped only: chance of being the lowest score in the league this week. */
  chopOddsThisWeek: number | null;
  /** Chopped only: chance of being the last team standing. */
  surviveAllOdds: number | null;
  /** Chopped only: weeks this roster lasts from here, on average. */
  expectedWeeksAlive: number | null;

  positionPoints: Record<string, number>;
  positionRanks: Record<string, number | null>;
  starters: Array<{ playerId: string; name: string; position: string; points: number }>;
  depthDropoffPct: number | null;
  /**
   * True when form was deliberately not measured because the league starts
   * slots Power Pulse does not fill (defensive slots while the IDP switch is
   * off), so the page can say why the Form bar is missing.
   */
  formUnmeasured: boolean;

  /**
   * This team's place in the postseason: phase, seed (once the regular season
   * is over), alive / eliminated / missed / champion, and the real final place
   * once the title game is played. Null in a chopped league and on rows
   * written before the model carried it.
   */
  playoff: TeamPlayoffState | null;

  weekly: PulseWeek[];
  drivers: PulseDriver[];

  /** Total trade value for the resolved (format, source). Null when uncovered. */
  totalValue: number | null;
  /** League rank by trade value, 1 = most valuable. */
  valueRank: number | null;
  /**
   * valueRank minus pulseRank. Positive means the team competes better than its
   * assets suggest; negative means it is holding value it cannot start.
   */
  rankDivergence: number | null;
  /**
   * Contender / Loaded / Bubble / Rebuilder, derived from the two ranks
   * above. Null when there is no Power Pulse rank to read.
   */
  status: TeamStatus | null;
};

export type PowerPulseView = {
  teams: PulseTeam[];
  season: number;
  throughWeek: number;
  generatedAt: string | null;
  modelVersion: string | null;
  /** True when the season has not started, which changes the copy. */
  preseason: boolean;
  /**
   * True when these rows came out of the chopped model. Read from the rows
   * rather than from the league's Sleeper settings, so what a page renders and
   * what was actually computed can never disagree: a league whose commissioner
   * flipped elimination off yesterday still has yesterday's rows until it
   * rescores, and the page must describe the rows it is holding.
   */
  chopped: boolean;
  /**
   * Where the league is in its season: "regular" (odds are projections),
   * "playoffs" (the stored bracket is being played), "complete" (the title
   * game is played and the odds are the result). Null for a chopped league and
   * for rows that predate the playoff state.
   */
  playoffPhase: PlayoffPhase | null;
  /** The champion's Sleeper roster id once the title game is played. Null before. */
  championRosterId: number | null;
};

function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Load the Power Pulse view for a league, joined to team identity and to the
 * trade-value cache for the resolved (format, source).
 *
 * Returns null when no Power Pulse rows exist yet, so callers can render the
 * "building" state rather than an empty table.
 */
export async function loadPowerPulseView(
  supabase: AnySupabase,
  leagueRowId: string,
  season: number,
  formatConfigId: string | null,
  sourceSlug: string | null,
): Promise<PowerPulseView | null> {
  const [pulseRes, rostersRes, usersRes, valueRes, leagueRes] = await Promise.all([
    supabase
      .from("league_power_pulse_cache")
      .select("*")
      .eq("league_id", leagueRowId)
      .eq("season", season),
    supabase
      .from("rosters")
      .select("id, sleeper_roster_id, owner_user_id, wins, losses, ties")
      .eq("league_id", leagueRowId),
    supabase
      .from("league_users")
      .select("sleeper_user_id, display_name, team_name, avatar")
      .eq("league_id", leagueRowId),
    formatConfigId && sourceSlug
      ? supabase
          .from("league_power_rankings_cache")
          .select("roster_id, total_value")
          .eq("league_id", leagueRowId)
          .eq("format_config_id", formatConfigId)
          .eq("source", sourceSlug)
      : Promise.resolve({ data: [], error: null }),
    // The status tag's two inputs from the raw payload: Sleeper's league type
    // picks the wording, and settings.playoff_teams draws the Contender and
    // Bubble cut lines. Both live in the payload and nowhere else on the row, so
    // this reads the one league rather than making all six callers thread them
    // down to here.
    supabase.from("leagues").select("metadata").eq("id", leagueRowId).maybeSingle(),
  ]);

  // A failed read is a failure, not "no rows yet": returning null here would
  // show the "building" state over a league that has a perfectly good cache.
  for (const [label, res] of [
    ["power pulse cache", pulseRes],
    ["rosters", rostersRes],
    ["league users", usersRes],
    ["power rankings cache", valueRes],
    ["league", leagueRes],
  ] as const) {
    if (res.error) throw new Error(`power pulse view: ${label} read failed: ${res.error.message}`);
  }

  const leagueType = Number(
    (leagueRes.data?.metadata as { settings?: { type?: unknown } } | null)?.settings?.type,
  );
  // Bracket-style rows a chopped league kept from before it had its own model
  // are never served; without them the page shows its "building" state until
  // the league rescores.
  const pulseRows = (pulseRes.data ?? []).filter(
    (row) => !isLegacyBracketRowForChoppedLeague(row, leagueType),
  );
  if (pulseRows.length === 0) return null;

  const sleeperLeague = (leagueRes.data?.metadata ?? {}) as unknown as SleeperLeague;
  const variant: TeamStatusVariant = deriveStatusVariant(sleeperLeague);
  // Raw and unparsed, including the zero Sleeper writes on a league whose
  // bracket is not set up. classifyTeamStatus owns both the parsing and the
  // fallback so every surface applies the same rule.
  const playoffTeams: unknown = (
    sleeperLeague as { settings?: Record<string, unknown> } | null
  )?.settings?.playoff_teams;

  const rosters = rostersRes.data ?? [];
  const usersById = new Map((usersRes.data ?? []).map((u) => [u.sleeper_user_id, u]));
  const rosterById = new Map(rosters.map((r) => [r.id, r]));

  // Value rank across the league, computed here so it matches whatever
  // (format, source) the league view resolved to.
  const valueByRoster = new Map<string, number>();
  for (const row of (valueRes.data ?? []) as Array<{ roster_id: string; total_value: number }>) {
    valueByRoster.set(row.roster_id, Number(row.total_value));
  }
  const valueRankByRoster = new Map<string, number>();
  [...valueByRoster.entries()]
    // Roster id breaks an exact tie, so two equal teams never swap ranks
    // between reloads on the order the rows came back in.
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .forEach(([rosterId], i) => valueRankByRoster.set(rosterId, i + 1));

  const teams: PulseTeam[] = pulseRows.map((row) => {
    const roster = rosterById.get(row.roster_id);
    const user = roster?.owner_user_id ? usersById.get(roster.owner_user_id) : null;
    const components = (row.components ?? {}) as {
      positionPoints?: Record<string, number>;
      positionRanks?: Record<string, number | null>;
      starters?: Array<{ playerId: string; name: string; position: string; points: number }>;
      depthDropoffPct?: number;
      formUnmeasured?: string;
      playoff?: TeamPlayoffState;
    };
    const projectedWins = num(row.projected_wins);
    const projectedLosses = num(row.projected_losses);

    const pulseRank = row.pulse_rank === null ? null : Number(row.pulse_rank);
    const valueRank = valueRankByRoster.get(row.roster_id) ?? null;
    const seasonOver = regularSeasonOver(components.playoff);
    const sos = readSos(row.sos_points, row.sos_rank, seasonOver);

    return {
      rosterRowId: row.roster_id,
      sleeperRosterId: roster?.sleeper_roster_id ?? 0,
      teamName:
        user?.team_name ||
        user?.display_name ||
        `Team ${roster?.sleeper_roster_id ?? "?"}`,
      ownerHandle: user?.display_name ?? null,
      ownerAvatarId: user?.avatar ?? null,
      record: {
        wins: Number(roster?.wins ?? 0),
        losses: Number(roster?.losses ?? 0),
        ties: Number(roster?.ties ?? 0),
      },

      powerPulse: Number(row.power_pulse),
      pulseRank,

      scorePoints: num(row.score_points),
      scorePointsRank: num(row.score_points_rank),
      scoreSchedule: num(row.score_schedule),
      scoreScheduleRank: num(row.score_schedule_rank),
      scoreDepth: num(row.score_depth),
      scoreDepthRank: num(row.score_depth_rank),
      scoreForm: num(row.score_form),
      scoreFormRank: num(row.score_form_rank),

      expectedPointsPerWeek: num(row.expected_points_per_week),
      expectedPointsStdev: num(row.expected_points_stdev),
      projectedWins,
      projectedLosses,
      projectedRecord:
        projectedWins !== null && projectedLosses !== null
          ? { wins: projectedWins, losses: projectedLosses, ties: num(row.projected_ties) ?? 0 }
          : null,
      playoffOdds: num(row.playoff_odds),
      byeOdds: num(row.bye_odds),
      titleOdds: num(row.title_odds),
      lastPlaceOdds: num(row.last_place_odds),

      sosPoints: sos.points,
      sosRank: sos.rank,
      lineupEfficiency: num(row.lineup_efficiency),
      lineupEfficiencyRank: num(row.lineup_efficiency_rank),
      lineupPointsLost: num(row.lineup_points_lost),
      reliabilityScore: num(row.reliability_score),
      reliabilityRank: num(row.reliability_rank),

      chopped: row.chopped === true,
      chopOddsThisWeek: num(row.chop_odds_this_week),
      surviveAllOdds: num(row.survive_all_odds),
      expectedWeeksAlive: num(row.expected_weeks_alive),

      positionPoints: components.positionPoints ?? {},
      positionRanks: components.positionRanks ?? {},
      starters: components.starters ?? [],
      depthDropoffPct: components.depthDropoffPct ?? null,
      formUnmeasured: components.formUnmeasured === "unprojected-slots",
      playoff: components.playoff ?? null,

      weekly: ((row.weekly ?? []) as unknown as PulseWeek[]) ?? [],
      drivers: withoutEmptySosDrivers(
        (row.drivers ?? []) as unknown as PulseDriver[],
        seasonOver,
      ),

      totalValue: valueByRoster.get(row.roster_id) ?? null,
      valueRank,
      rankDivergence: valueRank !== null && pulseRank !== null ? valueRank - pulseRank : null,
      status: classifyTeamStatus({
        pulseRank,
        valueRank,
        // The SCORED teams, not leagues.total_rosters, because `pulseRank` is a
        // position among these rows and a denominator that counted rosters
        // Power Pulse skipped would say "5th of 12" about a ranking that only
        // ran to 10. The league list uses total_rosters for the same reason in
        // reverse: it has no pulse rows in hand for the leagues it is only
        // tagging. The two agree in every league in production today, and the
        // bands are more sensitive to this than the old percentiles were, so if
        // they ever diverge this is the comment to come back to.
        teamCount: pulseRows.length,
        playoffTeams,
        variant,
      }),
    };
  });

  // The cache read is unordered, so a genuine tie needs a tiebreak that does
  // not depend on row order, or the two teams swap places between reloads.
  // Roster id is arbitrary but stable, which is the property that matters.
  teams.sort(
    (a, b) =>
      (a.pulseRank ?? Number.MAX_SAFE_INTEGER) - (b.pulseRank ?? Number.MAX_SAFE_INTEGER) ||
      b.powerPulse - a.powerPulse ||
      (b.expectedPointsPerWeek ?? 0) - (a.expectedPointsPerWeek ?? 0) ||
      a.sleeperRosterId - b.sleeperRosterId,
  );

  const first = pulseRows[0];
  const throughWeek = Number(first.through_week ?? 0);

  return {
    teams,
    season,
    throughWeek,
    generatedAt: first.generated_at ?? null,
    modelVersion: first.model_version ?? null,
    preseason: throughWeek === 0,
    chopped: teams.some((t) => t.chopped),
    playoffPhase: teams.find((t) => t.playoff)?.playoff?.phase ?? null,
    championRosterId:
      teams.find((t) => t.playoff?.status === "champion")?.sleeperRosterId ?? null,
  };
}

/** Award-style league leaders for the Power Pulse tab. */
export type PulseLeader = {
  id: string;
  title: string;
  /** What the winning team achieved, in plain language. */
  blurb: string;
  team: PulseTeam;
  value: string;
};

export function buildPulseLeaders(teams: PulseTeam[]): PulseLeader[] {
  if (teams.length === 0) return [];
  const leaders: PulseLeader[] = [];

  /**
   * The leader on one metric, plus how many teams share the top value.
   * Ties matter here: six teams commonly sit at 100% lineup efficiency, and
   * handing one of them a trophy with no qualifier reads as a bug. The tie
   * count gets surfaced in the card's blurb instead.
   */
  const best = (
    pick: (t: PulseTeam) => number | null,
    direction: "high" | "low" = "high",
  ): { team: PulseTeam; tiedWith: number } | null => {
    const scored = teams
      .map((t) => ({ t, v: pick(t) }))
      .filter((e): e is { t: PulseTeam; v: number } => e.v !== null && Number.isFinite(e.v));
    if (scored.length === 0) return null;
    scored.sort((a, b) => (direction === "high" ? b.v - a.v : a.v - b.v));
    const top = scored[0].v;
    const tiedWith = scored.filter((e) => Math.abs(e.v - top) < 1e-9).length - 1;
    return { team: scored[0].t, tiedWith };
  };

  /** Append an honest tie qualifier when the leader is not alone. */
  const withTie = (blurb: string, tiedWith: number): string =>
    tiedWith > 0
      ? `${blurb} Tied with ${tiedWith} other team${tiedWith === 1 ? "" : "s"}.`
      : blurb;

  const favorite = best((t) => t.titleOdds);
  if (favorite && (favorite.team.titleOdds ?? 0) > 0) {
    leaders.push({
      id: "title-favorite",
      title: "Title favorite",
      blurb: withTie(
        "Wins the championship most often across every simulated season.",
        favorite.tiedWith,
      ),
      team: favorite.team,
      value: `${Math.round((favorite.team.titleOdds ?? 0) * 100)}%`,
    });
  }

  // A chopped league has no title to be favorite for, so the card above never
  // fires there. These two are its questions: who outlasts everyone, and who
  // is closest to going out on Sunday. The second is a warning rather than an
  // award, and it says so, because a league leaders list that hands somebody a
  // trophy for being about to be eliminated reads as a bug.
  const survivor = best((t) => t.surviveAllOdds);
  if (survivor && (survivor.team.surviveAllOdds ?? 0) > 0) {
    leaders.push({
      id: "survival-favorite",
      title: "Most likely last standing",
      blurb: withTie(
        "Outlasts the whole league most often across every simulated season.",
        survivor.tiedWith,
      ),
      team: survivor.team,
      value: `${Math.round((survivor.team.surviveAllOdds ?? 0) * 100)}%`,
    });
  }

  const endangered = best((t) => t.chopOddsThisWeek);
  if (endangered && (endangered.team.chopOddsThisWeek ?? 0) > 0) {
    leaders.push({
      id: "chop-risk",
      title: "Closest to the chop",
      blurb: withTie(
        "The likeliest team to post the lowest score in the league this week.",
        endangered.tiedWith,
      ),
      team: endangered.team,
      value: `${Math.round((endangered.team.chopOddsThisWeek ?? 0) * 100)}%`,
    });
  }

  const efficient = best((t) => t.lineupEfficiency);
  if (efficient && efficient.team.lineupEfficiency !== null) {
    leaders.push({
      id: "lineup-efficiency",
      title: "Sharpest lineup",
      blurb: withTie(
        "Starts the closest thing to its best possible lineup this week.",
        efficient.tiedWith,
      ),
      team: efficient.team,
      value: `${(efficient.team.lineupEfficiency * 100).toFixed(0)}%`,
    });
  }

  const wasteful = best((t) => t.lineupPointsLost);
  if (wasteful && (wasteful.team.lineupPointsLost ?? 0) > 1) {
    leaders.push({
      id: "lineup-waste",
      title: "Most left on the bench",
      blurb: withTie(
        "Loses the most projected points to a suboptimal starting lineup.",
        wasteful.tiedWith,
      ),
      team: wasteful.team,
      value: `${(wasteful.team.lineupPointsLost ?? 0).toFixed(1)} pts`,
    });
  }

  const reliable = best((t) => t.reliabilityScore);
  if (reliable && reliable.team.reliabilityScore !== null) {
    leaders.push({
      id: "reliability",
      title: "Most reliable starters",
      blurb: withTie(
        "Its starters beat their own projections more often than anyone else's.",
        reliable.tiedWith,
      ),
      team: reliable.team,
      value: `${reliable.team.reliabilityScore >= 1 ? "+" : ""}${((reliable.team.reliabilityScore - 1) * 100).toFixed(1)}%`,
    });
  }

  const gauntlet = best((t) => t.sosPoints);
  if (gauntlet && gauntlet.team.sosPoints !== null) {
    leaders.push({
      id: "schedule",
      title: "Toughest road",
      blurb: withTie(
        "Faces the strongest set of opponents over the remaining schedule.",
        gauntlet.tiedWith,
      ),
      team: gauntlet.team,
      value: `${gauntlet.team.sosPoints.toFixed(1)} opp`,
    });
  }

  const deepest = best((t) => (t.depthDropoffPct === null ? null : t.depthDropoffPct), "low");
  if (deepest && deepest.team.depthDropoffPct !== null) {
    leaders.push({
      id: "depth",
      title: "Deepest roster",
      blurb: withTie(
        "Loses the least output when a position's best starter goes down.",
        deepest.tiedWith,
      ),
      team: deepest.team,
      value: `-${(deepest.team.depthDropoffPct * 100).toFixed(0)}%`,
    });
  }

  const overachiever = best((t) => t.rankDivergence);
  if (overachiever && (overachiever.team.rankDivergence ?? 0) > 0) {
    leaders.push({
      id: "overachiever",
      title: "Punches above its value",
      blurb: withTie(
        "Competes far better than its trade-value ranking suggests.",
        overachiever.tiedWith,
      ),
      team: overachiever.team,
      value: `+${overachiever.team.rankDivergence} spots`,
    });
  }

  const underachiever = best((t) => (t.rankDivergence === null ? null : t.rankDivergence), "low");
  if (underachiever && (underachiever.team.rankDivergence ?? 0) < 0) {
    leaders.push({
      id: "underachiever",
      title: "Assets it cannot start",
      blurb: withTie(
        "Holds far more trade value than its lineup converts into wins.",
        underachiever.tiedWith,
      ),
      team: underachiever.team,
      value: `${underachiever.team.rankDivergence} spots`,
    });
  }

  return leaders;
}
