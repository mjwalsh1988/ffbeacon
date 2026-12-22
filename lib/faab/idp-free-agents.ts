import "server-only";

/**
 * The defenders the FAAB calculator can bid on (plan R-6, IDP-312).
 *
 * The offensive list (./free-agents.ts) walks a ranked value universe, which
 * holds no defender. Once the IDP switch is on in a league that starts
 * defenders, this appends the top fifteen available at each defensive position
 * the league starts, from this week's projections under the league's own
 * scoring (lib/idp/free-agents.ts). With the switch off, or in any other
 * league, it returns nothing: off, it reads nothing beyond the memoised
 * settings; on, it reads the league's slots before deciding.
 *
 * It also names the unrostered defenders left out for being on a reserve list
 * with no projection (lib/injury-reserve.ts), so a search for one can say why.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { ScoringSettings } from "@/lib/league-scoring";
import { loadHiddenReserveIds } from "@/lib/injury-reserve-load";
import { RESERVE_STATUSES } from "@/lib/injury-reserve";
import { resolveLiveWeek } from "@/lib/live-week";
import { REGULAR_SEASON_WEEKS } from "@/lib/nfl-week";
import { IDP_POSITIONS } from "@/lib/site";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { idpEnabledFrom } from "@/lib/power-pulse/default-settings";
import { idpReadsFor } from "@/lib/power-pulse/idp-reads";
import { startingSlots } from "@/lib/power-pulse/lineup";
import { resolveProjectionSourceForWindow } from "@/lib/projections/source";
import { loadIdpFreeAgents, startableIdpPositions } from "@/lib/idp/free-agents";
import { DEFAULT_PLAYOFF_WEEK_START } from "@/lib/power-pulse/playoff-defaults";
import { rosteredSleeperIds, type FreeAgentOption, type ReservedFreeAgent } from "./free-agents";

/** Sorts after every ranked player, and is never printed as a rank. */
const UNRANKED_BASE = 100_000;

export type FaabDefenders = {
  players: FreeAgentOption[];
  onReserve: ReservedFreeAgent[];
};

const NONE: FaabDefenders = { players: [], onReserve: [] };

type ReserveDefenderRow = {
  id: string;
  full_name: string | null;
  position: string | null;
  eligible_positions: string[] | null;
  external_ids: unknown;
  injury_status: string | null;
};

/**
 * A reserve defender with no projection has no row in the list above to be
 * filtered out of, so they are found from the player table. A failed read
 * throws.
 */
async function loadReserveDefenders(
  admin: SupabaseClient<Database>,
  params: {
    leagueRowId: string;
    season: number;
    week: number;
    source: string;
    startable: ReadonlySet<string>;
  },
): Promise<ReservedFreeAgent[]> {
  // After the regular season there is no week to judge.
  if (params.week > REGULAR_SEASON_WEEKS || params.startable.size === 0) return [];

  const [owned, rows] = await Promise.all([
    rosteredSleeperIds(admin, params.leagueRowId),
    fetchAllRows("faab reserve defenders", (from, to) =>
      admin
        .from("players")
        .select(
          "id, full_name, position, eligible_positions, external_ids, injury_status:metadata->sleeper->>injury_status",
        )
        .in("position", [...IDP_POSITIONS])
        .in("metadata->sleeper->>injury_status", [...RESERVE_STATUSES])
        .not("team", "is", null)
        .order("id", { ascending: true })
        .range(from, to),
    ),
  ]);
  // Ownership unknown: nobody can be called a free agent.
  if (owned === null) return [];

  const free = (rows as unknown as ReserveDefenderRow[]).flatMap((row) => {
    const sleeperId = (row.external_ids as { sleeper?: unknown } | null)?.sleeper;
    if (typeof sleeperId !== "string" || owned.has(sleeperId) || !row.full_name) return [];
    const plays = [row.position ?? "", ...(row.eligible_positions ?? [])];
    if (!plays.some((p) => params.startable.has(p.toUpperCase()))) return [];
    return [{ id: row.id, name: row.full_name, sleeperId, status: row.injury_status ?? "" }];
  });

  const hidden = await loadHiddenReserveIds({
    supabase: admin,
    players: free.map((p) => ({ playerId: p.id, injuryStatus: p.status, defender: true })),
    season: params.season,
    week: params.week,
    source: params.source,
  });
  return free
    .filter((p) => hidden.has(p.id))
    .map((p) => ({ name: p.name, sleeper_id: p.sleeperId, status: p.status }));
}

export async function loadFaabDefenders(
  admin: SupabaseClient<Database>,
  leagueRowId: string,
): Promise<FaabDefenders> {
  // The settings first, and alone: they are memoised, so with the switch off
  // this returns without a single read of its own.
  const settings = await loadPowerPulseSettings(admin);
  if (!idpEnabledFrom(settings)) return NONE;
  const { data: league } = await admin
    .from("leagues")
    .select("season, roster_positions, scoring_settings, metadata")
    .eq("id", leagueRowId)
    .maybeSingle();
  if (!league) return NONE;
  const rosterPositions = Array.isArray(league.roster_positions)
    ? league.roster_positions.filter((t): t is string => typeof t === "string")
    : [];
  const reads = idpReadsFor(idpEnabledFrom(settings), rosterPositions, "pts_ppr");
  if (!reads.loadsDefenders) return NONE;

  const season = Number(league.season);
  const meta = (league.metadata ?? {}) as { settings?: { playoff_week_start?: unknown } };
  const playoffStart = Number(meta.settings?.playoff_week_start);
  // The same calendar-first week the offensive list and the bid are judged on.
  const week = await resolveLiveWeek(
    admin,
    season,
    Number.isFinite(playoffStart) && playoffStart > 0 ? playoffStart : DEFAULT_PLAYOFF_WEEK_START,
  );
  // Unknown week (no calendar and no Sleeper state): a failure, not week 1.
  if (week === null) throw new Error("FAAB defenders: NFL week unknown");
  const source = await resolveProjectionSourceForWindow({
    supabase: admin,
    season,
    fromWeek: week,
    toWeek: week,
    settings: settings.beaconProjections,
  });

  const startable = startableIdpPositions(
    startingSlots(rosterPositions, reads.slotMap),
    reads.slotMap,
  );
  const [defenders, onReserve] = await Promise.all([
    loadIdpFreeAgents(admin, {
      leagueRowId,
      season,
      week,
      source,
      scoringSettings: (league.scoring_settings ?? null) as ScoringSettings | null,
      startable,
    }),
    loadReserveDefenders(admin, { leagueRowId, season, week, source, startable }),
  ]);

  const players = (defenders ?? []).map((d, i) => ({
    slug: d.slug,
    player_id: d.playerId,
    name: d.name,
    position: d.position,
    team: d.team,
    sleeper_id: d.sleeperId,
    overall_rank: UNRANKED_BASE + i,
    position_rank: d.positionRank,
    value: null,
    unranked: true,
    injury_status: d.injuryStatus ?? null,
  }));
  return { players, onReserve };
}
