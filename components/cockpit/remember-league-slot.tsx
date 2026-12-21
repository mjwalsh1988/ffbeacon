import { RememberLeague } from "@/components/cockpit/remember-league";
import { isSleeperLeagueId, loadCurrentLeagueId } from "@/lib/cockpit/current-league";
import { ownsRosterIn, shouldLookForRoster } from "@/lib/cockpit/remember-league-decision";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";
import { createClient } from "@/lib/supabase/server";

/**
 * Decides, on the server, whether this league page should remember the league
 * for the reader, and mounts the client piece that asks only when it should.
 *
 * LeagueShell renders this inside Suspense with no fallback, so nothing on the
 * page waits for it and it paints nothing. It makes no Sleeper request. With
 * the member home switch off it reads only the cached site layout and stops.
 * With the switch on, a league that is already the member's current one costs
 * one small read; a different league costs the stored league id and the two
 * small roster reads the league pages already share.
 *
 * The page does not hand its matched roster to the shell (most league pages
 * match it deep inside a section, if at all), so the match is made here from
 * the stored rosters. The server action repeats the check before it writes.
 */
export async function RememberLeagueSlot({
  sleeperLeagueId,
  viewer,
  announce = false,
}: {
  sleeperLeagueId: string;
  viewer: SleeperViewer | null;
  announce?: boolean;
}) {
  const decision = await decide(sleeperLeagueId, viewer);
  if (!decision.mount) return null;
  return (
    <RememberLeague
      sleeperLeagueId={sleeperLeagueId}
      currentLeagueId={decision.currentLeagueId}
      announceName={announce ? decision.leagueName : null}
    />
  );
}

type Decision =
  | { mount: false }
  | { mount: true; currentLeagueId: string | null; leagueName: string | null };

async function decide(sleeperLeagueId: string, viewer: SleeperViewer | null): Promise<Decision> {
  try {
    if (!viewer || viewer.source !== "saved" || !viewer.sleeperUserId) return { mount: false };
    if (!isSleeperLeagueId(sleeperLeagueId)) return { mount: false };

    const layout = await loadSiteLayout();
    if (!layout.cockpit.memberHome) return { mount: false };

    const supabase = await createClient();
    const currentLeagueId = await loadCurrentLeagueId(supabase);
    if (
      !shouldLookForRoster({
        switchOn: layout.cockpit.memberHome,
        viewer,
        sleeperLeagueId,
        currentLeagueId,
      })
    ) {
      return { mount: false };
    }

    const { data: league } = await supabase
      .from("leagues")
      .select("id, name")
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle();
    if (!league) return { mount: false };

    const candidates = await loadViewerCandidates(supabase, league.id);
    if (!ownsRosterIn(candidates, viewer.sleeperUserId)) return { mount: false };

    return { mount: true, currentLeagueId, leagueName: league.name ?? null };
  } catch {
    // Remembering a league is a convenience. It never breaks a league page.
    return { mount: false };
  }
}
