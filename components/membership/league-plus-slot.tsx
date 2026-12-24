/**
 * The one ad slot at the end of a league page (docs/beacon-plus-design.md 4.8).
 * LeagueShell renders it; no page places its own ad. The overview block is not
 * drawn here: it keeps its own place on the overview page.
 */

import type { LeagueTabId } from "@/components/league-shell/nav-items";
import { reviewHref } from "@/components/commerce/review-href";
import { tierOf } from "@/lib/commerce/public-offer";
import { leagueHref } from "@/lib/league-links";
import { loadAdReader, loadAdWindow, loadCheapestReview } from "@/lib/membership/ad-state";
import { LEAGUE_TAB_OFFERS, offerFor } from "@/lib/membership/offers";
import { viewerLinkUsername, type SleeperViewer } from "@/lib/sleeper-handle/types";
import { PlusLeagueNote } from "./plus-league-note";
import { ReviewLeagueNote } from "./review-league-note";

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
