import "server-only";

import { unstable_cache } from "next/cache";
import type {
  BuilderPick,
  BuilderPlayer,
  BuilderTeam,
} from "@/components/trade-ideas/trade-builder";
import { CACHE_TAGS, CACHE_TTL } from "@/lib/cache-tags";
import { loadLatestPickSnapshot } from "@/lib/draft-pick-snapshot";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { buildPickPositionResolver, NO_PICK_POSITIONS } from "@/lib/league-pick-position";
import { isLeaguePulseFresh } from "@/lib/league-pulse";
import { matchViewerRoster } from "@/lib/league-viewer";
import { loadLeagueTeamCards, type TeamCardData } from "@/lib/league-view-data";
import { idpEnabledFrom } from "@/lib/power-pulse/default-settings";
import { idpReadsFor } from "@/lib/power-pulse/idp-reads";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import {
  FFBEACON_SOURCE_SLUG,
  PICK_FALLBACK_SOURCE_SLUG,
  resolveFormat,
  supportedFormatCandidates,
} from "@/lib/signal-check/format";
import { loadSignalCheckSettings } from "@/lib/signal-check/settings";
import type { ResolvedFormat } from "@/lib/signal-check/types";
import { isDefender } from "@/lib/site";
import type { SleeperLeague } from "@/lib/sleeper";
import { loadSleeperHandleForUser } from "@/lib/sleeper-handle/resolve";
import type { SavedSleeperHandle } from "@/lib/sleeper-handle/types";
import {
  deriveLeagueFormat,
  mapToFormatSlug,
  pickClosestSupportedFormat,
} from "@/lib/sleeper-to-format";
import { createAdminClient, createCachedReadClient, createClient } from "@/lib/supabase/server";
import { formatTeamLabel } from "@/lib/team-label";
import { formatPickLabel } from "@/lib/trade-ideas/pick-label";

/**
 * One league for the trade calculator, from stored rows only.
 *
 * ZERO SLEEPER REQUESTS here. A page load brings the league up to date first
 * (resolve-calculator-league.ts), and `rostersFresh` says whether what was read
 * is inside the cache window. loadTradeFinderLeague asks Sleeper for the NFL week
 * so it can load projections; this screen shows none, so it lists the rosters
 * here instead and every `projPoints` is null.
 *
 * The board is the league's own format on FF Beacon values, the source Signal
 * Check prices on, so the running totals and the verdict agree.
 *
 * It offers the same players and picks as the Trade Ideas builder
 * (app/leagues/[league_id]/trade-ideas/page.tsx), so a trade built here still
 * reads there.
 *
 * Throws on a failed read. Null means only "this league is not stored".
 */

/** The shared builder's player, plus the id the result needs for a headshot. */
export type CalculatorPlayer = BuilderPlayer & { sleeperId: string };

/** Assignable to BuilderTeam, so it can be handed straight to the builder. */
export type CalculatorTeam = Omit<BuilderTeam, "players"> & { players: CalculatorPlayer[] };

export type CalculatorLeagueFormat = {
  slug: string;
  display: string;
  sourceDisplay: string;
  /** Set when this is only the closest board to the league's own scoring. */
  closestMatch: {
    /** The league's real scoring, in words. */
    leagueFormatDisplay: string;
  } | null;
};

export type CalculatorLeague = {
  sleeperLeagueId: string;
  leagueName: string;
  /** Null when FF Beacon prices no board for this league. `teams` is then empty. */
  format: CalculatorLeagueFormat | null;
  isDynasty: boolean;
  allowPicks: boolean;
  acceptsDefenders: boolean;
  /**
   * An asset nobody prices carries `noValue: true`, and its `value` of 0 is a
   * placeholder for the totals. Print "No market value", never the 0.
   */
  teams: CalculatorTeam[];
  /** The reader's own roster, or null when it is not known. */
  myRosterId: number | null;
};

export type StoredCalculatorLeague = CalculatorLeague & {
  /** The last sync finished inside the league cache window, or the season is frozen. */
  rostersFresh: boolean;
};

export type CalculatorReader = {
  /** A Sleeper name to look for among the league's stored members. */
  username?: string | null;
  /** A Sleeper user id the caller already holds. Exact, so it beats the name. */
  sleeperUserId?: string | null;
  /** The signed-in reader's own account id, from the session and never the request. */
  userId?: string | null;
  /** That account's saved handle if the caller has read it. Left out, it is read here. */
  savedHandle?: SavedSleeperHandle | null;
};

const PICK_POSITIONS = ["early", "mid", "late"] as const;

function knownPosition(value: string | undefined): (typeof PICK_POSITIONS)[number] | null {
  return PICK_POSITIONS.find((p) => p === value) ?? null;
}

/** Newest pick prices, keyed season|round|position. Public, so cached for everyone. */
async function loadPickValues(formatConfigId: string, source: string): Promise<Record<string, number>> {
  return unstable_cache(
    async () => {
      const { rows } = await loadLatestPickSnapshot(createCachedReadClient(), formatConfigId, source);
      const out: Record<string, number> = {};
      for (const row of rows) out[`${row.season}|${row.round}|${row.pick_position}`] = row.value;
      return out;
    },
    ["trade-builder:pick-values", formatConfigId, source],
    { revalidate: CACHE_TTL.hourly, tags: [CACHE_TAGS.playerValues] },
  )();
}

/** FF Beacon's pick prices, or KTC's when it has none, as Signal Check does. */
async function loadBoardPickValues(formatConfigId: string): Promise<Record<string, number>> {
  const own = await loadPickValues(formatConfigId, FFBEACON_SOURCE_SLUG);
  return Object.keys(own).length > 0
    ? own
    : loadPickValues(formatConfigId, PICK_FALLBACK_SOURCE_SLUG);
}

/** A named reader wins over the saved handle, as a shared link does elsewhere. */
async function findMyRosterId(
  cards: TeamCardData[],
  admin: ReturnType<typeof createAdminClient>,
  reader: CalculatorReader,
): Promise<number | null> {
  if (reader.username?.trim() || reader.sleeperUserId?.trim()) {
    return matchViewerRoster(cards, reader.username, null, reader.sleeperUserId);
  }
  if (!reader.userId) return null;
  const saved =
    reader.savedHandle === undefined
      ? await loadSleeperHandleForUser(admin, reader.userId)
      : reader.savedHandle;
  if (!saved) return null;
  // Stored members carry a display name and a saved handle is a username, so
  // both are tried when no id settles it.
  return (
    matchViewerRoster(cards, saved.username, null, saved.sleeperUserId) ??
    matchViewerRoster(cards, saved.displayName, null)
  );
}

/**
 * The board lib/trade-finder-grade.ts grades this league on: its exact format
 * when FF Beacon prices it, else the closest one an admin has not disabled.
 */
async function resolveGradeFormat(
  admin: ReturnType<typeof createAdminClient>,
  sleeperLeague: SleeperLeague,
): Promise<ResolvedFormat | null> {
  const derived = deriveLeagueFormat(sleeperLeague);
  const exactSlug = mapToFormatSlug(derived);
  const exact = exactSlug ? await resolveFormat(admin, exactSlug) : null;
  if (exact) return exact;
  const settings = await loadSignalCheckSettings(admin);
  const candidates = await supportedFormatCandidates(admin, settings);
  const closest = pickClosestSupportedFormat(derived, candidates);
  return closest ? resolveFormat(admin, closest.slug) : null;
}

export async function loadCalculatorLeague(
  sleeperLeagueId: string,
  reader: CalculatorReader = {},
): Promise<StoredCalculatorLeague | null> {
  const supabase = await createClient();
  const { data: league, error } = await supabase
    .from("leagues")
    .select(
      "id, sleeper_league_id, name, season, status, roster_positions, metadata, last_pulsed_at, pulse_status, frozen_at",
    )
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  if (error) throw new Error(`calculator league: league read failed: ${error.message}`);
  if (!league) return null;

  const sleeperLeague = (league.metadata ?? {}) as unknown as SleeperLeague;
  const context = await resolveLeagueContext(supabase, sleeperLeague, FFBEACON_SOURCE_SLUG);
  const isDynasty = context.derived.league_type === "dynasty";
  const base = {
    sleeperLeagueId: league.sleeper_league_id,
    leagueName: league.name,
    isDynasty,
    allowPicks: isDynasty,
    // A frozen past season is final, so it is never out of date.
    rostersFresh: Boolean(league.frozen_at) || isLeaguePulseFresh(league),
  };
  const noBoard = { ...base, format: null, acceptsDefenders: false, teams: [], myRosterId: null };
  // The resolver falls to another source when FF Beacon is switched off. Signal
  // Check does not, so that board would disagree with the verdict.
  if (context.coverage === "none" || context.sourceSlug !== FFBEACON_SOURCE_SLUG) return noBoard;

  const admin = createAdminClient();
  const format = await resolveGradeFormat(admin, sleeperLeague);
  if (!format) return noBoard;
  const [cards, pickValues, pickPositions, pulseSettings] = await Promise.all([
    loadLeagueTeamCards(
      supabase,
      league.id,
      format.configId,
      context.sourceSlug,
      league.season != null ? String(league.season) : null,
      league.status ?? null,
      isDynasty,
    ),
    isDynasty
      ? loadBoardPickValues(format.configId)
      : Promise.resolve<Record<string, number>>({}),
    isDynasty ? buildPickPositionResolver(supabase, league.id) : NO_PICK_POSITIONS,
    loadPowerPulseSettings(admin),
  ]);

  const rosterPositions = Array.isArray(league.roster_positions)
    ? league.roster_positions.filter((t): t is string => typeof t === "string")
    : [];
  const acceptsDefenders = idpReadsFor(
    idpEnabledFrom(pulseSettings),
    rosterPositions,
    "pts_ppr",
  ).loadsDefenders;

  const teams = cards.map((card): CalculatorTeam => {
    const players = card.players
      .map((p): CalculatorPlayer => {
        const value = Number(card.trends[p.id]?.current_value ?? 0);
        const priced = Number.isFinite(value) && value > 0;
        return {
          playerId: p.id,
          sleeperId: p.sleeper_id,
          name: p.full_name,
          position: (p.position ?? "").toUpperCase(),
          team: p.team,
          value: priced ? value : 0,
          ...(priced ? {} : { noValue: true }),
          projPoints: null,
        };
      })
      .filter((p) => !p.noValue || (acceptsDefenders && isDefender(p.position)));

    // The same placing and pricing rule as lib/trade-finder-data.ts: a stored
    // position, then the league's draft order or projected finish, then "mid".
    const allPicks = (isDynasty ? card.draftPicks : []).map((pick): BuilderPick => {
      const season = Number(pick.season);
      const round = Number(pick.round);
      const originalRosterId = Number(pick.original_roster_id);
      const stored = knownPosition(pick.pick_position);
      const placed = pickPositions.resolve(originalRosterId, season);
      const pickPosition = stored ?? placed?.position ?? "mid";
      const value =
        pickValues[`${season}|${round}|${pickPosition}`] ?? pickValues[`${season}|${round}|mid`] ?? 0;
      const priced = Number.isFinite(value) && value > 0;
      const isOwnPick = originalRosterId === card.sleeperRosterId;
      const shape = {
        season,
        round,
        pickPosition,
        originalRosterId,
        isOwnPick,
        originalOwnerHandle: isOwnPick
          ? null
          : (card.rosterIdToOwnerUsername[originalRosterId] ?? null),
        originalTeamName: isOwnPick ? null : (card.rosterIdToTeamName[originalRosterId] ?? null),
      };
      return {
        ...shape,
        positionEstimated: stored ? false : (placed?.estimated ?? true),
        label: formatPickLabel(shape),
        value: priced ? value : 0,
        ...(priced ? {} : { noValue: true }),
      };
    });
    // No source prices round 5 or later, so those stay with no value.
    const picks = allPicks.filter((p) => !p.noValue || p.round >= 5);

    return {
      rosterId: card.sleeperRosterId,
      teamName: formatTeamLabel({
        teamName: card.teamName,
        username: card.ownerSleeperUsername,
        sleeperRosterId: card.sleeperRosterId,
      }),
      ownerHandle: card.ownerSleeperUsername,
      players,
      picks,
    };
  });

  return {
    ...base,
    format: {
      slug: format.slug,
      display: format.display,
      sourceDisplay: context.sourceDisplay,
      closestMatch: context.fallback
        ? { leagueFormatDisplay: context.fallback.derivedDisplay }
        : null,
    },
    acceptsDefenders,
    teams,
    myRosterId: await findMyRosterId(cards, admin, reader),
  };
}
