import { mastheadTeamStrip, type MastheadTeam } from "@/lib/cockpit/masthead-team-decision";
import { loadSearchedTeamStatuses } from "@/lib/league-team-status-data";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { matchViewerRoster, rosterOwnedBy } from "@/lib/league-viewer";
import { resolveSourceSlug } from "@/lib/preferences";
import { deriveStatusVariant } from "@/lib/sleeper-to-format";
import type { SleeperLeague } from "@/lib/sleeper";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { createClient } from "@/lib/supabase/server";

/**
 * The reader's own team in the league masthead (cockpit CK-T206): "Your team",
 * its name, its record and its status word.
 *
 * LeagueShell renders this inside Suspense with no fallback, so the page never
 * waits on it. It makes no Sleeper request and computes nothing: the roster
 * match, the name and the record come from the stored rows, and the status word
 * comes from loadSearchedTeamStatuses, which reads only the cached Power Pulse
 * rows and never starts a sync. With the league jobs switch off it reads the
 * cached site layout and stops. Any failure paints nothing.
 *
 * Reads, in order: the site layout; the leagues row (skipped when the page
 * passes its own row facts as the league prop); the viewer candidates (shared
 * per request); the rosters row; the owner's league_users row (rosters has no
 * foreign key to league_users, so the two stay separate reads); the source
 * slug; the cached team statuses.
 *
 * The slot does not know a page's ?roster= and does not try to read it. It
 * matches the way matchViewerRoster does for the page by default: Sleeper user
 * id against owner and co-owners, then the handle against the owners' names,
 * and only when no owner has that name, against the co-owners' names.
 */
export async function MastheadTeamSlot({
  sleeperLeagueId,
  viewer,
  league: knownLeague,
}: {
  sleeperLeagueId: string;
  viewer: SleeperViewer | null;
  /** The page's own league row facts. When given, the slot skips its leagues read. */
  league?: { leagueRowId: string; season: number | string | null; leagueType: number };
}) {
  const team = await load(sleeperLeagueId, viewer, knownLeague);
  if (!team) return null;
  // Ordinary text, not a live region. One text node per figure.
  return (
    <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-base text-ink">
      <span className="ss-label font-semibold text-ink-subtle">Your team</span>
      <span className="font-bold">{team.teamName}</span>
      {team.record && <span className="font-mono text-sm">{`Record ${team.record}`}</span>}
      {team.status && <span className="ss-tag">{team.status}</span>}
    </p>
  );
}

async function load(
  sleeperLeagueId: string,
  viewer: SleeperViewer | null,
  knownLeague?: { leagueRowId: string; season: number | string | null; leagueType: number },
): Promise<MastheadTeam | null> {
  try {
    if (!viewer) return null;
    const layout = await loadSiteLayout();
    if (!layout.cockpit.leagueJobs) return null;

    const supabase = await createClient();
    let league: { id: string; season: number | string | null; league_type: number | string | null };
    if (knownLeague) {
      league = {
        id: knownLeague.leagueRowId,
        season: knownLeague.season,
        league_type: knownLeague.leagueType,
      };
    } else {
      const { data } = await supabase
        .from("leagues")
        .select("id, season, league_type:metadata->settings->>type")
        .eq("sleeper_league_id", sleeperLeagueId)
        .maybeSingle();
      if (!data) return null;
      league = data as typeof league;
    }

    const candidates = await loadViewerCandidates(supabase, league.id);
    const rosterId = matchViewerRoster(
      candidates,
      viewer.username,
      null,
      viewer.sleeperUserId,
    );
    if (rosterId === null) return null;

    const { data: roster } = await supabase
      .from("rosters")
      .select("owner_user_id, co_owners, wins, losses, ties")
      .eq("league_id", league.id)
      .eq("sleeper_roster_id", rosterId)
      .maybeSingle();
    if (!roster) return null;

    let teamName: string | null = null;
    if (roster.owner_user_id) {
      const { data: owner } = await supabase
        .from("league_users")
        .select("team_name, display_name")
        .eq("league_id", league.id)
        .eq("sleeper_user_id", roster.owner_user_id)
        .maybeSingle();
      teamName = owner?.team_name || owner?.display_name || null;
    }
    teamName ??= `Team ${rosterId}`;

    // The status word, from the cache only. Nothing held means nothing shown.
    let statusLabel: string | null = null;
    // The reader's own id when this roster is theirs. A reader matched by
    // handle alone is asked about through the owner, else a co-owner.
    const coOwnerId = Array.isArray(roster.co_owners)
      ? roster.co_owners.find((c): c is string => typeof c === "string")
      : undefined;
    const statusUserId =
      viewer.sleeperUserId && rosterOwnedBy(roster, viewer.sleeperUserId)
        ? viewer.sleeperUserId
        : (roster.owner_user_id ?? coOwnerId);
    if (statusUserId) {
      const source = await resolveSourceSlug(supabase, undefined);
      const variant = deriveStatusVariant({
        settings: { type: Number(league.league_type ?? 0) },
      } as unknown as SleeperLeague);
      const statuses = await loadSearchedTeamStatuses(
        supabase,
        [sleeperLeagueId],
        statusUserId,
        Number(league.season),
        source.slug,
        { [sleeperLeagueId]: variant },
      );
      const summary = statuses.get(sleeperLeagueId);
      // The summary is for that account's one roster in the league. It counts
      // only when that is the roster the reader was matched to.
      if (summary && summary.sleeperRosterId === rosterId) {
        statusLabel = summary.status?.label ?? null;
      }
    }

    return mastheadTeamStrip({
      switchOn: true,
      viewer,
      roster: {
        teamName,
        wins: roster.wins,
        losses: roster.losses,
        ties: roster.ties,
      },
      statusLabel,
    });
  } catch {
    // A convenience strip never breaks a league page.
    return null;
  }
}
