"use client";

/**
 * The Trade Review, offered above a Signal Check result. A reader has just been
 * handed a verdict by a formula; this is the one place on the page where a person
 * offers to read the same trade. The price is the figure the eye lands on, set
 * the size the Blueprint sets a grade, and the button saves the trade and goes to
 * the checkout. Counted once per result shown.
 */

import { useId } from "react";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { formatMoney } from "@/lib/commerce/constants";
import type { PublicOffer } from "@/lib/commerce/public-offer";
import { OFFER_SURFACE } from "./offer-surface";
import { OfferView } from "./offer-view";
import { payWays, withinDays } from "./review-href";

export function TradeReviewOffer({
  offer,
  onOrder,
  pending,
  note,
}: {
  offer: PublicOffer;
  /** Saves the trade and goes to the checkout. */
  onOrder: () => void;
  pending: boolean;
  /** Said beside the button: what pressing it does that the reader may not expect. */
  note?: string;
}) {
  const noteId = useId();
  const product = offer.products.find((p) => p.family === "trade-review") ?? null;
  if (!product) return null;
  const booked = offer.availability.reason === "fully_booked";
  const ways = payWays(offer.availability.methods);
  const dollars = Math.floor(product.price_cents / 100);
  const cents = String(product.price_cents % 100).padStart(2, "0");

  return (
    <section
      aria-labelledby="trade-review-offer-heading"
      className={`relative py-5 sm:py-6 ${OFFER_SURFACE}`}
    >
      {!booked && <OfferView placement="trade-calculator" />}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-8">
        <div className="min-w-0">
          <p className="ss-kicker">{product.name}</p>
          <h2 id="trade-review-offer-heading" className="ss-display mt-1 text-3xl text-ink sm:text-4xl">
            {booked ? "Trade Reviews are fully booked right now" : "Want a person to read this trade?"}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
            {booked
              ? offer.fullyBookedMessage
              : "The verdict below is the math. Send us this exact trade and we write back what we think: whether we would take it, where it is light or heavy, how we would change it, and one or two other deals worth offering instead."}
          </p>
          {/* The product's own tagline carries how fast it usually comes back, so the admin can change it. */}
          {!booked && product.tagline && (
            <p className="mt-2 max-w-2xl text-sm font-medium leading-relaxed text-ink">{product.tagline}</p>
          )}
          {!booked && (
            <ul role="list" className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
              {[
                "Written by hand",
                `In your My Beacon portal ${withinDays(product.turnaround_days)}`,
                ways ? `Pay by ${ways}` : "One-time payment",
              ].map((point) => (
                <li key={point} className="flex items-center gap-1.5 text-xs text-ink-muted">
                  <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink" />
                  {point}
                </li>
              ))}
            </ul>
          )}
        </div>

        {!booked && (
          <div className="flex flex-col items-start gap-3 lg:items-end">
            <p className="ss-display tabular-nums text-ink">
              <span className="text-6xl sm:text-7xl">${dollars}</span>
              <span className="align-top text-3xl">.{cents}</span>
              <span className="ss-label mt-1.5 block font-semibold text-ink-subtle lg:text-right">
                one time
              </span>
            </p>
            <button
              type="button"
              onClick={onOrder}
              aria-disabled={pending}
              aria-describedby={note ? noteId : undefined}
              className="ss-btn ss-btn-violet w-full sm:w-auto sm:min-w-[16rem]"
            >
              {pending ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
              ) : null}
              {pending ? "Saving this trade..." : `Have us review this trade, ${formatMoney(product.price_cents)}`}
              {!pending && <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />}
            </button>
            {note && (
              <p id={noteId} className="max-w-xs text-xs leading-relaxed text-ink-muted lg:text-right">
                {note}
              </p>
            )}
            <p role="status" className="sr-only">
              {pending ? "Saving this trade, then opening the order page." : ""}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
