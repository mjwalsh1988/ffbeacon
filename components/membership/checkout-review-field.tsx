"use client";

/**
 * The one optional team review. A reduced season pass gets a checkbox to add the
 * Basic Review. A membership a code makes free includes none, says so, and
 * offers a Basic or Premium Review at a reduced price. Nothing is preselected.
 * When the code expires is said once under the choices, and describes the group.
 */

import { useId } from "react";
import { CHOICE, Fieldset } from "@/components/commerce/checkout-parts";
import { formatMoney } from "@/lib/commerce/constants";
import type { MembershipPreview } from "@/lib/membership/checkout";
import type { IncludedReview } from "@/lib/membership/types";
import { REVIEW_CODE_NOTE, REVIEW_NAME } from "./checkout-copy";

const BOX = "mt-0.5 h-5 w-5 shrink-0 accent-violet";
const BASIC_WHAT = "A person reads one of your teams and writes back with two or three trade ideas.";

export function CheckoutReviewField({
  number,
  quote,
  addOn,
  onChange,
}: {
  number: string;
  quote: MembershipPreview;
  addOn: IncludedReview | null;
  onChange: (addOn: IncludedReview | null) => void;
}) {
  const lifeId = useId();
  // A free membership with nothing to add offers no code to expire.
  const offersCode = !quote.freeByCoupon || quote.addOnOffers.length > 0;
  const describedBy = offersCode ? lifeId : undefined;
  const life = offersCode && (
    <p id={lifeId} className="mt-3 text-sm text-ink-muted">
      {quote.reviewCodeLife}
    </p>
  );
  if (quote.freeByCoupon) {
    return (
      <Fieldset number={number} title="Team review" describedBy={describedBy}>
        <p className="mb-3 text-base font-semibold text-ink">
          Your code makes this membership free, so it includes no team review.
          {quote.addOnOffers.length > 0 && " You can add one below at a reduced price."}
        </p>
        {quote.addOnOffers.length > 0 && (
          <div className="grid gap-3">
            <label className={CHOICE}>
              <input
                type="radio"
                name="reviewAddOn"
                checked={addOn === null}
                onChange={() => onChange(null)}
                className={BOX}
              />
              <span className="font-bold text-ink">No team review</span>
            </label>
            {quote.addOnOffers.map((offer) => (
              <label key={offer.kind} className={CHOICE}>
                <input
                  type="radio"
                  name="reviewAddOn"
                  checked={addOn === offer.kind}
                  onChange={() => onChange(offer.kind)}
                  className={BOX}
                />
                <span className="min-w-0">
                  <span className="block font-bold text-ink">
                    Add a {REVIEW_NAME[offer.kind]} for {formatMoney(offer.priceCents)}
                  </span>
                  <span className="block text-sm text-ink-muted">
                    {offer.kind === "basic" ? BASIC_WHAT : "A person reads one of your teams and writes back."}
                    {offer.priceCents < offer.listCents &&
                      ` Sold on its own for ${formatMoney(offer.listCents)}.`}{" "}
                    {REVIEW_CODE_NOTE}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
        {life}
      </Fieldset>
    );
  }

  const basic = quote.basicReviewCents as number;
  const price = Math.min(quote.seasonReductionCents, basic);
  return (
    <Fieldset number={number} title="Team review" describedBy={describedBy}>
      <label className={CHOICE}>
        <input
          type="checkbox"
          checked={addOn === "basic"}
          onChange={(event) => onChange(event.target.checked ? "basic" : null)}
          className={BOX}
        />
        <span className="min-w-0">
          <span className="block font-bold text-ink">Add a Basic Review for {formatMoney(price)}</span>
          <span className="block text-sm text-ink-muted">
            {BASIC_WHAT}
            {price !== basic && ` Sold on its own for ${formatMoney(basic)}.`} {REVIEW_CODE_NOTE}
          </span>
        </span>
      </label>
      {life}
    </Fieldset>
  );
}
