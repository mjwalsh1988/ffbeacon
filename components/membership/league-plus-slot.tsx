/**
 * The one ad slot at the end of a league page (docs/beacon-plus-design.md 4.8).
 * LeagueShell renders it; no page places its own ad. The overview block is not
 * drawn here: it keeps its own place on the overview page.
 */

import type { LeagueTabId } from "@/components/league-shell/nav-items";
import { reviewHref } from "@/components/commerce/review-href";
import { isChoppedLeague } from "@/lib/chopped/league";
import { tierOf } from "@/lib/commerce/public-offer";
import { blueprintBlock } from "@/lib/commerce/team-eligibility";
import { leagueHref } from "@/lib/league-links";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { matchViewerRoster } from "@/lib/league-viewer";
import { loadAdReader, loadAdWindow, loadCheapestReview } from "@/lib/membership/ad-state";
import { LEAGUE_TAB_OFFERS, offerFor } from "@/lib/membership/offers";
import { loadRosters } from "@/lib/power-pulse/load";
import { viewerLinkUsername, type SleeperViewer } from "@/lib/sleeper-handle/types";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { PlusLeagueNote } from "./plus-league-note";
import { ReviewLeagueNote } from "./review-league-note";

/**
 * True when the team this page acts for has no Game Plan to open: it was chopped
 * or holds no players. The overview applies the same rule to its own block. A
 * failed read is true, so nothing is offered on a guess.
 */
async function viewerHasNoGamePlan(sleeperLeagueId: string, viewer: SleeperViewer | null): Promise<boolean> {
  if (!viewer) return false;
  try {
    const supabase = await createClient();
    const { data: league, error } = await supabase
      .from("leagues")
      .select("id, settings:metadata->settings")
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!league) return true;
    const [candidates, rosters] = await Promise.all([
      loadViewerCandidates(supabase, league.id),
      loadRosters(createAdminClient(), league.id),
    ]);
    const own = matchViewerRoster(candidates, viewer.username, null, viewer.sleeperUserId);
    const roster = rosters.find((r) => r.sleeperRosterId === own);
    if (!roster) return false;
    const chopped = isChoppedLeague(
      league.settings as Parameters<typeof isChoppedLeague>[0],
      rosters.map((r) => r.eliminatedWeek ?? null),
    );
    const team = { eliminatedWeek: roster.eliminatedWeek, playerCount: roster.playerSleeperIds.length };
    return blueprintBlock(chopped, team) !== null;
  } catch (err) {
    console.error("[membership] league ad team read failed", err instanceof Error ? err.message : err);
    return true;
  }
}

export async function LeaguePlusSlot({
  tab,
  sleeperLeagueId,
  viewer,
  rosterId,
}: {
  tab: LeagueTabId;
  sleeperLeagueId: string;
  viewer: SleeperViewer | null;
  /** The one team the page is about. The teams tab shows nothing without it. */
  rosterId: number | null;
}) {
  const entry = LEAGUE_TAB_OFFERS[tab];
  if (!entry || entry.membership?.block === "overview") return null;
  if (tab === "teams" && rosterId === null) return null;
  const adWindow = await loadAdWindow();
  if (!adWindow) return null;
  const reader = await loadAdReader();
  if (reader === null) return null;
  const offer = offerFor({
    tab,
    salesEnabled: true,
    premiumNow: adWindow.state === "on",
    isMember: reader === "member",
    hasPendingMembershipOrder: reader === "pending",
  });
  const linkUsername = viewerLinkUsername(viewer);

  // At most one of the two: a non-member gets the membership note.
  if (offer.membership) {
    if (await viewerHasNoGamePlan(sleeperLeagueId, viewer)) return null;
    return (
      <PlusLeagueNote
        variant={offer.membership.variant}
        startDate={adWindow.startDate}
        heading={offer.membership.heading}
        sentence={offer.membership.sentence}
        gamePlanHref={leagueHref(sleeperLeagueId, "/game-plan", linkUsername)}
      />
    );
  }
  if (!offer.reviewNote) return null;
  const review = await loadCheapestReview();
  if (!review) return null;
  return (
    <ReviewLeagueNote
      heading={offer.reviewNote.heading}
      sentence={offer.reviewNote.sentence}
      basicPriceCents={review.price_cents}
      href={reviewHref({ sleeperLeagueId, rosterId, tier: tierOf(review), linkUsername })}
    />
  );
}
