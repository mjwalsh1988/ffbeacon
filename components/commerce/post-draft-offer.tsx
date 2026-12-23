"use client";

/**
 * The Personal Team Review, offered the moment a draft finishes.
 *
 * The screen above it has just handed the drafter a grade and a rank. This is
 * the one paid thing on it: a person reads the roster they just built. It sits
 * between the look-back panel and the League Pulse handoff, on the offer's
 * tinted ground so it reads as the thing that is for sale, with the two prices
 * set at the size the grade is set above them. Counted once per screen.
 *
 * Checkout links name the league and, when we know it, the reader's roster. The
 * league has to be known: a draft with no Sleeper league has no team to review,
 * and the caller passes null, so nothing renders.
 */

import { LeagueOpenLink } from "@/components/league-open-link";
import { ArrowRight, Check, PenLine } from "lucide-react";
import { formatMoney } from "@/lib/commerce/constants";
import type { OfferProduct, PublicOffer } from "@/lib/commerce/public-offer";
import { tierOf } from "@/lib/commerce/public-offer";
import { OFFER_SURFACE } from "./offer-surface";
import { OfferView } from "./offer-view";
import { payWays, reviewHref, withinDays } from "./review-href";
import { StatusChip } from "./status-chip";

function Price({ cents }: { cents: number }) {
  const dollars = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, "0");
  return (
    <p className="ss-display tabular-nums text-ink">
      <span className="text-6xl">${dollars.toLocaleString("en-US")}</span>
      <span className="align-top text-3xl">.{rest}</span>
    </p>
  );
}

function TierRow({
  product,
  href,
  lead,
}: {
  product: OfferProduct;
  href: string;
  lead: boolean;
}) {
  return (
    <li
      className={`flex flex-col gap-4 pt-4 ${lead ? "border-t border-line-strong" : "border-t border-line"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-lg font-bold text-ink">{product.name}</p>
        {product.badge && <StatusChip chip={{ word: product.badge, tone: "purple" }} />}
      </div>
      <Price cents={product.price_cents} />
      <p className="text-sm font-bold text-ink">
        In your My Beacon portal {withinDays(product.turnaround_days)} of payment
      </p>
      {product.tagline && <p className="text-sm leading-relaxed text-ink-muted">{product.tagline}</p>}
      <LeagueOpenLink
        href={href}
        className={`ss-btn mt-auto w-full ${lead ? "ss-btn-violet" : ""}`}
      >
        Order the {product.name}
        <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
      </LeagueOpenLink>
    </li>
  );
}

export function PostDraftOffer({
  offer,
  sleeperLeagueId,
  rosterId,
  linkUsername,
}: {
  offer: PublicOffer | null;
  sleeperLeagueId: string | null;
  /** The reader's roster when we know which one is theirs. */
  rosterId: number | null;
  linkUsername: string | null;
}) {
  if (!offer || !sleeperLeagueId) return null;
  const products = offer.products.filter((p) => p.family === "team-review");
  if (products.length === 0) return null;
  const booked = offer.availability.reason === "fully_booked";
  const ways = payWays(offer.availability.methods);
  const cheapest = products.reduce((low, p) => (p.price_cents < low.price_cents ? p : low));

  return (
    <section
      aria-labelledby="otc-post-draft-offer-title"
      className={`relative py-6 sm:py-8 ${OFFER_SURFACE}`}
    >
      {!booked && <OfferView placement="on-the-clock" />}

      <div className="relative">
        <p className="ss-kicker flex items-center gap-3">
          <PenLine aria-hidden="true" className="h-4 w-4 shrink-0" />
          Personal Team Review
        </p>
        <h3
          id="otc-post-draft-offer-title"
          className="mt-3 max-w-3xl ss-display text-[clamp(32px,5vw,44px)] text-ink"
        >
          {booked ? "Reviews are fully booked right now" : "Just drafted? Have a person read this roster."}
        </h3>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted sm:text-base">
          {booked
            ? offer.fullyBookedMessage
            : `The grade above is the math. We go through the team you just built, your league's own values and its Game Plan, then write you a plain-English plan: where you stand out of the gate, who to move while his price is high, who to hold, and the trades worth offering before week one. From ${formatMoney(cheapest.price_cents)}, written by hand.`}
        </p>

        {!booked && (
          <>
            <ul role="list" className="mt-6 grid gap-3 sm:grid-cols-2">
              {products.map((product) => (
                <TierRow
                  key={product.slug}
                  product={product}
                  lead={product.badge != null}
                  href={reviewHref({ sleeperLeagueId, rosterId, tier: tierOf(product), linkUsername })}
                />
              ))}
            </ul>
            <ul role="list" className="mt-6 grid gap-2 sm:grid-cols-3">
              {[
                "Written by hand from your league's own numbers",
                "Delivered to your My Beacon portal, and you keep it for good",
                ways ? `Pay by ${ways}, one time` : "One-time payment, no subscription",
              ].map((point) => (
                <li key={point} className="flex items-start gap-2 text-sm leading-snug text-ink-muted">
                  <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <span className="min-w-0">{point}</span>
                </li>
              ))}
            </ul>
            {rosterId == null && (
              <p className="mt-4 text-sm leading-relaxed text-ink">
                We could not tell which team is yours from this room, so the order page asks you to pick it.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
