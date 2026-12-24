/**
 * The review row inside the overview's Game Plan block and at the end of the
 * locked Game Plan page (docs/beacon-plus-design.md 4.6 and 4.8). It counts the
 * view of the placement whose offer it takes.
 */

import { OfferView } from "@/components/commerce/offer-view";
import { reviewHref } from "@/components/commerce/review-href";
import { tierOf } from "@/lib/commerce/public-offer";
import type { Product } from "@/lib/commerce/types";
import { ReviewRow } from "./review-row";

export function OverviewReviewRow({
  review,
  sleeperLeagueId,
  rosterId,
  linkUsername,
  placement = "league-overview",
}: {
  placement?: "league-overview" | "blueprint";
  review: Product;
  sleeperLeagueId: string;
  rosterId: number | null;
  linkUsername: string | null;
}) {
  return (
    <>
      <OfferView placement={placement} />
      <ReviewRow
        basicPriceCents={review.price_cents}
        href={reviewHref({ sleeperLeagueId, rosterId, tier: tierOf(review), linkUsername })}
      />
    </>
  );
}
