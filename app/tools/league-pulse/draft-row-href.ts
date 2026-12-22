import { defaultJobFor, defaultSectionFor } from "@/components/league-shell/jobs";
import { leagueRowHref, leagueSectionHref } from "@/lib/league-links";

/**
 * The Open link of a league list row that may have a Draft job (spec D4).
 * `draftJob` is true only for a league whose Draft job is showing; without it,
 * or with `phaseLinks` off, this is exactly leagueRowHref.
 */
export function draftRowHref(
  league: Parameters<typeof leagueRowHref>[0],
  linkUsername: string | null,
  phaseLinks: boolean,
  draftJob: boolean,
): string {
  if (phaseLinks && draftJob) {
    return leagueSectionHref(
      league.league_id,
      defaultSectionFor(defaultJobFor(league, "job")),
      null,
    );
  }
  return leagueRowHref(league, linkUsername, phaseLinks);
}
