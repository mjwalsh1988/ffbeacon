import "server-only";

/**
 * What an order remembers about the team it is for.
 *
 * Shared by the customer checkout and the admin's complimentary order, so both
 * store the same shape. The order row keeps only the Blueprint's overall grade,
 * because its customer can read it and may not be a member. The whole view is returned beside the context
 * for the caller to save to order_admin_snapshots (see order-snapshot.ts), so
 * Michael reviews what was true at order time; it is read from the cache and never
 * built here. Format comes from the league and source from the reader, through
 * `resolveLeagueContext`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { readCachedBlueprint } from "@/lib/league-blueprint/cache";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { leaguePath } from "@/lib/league-links";
import { LEAGUE_CORE_COLUMNS, type LeagueCoreRow } from "@/lib/league-pulse";
import { loadRosters } from "@/lib/power-pulse/load";
import type { PublicSharePayload } from "@/lib/signal-check/types";
import type { SleeperLeague } from "@/lib/sleeper";
import { isChoppedLeague } from "@/lib/chopped/league";
import { tradeLine } from "./describe";
import { blueprintBlock } from "./team-eligibility";
import type { TeamReviewContext, TradeReviewContext } from "./types";

type Client = SupabaseClient<Database>;

const SHARE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The trade, read from the saved Signal Check row by its share id. A private
 * save belongs to the reader who made it; a public one may be ordered on by
 * anyone holding the link, which is what a share link is for. Null when there is
 * no such row, or it is someone else's private copy.
 */
export async function buildTradeReviewContext(
  admin: Client,
  shareId: string,
  userId: string | null,
): Promise<TradeReviewContext | null> {
  if (!SHARE_ID.test(shareId)) return null;
  const { data, error } = await admin
    .from("signal_check_analyses")
    .select("id, public_share_id, public_payload, is_public, user_id, format_slug")
    .eq("public_share_id", shareId)
    .maybeSingle();
  if (error) console.error("[orders] trade read failed", error.message);
  if (!data || !data.public_payload) return null;
  if (!data.is_public && data.user_id !== userId) return null;

  const trade = data.public_payload as unknown as PublicSharePayload;
  return {
    kind: "trade-review",
    shareId: data.public_share_id,
    analysisId: data.id,
    formatSlug: data.format_slug,
    isPublic: data.is_public,
    summary: tradeLine(trade),
    trade,
    links: {
      share: data.is_public ? `/tools/trade-calculator/v/${data.public_share_id}` : null,
      calculator: "/tools/trade-calculator",
    },
  };
}

/**
 * Whether the share page stored on an order has since been turned off. A failed
 * read is false, so the stored link stays rather than being called gone.
 */
export async function shareTurnedOff(admin: Client, shareId: string): Promise<boolean> {
  try {
    const { data, error } = await admin
      .from("signal_check_analyses")
      .select("is_public")
      .eq("public_share_id", shareId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return !data?.is_public;
  } catch (err) {
    console.error("[orders] share link state read failed", err);
    return false;
  }
}

export function reviewLinks(sleeperLeagueId: string, rosterId: number): TeamReviewContext["links"] {
  return {
    blueprint: leaguePath(sleeperLeagueId, `/game-plan?roster=${rosterId}`),
    overview: leaguePath(sleeperLeagueId),
    lineups: leaguePath(sleeperLeagueId, `/lineups?roster=${rosterId}`),
    tradeIdeas: leaguePath(sleeperLeagueId, "/trade-ideas"),
  };
}

/** The stored league row. An order never syncs a league. */
export async function readLeagueRow(
  admin: Client,
  sleeperLeagueId: string,
): Promise<LeagueCoreRow | null> {
  const { data, error } = await admin
    .from("leagues")
    .select(LEAGUE_CORE_COLUMNS)
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  if (error) console.error("[orders] league read failed", error.message);
  return (data as unknown as LeagueCoreRow | null) ?? null;
}

export const TEAM_HAS_NO_REVIEW =
  "This team is out of the league or has no players, so there is no review to order for it.";
export const TEAM_NOT_CHECKED = "We could not check that team. Try again in a moment.";

/**
 * Why a team review cannot be sold for this roster: null when it can, "missing"
 * when the roster is not in the league, else the sentence to show. A failed
 * roster read refuses; it never sells.
 */
export async function teamReviewRefusal(
  admin: Client,
  league: LeagueCoreRow,
  rosterId: number,
): Promise<string | null> {
  let rosters;
  try {
    rosters = await loadRosters(admin, league.id);
  } catch (error) {
    console.error("[orders] roster read failed", error);
    return TEAM_NOT_CHECKED;
  }
  const roster = rosters.find((r) => r.sleeperRosterId === rosterId);
  if (!roster) return "missing";
  const settings = (league.metadata as unknown as SleeperLeague | null)?.settings;
  const chopped = isChoppedLeague(settings, rosters.map((r) => r.eliminatedWeek ?? null));
  const block = blueprintBlock(chopped, {
    eliminatedWeek: roster.eliminatedWeek,
    playerCount: roster.playerSleeperIds.length,
  });
  return block ? TEAM_HAS_NO_REVIEW : null;
}

export type TeamReviewBuild = {
  /** What goes on the order row. */
  context: TeamReviewContext;
  /** For order_admin_snapshots only; null when no Game Plan was cached. */
  blueprintView: BlueprintView | null;
};

/** The team, or null when the roster is not in that league. */
export async function buildTeamReviewContext(
  admin: Client,
  league: LeagueCoreRow,
  rosterId: number,
  sourceSlug: string | null,
): Promise<TeamReviewBuild | null> {
  const rosters = await loadRosters(admin, league.id);
  const roster = rosters.find((r) => r.sleeperRosterId === rosterId);
  if (!roster) return null;

  const resolved = await resolveLeagueContext(
    admin,
    league.metadata as unknown as SleeperLeague,
    sourceSlug,
  );
  const season = String(league.season);
  const cached =
    resolved.coverage === "none"
      ? null
      : await readCachedBlueprint(admin, {
          leagueRowId: league.id,
          rosterId,
          season,
          source: resolved.sourceSlug,
        });

  const context: TeamReviewContext = {
    kind: "team-review",
    sleeperLeagueId: league.sleeper_league_id,
    leagueRowId: league.id,
    leagueName: league.name,
    season,
    totalRosters: league.total_rosters ?? rosters.length,
    rosterId,
    teamName: roster.teamName,
    ownerHandle: roster.ownerHandle,
    formatSlug: resolved.formatSlug,
    formatDisplay: "formatDisplay" in resolved ? resolved.formatDisplay : "Unmatched",
    sourceSlug: resolved.sourceSlug,
    sourceDisplay: resolved.sourceDisplay,
    blueprint: cached
      ? {
          generatedAt: cached.generatedAt,
          overall: cached.view.standing.overall,
          modelVersion: cached.modelVersion,
        }
      : null,
    links: reviewLinks(league.sleeper_league_id, rosterId),
  };
  return { context, blueprintView: cached?.view ?? null };
}
