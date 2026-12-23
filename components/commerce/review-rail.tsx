/**
 * The Personal Team Review in the Blueprint's right rail, from xl up. A reader on
 * a wide screen meets the offer beside the report instead of under twelve
 * sections of it; the full cards and everything included stay in section 13,
 * which the rail links down to, so nothing is only here.
 *
 * Counts no view: section 13 on the same page does.
 */

import Link from "next/link";
import type { Route } from "next";
import { ArrowRight } from "lucide-react";
import type { OfferAvailability } from "@/lib/commerce/availability";
import { formatMoney } from "@/lib/commerce/constants";
import { tierOf } from "@/lib/commerce/offer";
import type { CommerceSettings } from "@/lib/commerce/settings";
import type { Product } from "@/lib/commerce/types";
import { REVIEW_SECTION_ID, OFFER_SURFACE } from "./review-offer-section";
import { reviewHref, withinDays } from "./review-href";

export function ReviewRail({
  teamName,
  sleeperLeagueId,
  rosterId,
  linkUsername,
  products,
  availability,
  settings,
}: {
  teamName: string;
  sleeperLeagueId: string;
  rosterId: number | null;
  linkUsername: string | null;
  products: Product[];
  availability: OfferAvailability;
  settings: CommerceSettings;
}) {
  const offered = products.filter((p) => p.family === "team-review" && p.placements.includes("blueprint"));
  if (offered.length === 0 || availability.reason === "closed") return null;
  const booked = availability.reason === "fully_booked";

  return (
    <section
      aria-labelledby="review-rail-heading"
      className={`relative pt-4 ${OFFER_SURFACE}`}
    >
      <p className="ss-kicker">Personal Team Review</p>
      <h2 id="review-rail-heading" className="ss-display mt-1.5 text-3xl text-ink">
        {booked ? "Reviews are fully booked" : `Get the plan for ${teamName} written out, by hand`}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        {booked
          ? settings.storefront.fullyBookedMessage
          : "We read the roster, the league's own numbers and this Game Plan, then write you the moves to make and who to call."}
      </p>

      {!booked && (
        <>
          <ul role="list" className="mt-4 space-y-2">
            {offered.map((product) => {
              const lead = product.badge != null;
              return (
                <li key={product.slug}>
                  <Link
                    href={reviewHref({ sleeperLeagueId, rosterId, tier: tierOf(product), linkUsername }) as Route}
                    className={`ss-row-edge flex min-h-14 items-center justify-between gap-3 border-b border-line-soft py-3 hover:bg-wash ${
                      lead ? "border-t border-line" : ""
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-ink">{product.name}</span>
                      <span className="block text-xs text-ink-muted">
                        {withinDays(product.turnaround_days)}
                        {product.badge ? `, ${product.badge.toLowerCase()}` : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="ss-fig text-lg font-bold text-ink">
                        {formatMoney(product.price_cents)}
                      </span>
                      <ArrowRight aria-hidden="true" className="h-4 w-4 text-ink" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <a
            href={`#${REVIEW_SECTION_ID}`}
            className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-accent underline underline-offset-2"
          >
            See everything that is included
          </a>
          <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
            One-time payment. Delivered to your My Beacon portal.
          </p>
        </>
      )}
    </section>
  );
}
