/**
 * The League Pulse masthead's inputs, from the league row and its resolved
 * format context.
 *
 * Every section page assembled this same object by hand, ten copies of it,
 * each with its own little relative-time formatter. New pages build it here;
 * the older copies can move over one at a time.
 *
 * The coverage fallbacks are words rather than "N/A", which a screen reader
 * reads as "na", "n slash a", or letter by letter. The masthead hides them when
 * coverage is "none", so they are placeholders, but a placeholder that leaks
 * should not need a second fix.
 */

import type { LeagueMastheadProps } from "@/components/league-shell";
import { hasUsableDraftId } from "@/components/league-shell/draft-job";
import {
  describeDerived,
  type LeagueContext,
  type LeagueContextEmpty,
} from "@/lib/league-format-resolution";
import { buildLeagueFormatTags, buildLeagueScoringTags } from "@/lib/league-format-tags";
import { formatRelative } from "@/lib/datetime";

/** The columns of a `leagues` row the masthead reads. */
export type MastheadLeague = {
  /** The leagues row id. Optional; when set the team slot skips its own read. */
  id?: string;
  name: string;
  metadata: unknown;
  season: number | string | null;
  total_rosters: number | null;
  status: string | null;
  roster_positions: unknown;
  scoring_settings: unknown;
  last_pulsed_at: string | null;
};

export function leagueMastheadProps(
  league: MastheadLeague,
  context: LeagueContext | LeagueContextEmpty,
  cached: boolean,
): LeagueMastheadProps {
  const avatar = (league.metadata as { avatar?: unknown } | null)?.avatar;
  const covered = context.coverage !== "none" ? context : null;
  const settings = (league.metadata as { settings?: { type?: unknown } } | null)?.settings;
  const teamSlotLeague =
    typeof league.id === "string" && league.id !== ""
      ? {
          leagueRowId: league.id,
          season: league.season ?? null,
          leagueType: Number(settings?.type ?? 0),
        }
      : undefined;
  const stored = league.metadata as {
    draft_id?: unknown;
    settings?: { last_scored_leg?: unknown };
  } | null;
  const draftLeague = {
    status: league.status,
    draft_id: stored?.draft_id,
    settings: { last_scored_leg: stored?.settings?.last_scored_leg },
  };
  const playoffWeekStart = Number(
    (league.metadata as { settings?: { playoff_week_start?: unknown } } | null)?.settings
      ?.playoff_week_start,
  );
  const season = Number(league.season);
  const bracketLeague =
    playoffWeekStart > 0 && season > 0
      ? {
          leagueRowId: teamSlotLeague?.leagueRowId ?? null,
          season,
          status: league.status,
          playoffWeekStart,
          settings: (settings ?? {}) as Record<string, unknown>,
        }
      : undefined;
  return {
    ...(bracketLeague ? { bracketLeague } : {}),
    ...(teamSlotLeague ? { teamSlotLeague } : {}),
    ...(hasUsableDraftId(draftLeague) ? { draftLeague } : {}),
    leagueName: league.name,
    avatarId: typeof avatar === "string" ? avatar : null,
    season: league.season ?? null,
    teamCount: league.total_rosters ?? null,
    status: league.status ?? null,
    formatTags: buildLeagueFormatTags({
      rosterPositions: league.roster_positions,
      scoringSettings: league.scoring_settings,
      teamCount: league.total_rosters,
    }),
    scoringTags: buildLeagueScoringTags(league.scoring_settings),
    lastUpdatedLabel: league.last_pulsed_at ? formatRelative(league.last_pulsed_at) : "never",
    cached,
    coverage: context.coverage,
    sourceDisplay: covered ? covered.sourceDisplay : "Not available",
    formatDisplay: covered ? covered.formatDisplay : "Not available",
    derivedLabel: describeDerived(context.derived),
    fallbackDisplay:
      covered && covered.coverage === "fallback" ? (covered.fallback?.derivedDisplay ?? null) : null,
    pickSourceDisplay:
      covered && covered.pickSource && covered.pickSource.slug !== covered.sourceSlug
        ? covered.pickSource.display
        : null,
  };
}
