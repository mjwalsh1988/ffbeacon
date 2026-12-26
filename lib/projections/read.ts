/**
 * THE single adjusted read path for every consumer of
 * player_weekly_projections.
 *
 * Before this file, seven surfaces routed through projectPlayerWeek() and
 * got the FF Beacon adjustment layer (opponent strength, reliability,
 * availability, injury); six read the raw Sleeper column and got none of
 * it. This is the fix: resolve which source a reader gets, load the rows
 * lib/power-pulse/load.ts already knows how to load, and hand them to
 * projectPlayerWeek() exactly the way Power Pulse does. No caller reads a
 * points column directly, and no caller picks a source for itself.
 *
 * See docs/projection-engine/projection-engine-plan.md, section "3.9 Which source a reader
 * gets" and Part 4.
 */

import { OFFENSE_POSITIONS, isDefender } from "@/lib/site";
import { IDP_SCORING_KEY } from "@/lib/power-pulse/idp-reads";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { closestScoringBase, type ScoringSettings } from "@/lib/league-scoring";
import {
  loadAccuracy,
  loadDefenseSplits,
  loadProjections,
  type ProjectionRow,
} from "@/lib/power-pulse/load";
import { projectPlayerWeek, reliabilityMultiplier } from "@/lib/power-pulse/project";
import { type PulsePosition } from "@/lib/power-pulse/types";
import { loadPowerPulseSettings, type PowerPulseSettings } from "@/lib/power-pulse/settings";
import { defenseSeasonsFor } from "./defense-seasons";
import {
  resolveProjectionSourceForWindow,
  SLEEPER_SOURCE,
  type AnySupabase,
} from "./source";

export type AdjustedProjection = {
  playerId: string;
  week: number;
  /** Adjusted points in the league's own scoring. */
  points: number;
  /** Before our multipliers. */
  rawPoints: number;
  opponent: string | null;
  /** From projectPlayerWeek's ProjectedWeek: the week's point variance. */
  sigma: number;
  /** From projectPlayerWeek's ProjectedWeek: the opponent strength multiplier applied. */
  opponentMultiplier: number;
  /** From the player's AccuracyRow (lib/power-pulse/load.ts): share of weeks the raw projection was beaten. */
  beatRate: number | null;
  /** From the player's AccuracyRow: share of scheduled weeks the player actually played. */
  availabilityRate: number | null;
  /** From the player's AccuracyRow: weeks of history the accuracy figures are built on. */
  weeksPlayed: number;
};

export type AdjustedProjectionSummary = {
  /** Sum over the weeks that carried a projection. */
  total: number;
  /** How many weeks carried one. NEVER the window length. */
  weeks: number;
  /** total / weeks. Null when weeks is 0. */
  perWeek: number | null;
  byWeek: Map<number, AdjustedProjection>;
};

/**
 * A player-position string outside the six Sleeper actually projects
 * (QB/RB/WR/TE/K/DEF, see lib/power-pulse/types.ts PULSE_POSITIONS) has no
 * opponent split, no accuracy row shaped for it, and no meaningful adjusted
 * projection to produce. Null here reads the same as "no rows at all" to the
 * caller: absent from byPlayer rather than a fabricated zero.
 */
function toPulsePosition(
  position: string | undefined | null,
  includeDefenders: boolean,
): PulsePosition | null {
  const upper = (position ?? "").toUpperCase();
  // The six offensive positions, plus DL/LB/DB only for a caller that has read
  // the IDP switch and says defenders are candidates in its league (plan
  // IDP-303). Every other caller keeps exactly the pool it had.
  if ((OFFENSE_POSITIONS as readonly string[]).includes(upper)) return upper as PulsePosition;
  if (includeDefenders && isDefender(upper)) return upper as PulsePosition;
  return null;
}

/**
 * Load every adjusted projection for a set of players over one window, in
 * one league's own scoring.
 *
 * Returns the source that was actually used (SLEEPER_SOURCE or
 * BEACON_SOURCE, see ./source.ts) alongside the projections, so a caller can
 * label what it is showing without re-resolving anything itself.
 */
export async function loadAdjustedProjections(params: {
  supabase: AnySupabase;
  playerIds: string[];
  season: number;
  fromWeek: number;
  toWeek?: number;
  /** The league's literal scoring_settings, or null. */
  scoringSettings: ScoringSettings | null;
  positionByPlayer: Map<string, string>;
  /** Sleeper injury_status per player. Absent is treated as healthy. */
  injuryByPlayer?: Map<string, string | null>;
  /** The live NFL week, for the week-to-week injury discount. */
  currentWeek: number;
  /**
   * Project DL, LB and DB too, graded and split under idp123 (plan IDP-303).
   * Pass lib/power-pulse/idp-reads.ts loadsDefenders, never true on its own:
   * it is true only when the IDP switch is on AND the league starts a
   * defensive slot. Absent or false: offense only, the reads this always made.
   */
  includeDefenders?: boolean;
  /**
   * Every player in this read is a defender (a defensive start/sit board), so
   * accuracy and splits are read under idp123 alone. Without it the offensive
   * base closestScoringBase picks for an idp-only map is read too, for nobody.
   */
  defendersOnly?: boolean;
  /**
   * Settings the caller already loaded with the service role. The settings row
   * is service-role only, so a caller holding a reader's client must pass them
   * or it may project with the code defaults.
   */
  pulseSettings?: PowerPulseSettings;
  /**
   * The engine the caller has already resolved. Absent: resolved here, with
   * Sleeper as the answer when coverage cannot be counted.
   */
  projectionSource?: string;
}): Promise<{
  source: string;
  byPlayer: Map<string, AdjustedProjectionSummary>;
  /**
   * The team on each stored row, by player and then week. It includes the weeks
   * byPlayer leaves out for having no points, because who he played for is still
   * known. A week with no row or no team is absent.
   */
  storedTeams: Map<string, Map<number, string>>;
}> {
  const {
    supabase,
    playerIds,
    season,
    fromWeek,
    toWeek,
    scoringSettings,
    positionByPlayer,
    injuryByPlayer,
    currentWeek,
  } = params;
  const includeDefenders = params.includeDefenders === true;

  // No players to project means no data to gather. resolveProjectionSource
  // with an empty `available` always answers SLEEPER_SOURCE (see ./source.ts),
  // so that is returned directly rather than spending a settings round trip
  // and two count probes on an empty answer.
  if (playerIds.length === 0) {
    return { source: SLEEPER_SOURCE, byPlayer: new Map(), storedTeams: new Map() };
  }

  const dbClient = supabase as SupabaseClient<Database>;

  // Both settings documents live in the same league_power_pulse_settings row
  // (see the settings block in docs/projection-engine/projection-engine-plan.md Part 2), and
  // loadPowerPulseSettings already merges beaconProjections as part of the
  // one document it returns, so there is nothing left for this file to load
  // or merge a second time. A missing row, an unreadable row, or a query
  // error all degrade to the code defaults inside that function: a league
  // page must never break because an admin has not saved settings yet.
  //
  // Settings load FIRST, before either availability probe fires.
  // resolveProjectionSourceForWindow makes no query at all while the feature
  // is disabled, which is the default and the current production state, so
  // every caller of this file pays nothing for the probes until an admin turns
  // it on.
  const pulseSettings = params.pulseSettings ?? (await loadPowerPulseSettings(dbClient));
  const projectionSettings = pulseSettings.beaconProjections;

  const source =
    params.projectionSource ??
    (await resolveProjectionSourceForWindow({
      supabase,
      season,
      fromWeek,
      toWeek,
      settings: projectionSettings,
    }));

  const scoringBase = closestScoringBase(scoringSettings);
  const defenseSeasons = defenseSeasonsFor(season);
  const scoringKeys: string | string[] =
    includeDefenders && params.defendersOnly === true
      ? [IDP_SCORING_KEY]
      : includeDefenders
        ? [scoringBase, IDP_SCORING_KEY]
        : scoringBase;

  const [projections, accuracy, defense] = await Promise.all([
    loadProjections(dbClient, playerIds, season, fromWeek, toWeek, source),
    // Scoped to the SAME source the projections themselves were resolved to,
    // per migration 0240: a multiplier measured against Sleeper's projection
    // is only meaningful applied to Sleeper's projection. See the comment on
    // loadAccuracy in lib/power-pulse/load.ts.
    loadAccuracy(dbClient, playerIds, scoringKeys, source),
    loadDefenseSplits(dbClient, scoringKeys, defenseSeasons),
  ]);

  // Grouped by player, then by week, before any scoring happens. A player who
  // shows up here at all HAS rows; a player who never shows up here has none,
  // which is exactly the "no rows at all" case that must come back absent
  // from byPlayer rather than as a zero.
  const byPlayerWeek = new Map<string, Map<number, ProjectionRow>>();
  const storedTeams = new Map<string, Map<number, string>>();
  for (const row of projections) {
    if (row.team) {
      const teams = storedTeams.get(row.playerId) ?? new Map<number, string>();
      teams.set(row.week, row.team);
      storedTeams.set(row.playerId, teams);
    }
    const weekMap = byPlayerWeek.get(row.playerId) ?? new Map<number, ProjectionRow>();
    weekMap.set(row.week, row);
    byPlayerWeek.set(row.playerId, weekMap);
  }

  const byPlayer = new Map<string, AdjustedProjectionSummary>();

  for (const [playerId, weekMap] of byPlayerWeek) {
    const position = toPulsePosition(positionByPlayer.get(playerId), includeDefenders);
    if (!position) continue;

    const accuracyRow = accuracy.get(playerId) ?? null;
    // Computed once per player, matching lib/power-pulse/engine.ts, rather
    // than recomputed on every week of the window.
    const reliability = reliabilityMultiplier(accuracyRow, pulseSettings);
    const injuryStatus = injuryByPlayer?.get(playerId) ?? null;

    const byWeek = new Map<number, AdjustedProjection>();
    let total = 0;
    let weeks = 0;

    for (const [week, projection] of weekMap) {
      // Null is an ABSENT week: a bye, a player Sleeper does not publish, or
      // a stat line that could not be scored. It is not counted in `weeks`
      // and contributes nothing to `total`, so a bye inside the window never
      // drags the average down. A stored "out" zero is a real week and IS
      // counted; projectPlayerWeek returns it as points: 0 rather than null.
      const projected = projectPlayerWeek({
        projection,
        subject: { position, injuryStatus },
        accuracy: accuracyRow,
        reliability,
        scoringSettings,
        defense,
        defenseSeasons,
        week,
        currentWeek,
        settings: pulseSettings,
      });
      if (!projected) continue;

      byWeek.set(week, {
        playerId,
        week,
        points: projected.points,
        rawPoints: projected.rawPoints,
        opponent: projected.opponent,
        sigma: projected.sigma,
        opponentMultiplier: projected.opponentMultiplier,
        beatRate: accuracyRow?.beatRate ?? null,
        availabilityRate: accuracyRow?.availabilityRate ?? null,
        weeksPlayed: accuracyRow?.weeksPlayed ?? 0,
      });
      total += projected.points;
      weeks += 1;
    }

    byPlayer.set(playerId, {
      total,
      weeks,
      perWeek: weeks > 0 ? total / weeks : null,
      byWeek,
    });
  }

  return { source, byPlayer, storedTeams };
}
