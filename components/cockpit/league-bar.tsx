import { LeagueBarStrip } from "@/components/cockpit/league-bar-strip";
import { loadCurrentLeague, type CurrentLeague } from "@/lib/cockpit/current-league";
import { decideLeagueBar, type LeagueBarAction } from "@/lib/cockpit/league-bar";
import { ownsRosterIn } from "@/lib/cockpit/remember-league-decision";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import type { ViewerCandidate } from "@/lib/league-viewer";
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
  /** The league's stored rosters, already read for the ownership check. */
  candidates: readonly ViewerCandidate[],
) => LeagueBarAction | null | Promise<LeagueBarAction | null>;

/**
 * The league bar on a tool page (cockpit spec, Part 7.6, CK-T140): "Working in
 * {league name}" for a signed-in member with a saved handle and a current
 * league they still hold a roster in. Nothing at all for a guest, a member
 * with nothing saved, a handle with no Sleeper user id, a member with no
 * current league, a member who has left that league, and whenever the member
 * home switch is off.
 *
 * Mount it as <Suspense fallback={null}><LeagueBar /></Suspense> so it never
 * holds the tool.
 *
 * Zero Sleeper requests. The switch is checked first, so the off state costs
 * only the cached layout read. Then the saved handle (loadSavedSleeperHandle,
 * which never starts a Sleeper lookup, unlike resolveHandleGate) and the
 * current league, read together, then the league's stored rosters
 * (loadViewerCandidates, memoized per request, so a page that reads them too
 * shares the one read).
 *
 * The current league is a hint (D7), so it is re-derived here: the bar shows
 * only while the stored rosters say the member is in the league. It names the
 * league and links to it, nothing more.
 */
export async function LeagueBar({
  resolveAction,
  tradeLine = false,
}: {
  resolveAction?: LeagueBarActionResolver;
  /**
   * Add the trade calculator line (CK-T224). It shows only while the league
   * jobs switch is also on and the one trade builder switch is off, and uses the same current league and ownership
   * check as the strip, so it costs no read of its own.
   */
  tradeLine?: boolean;
}) {
  try {
    const layout = await loadSiteLayout();
    if (!layout.cockpit.memberHome) return null;

    const supabase = await createClient();
    // Independent reads of the reader's own row, so they go together.
    const [handle, currentLeague] = await Promise.all([
      loadSavedSleeperHandle(supabase),
      loadCurrentLeague(supabase),
    ]);
    if (!handle || !currentLeague) return null;
    // Ownership is proved by the Sleeper user id alone. A handle saved without
    // one shows no bar: a display name is not proof.
    const sleeperUserId = handle.sleeperUserId;
    if (!sleeperUserId) return null;

    // The hint is re-derived every time it is read (D7): the member must still
    // hold a roster in the league, by the STORED rosters. A member who left
    // the league stops seeing it here. A failed read is an empty list, which
    // shows no bar.
    const candidates = await loadViewerCandidates(supabase, currentLeague.leagueRowId);
    if (!ownsRosterIn(candidates, sleeperUserId)) return null;

    let action: LeagueBarAction | null = null;
    if (resolveAction) {
      try {
        action = await resolveAction(currentLeague, handle, candidates);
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
      // CK-T259: with the one trade builder on, the trade calculator opens in
      // league mode in place, so the line that sent the member elsewhere goes.
      tradeLineOn:
        tradeLine && layout.cockpit.leagueJobs === true && layout.cockpit.oneBuilder !== true,
    });
    if (!view) return null;
    return <LeagueBarStrip view={view} />;
  } catch {
    // The bar is a convenience. It never breaks a tool page.
    return null;
  }
}
