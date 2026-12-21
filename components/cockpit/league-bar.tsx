import { LeagueBarStrip } from "@/components/cockpit/league-bar-strip";
import { loadCurrentLeague, type CurrentLeague } from "@/lib/cockpit/current-league";
import { decideLeagueBar, type LeagueBarAction } from "@/lib/cockpit/league-bar";
import { loadSavedSleeperHandle } from "@/lib/sleeper-handle/resolve";
import type { SavedSleeperHandle } from "@/lib/sleeper-handle/types";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { createClient } from "@/lib/supabase/server";

/**
 * A tool page's own extra link for the bar, such as "Use {league name}". It is
 * asked for only once the bar is going to show, so a page pays for it only for
 * a member with a current league. Return null for no extra link. It must read
 * stored rows only: the bar makes no Sleeper request.
 */
export type LeagueBarActionResolver = (
  league: CurrentLeague,
  handle: SavedSleeperHandle,
) => LeagueBarAction | null | Promise<LeagueBarAction | null>;

/**
 * The league bar on a tool page (cockpit spec, Part 7.6, CK-T140): "Working in
 * {league name}" for a signed-in member with a saved handle and a current
 * league. Nothing at all for a guest, a member with nothing saved, a member
 * with no current league, and whenever the member home switch is off.
 *
 * Mount it as <Suspense fallback={null}><LeagueBar /></Suspense> so it never
 * holds the tool.
 *
 * Zero Sleeper requests. The switch is checked first, so the off state costs
 * only the cached layout read. Then two stored reads the tool pages mostly
 * share already: the saved handle (loadSavedSleeperHandle, which never starts
 * a Sleeper lookup, unlike resolveHandleGate) and the current league.
 *
 * The current league is a hint. The bar names it and links to it, nothing more.
 */
export async function LeagueBar({ resolveAction }: { resolveAction?: LeagueBarActionResolver }) {
  try {
    const layout = await loadSiteLayout();
    if (!layout.cockpit.memberHome) return null;

    const supabase = await createClient();
    const handle = await loadSavedSleeperHandle(supabase);
    if (!handle) return null;

    const currentLeague = await loadCurrentLeague(supabase);
    if (!currentLeague) return null;

    let action: LeagueBarAction | null = null;
    if (resolveAction) {
      try {
        action = await resolveAction(currentLeague, handle);
      } catch {
        // The extra link is a convenience. Without it the plain strip shows.
        action = null;
      }
    }

    const view = decideLeagueBar({
      switchOn: layout.cockpit.memberHome,
      hasSavedHandle: true,
      currentLeague,
      action,
    });
    if (!view) return null;
    return <LeagueBarStrip view={view} />;
  } catch {
    // The bar is a convenience. It never breaks a tool page.
    return null;
  }
}
