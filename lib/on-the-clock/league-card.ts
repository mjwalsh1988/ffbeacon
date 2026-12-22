/**
 * One Sleeper league object to one On The Clock league card. Shared by the
 * leagues lookup route (a fresh Sleeper answer) and the league Draft page (the
 * league object stored in leagues.metadata), so both describe a league the same
 * way. Pure: no request, database or Sleeper access. The format candidates come
 * from the caller (ffbeaconFormatCandidates). Sorting, the per-stage cap, the
 * user lookup and rate limiting belong to the caller too.
 */

import { detectLeagueFormat } from "@/lib/on-the-clock/format-detect";
import { deriveKeeperStyle, type FormatCandidate } from "@/lib/sleeper-to-format";
import { categorizeLeague } from "@/lib/league-category";
import type { SleeperLeague } from "@/lib/sleeper";
import type { LeagueCard } from "@/lib/on-the-clock/types";

/** Picker stage for a Sleeper league status. Anything past pre_draft/drafting
 * (in_season, complete, post_season, ...) means the draft already happened. */
export function stageOf(status: string): LeagueCard["stage"] {
  if (status === "drafting") return "drafting";
  if (status === "pre_draft") return "pre_draft";
  return "completed";
}

/** The card for a league, or null when it has no usable draft_id. */
export function buildLeagueCard(
  league: SleeperLeague,
  formatCandidates: FormatCandidate[],
): LeagueCard | null {
  if (typeof league.draft_id !== "string" || league.draft_id.length === 0) return null;
  const detected = detectLeagueFormat(league, formatCandidates);
  return {
    leagueId: league.league_id,
    draftId: league.draft_id,
    season: league.season,
    name: league.name,
    totalRosters: league.total_rosters,
    avatar: league.avatar ?? null,
    draftStatus: league.status,
    stage: stageOf(league.status),
    formatSlug: detected?.slug ?? null,
    formatLabel: detected?.label ?? null,
    formatDerivedLabel: detected?.derivedLabel ?? null,
    formatIsClosest: detected?.isClosest ?? false,
    // Sleeper's own league type, kept separate from the format slug. The slug
    // prices a keeper league off the redraft board, which is right, but the
    // room's copy has to be able to call it a keeper league.
    keeperStyle: deriveKeeperStyle(league),
    // The picker's type toggles read this rather than re-deriving a bucket
    // from a label, so a chip means the same thing here as everywhere else
    // on the site.
    categoryKey: categorizeLeague(league),
  };
}
