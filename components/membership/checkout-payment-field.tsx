"use client";

/**
 * How to pay. Card is the main way and shows as one sentence; PayPal and Venmo
 * sit behind a quiet button that opens the radios.
 */

import { useId } from "react";
import { CHOICE, Fieldset, NO_METHODS } from "@/components/commerce/checkout-parts";
import { manualWords } from "@/components/commerce/manual-words";
import { isManual, type CheckoutMethod } from "./checkout-copy";

const CARD_TITLE = "Card, Apple Pay, Google Pay or bank";
const MANUAL_BODY = "One payment for one period. It does not renew.";

/**
 * What the card choice says under its name. It follows the order on screen: a
 * card purchase that does not renew must not say it does, and access bought
 * ahead does not start at payment.
 */
export function cardChoiceBody(cardRenews: boolean, startsNow: boolean): string {
  const renews = cardRenews ? "Renews on its own." : "One payment. It does not renew.";
  return startsNow ? `${renews} Access starts as soon as your payment goes through.` : renews;
}

export function CheckoutPaymentField({
  number,
  free,
  freeText,
  available,
  cardHeld,
  cardRenews,
  startsNow,
  method,
  open,
  onToggle,
  onChange,
  note,
}: {
  /** False when a card payment for this order is one payment with no renewal. */
  cardRenews: boolean;
  /** False when the access being bought starts later than the payment. */
  startsNow: boolean;
  number: string;
  free: boolean;
  freeText: string;
  available: CheckoutMethod[];
  /** Why card is missing while a payment dispute is open; else null. */
  cardHeld: string | null;
  method: CheckoutMethod | null;
  open: boolean;
  onToggle: () => void;
  onChange: (method: CheckoutMethod) => void;
  /** The note about confirming by hand; empty while card is picked. */
  note: string;
}) {
  const id = useId();
  const titles: Record<CheckoutMethod, string> = {
    stripe: CARD_TITLE,
    paypal: "PayPal",
    venmo: "Venmo",
  };
  const card = available.includes("stripe");
  const manual = available.some(isManual);
  const showRadios = open || !card;
  // The group is described by it too, for a reader who goes straight to the radios.
  const held = !free && cardHeld ? `${id}-held` : undefined;

  let body;
  if (free) {
    body = <p className="text-sm font-medium text-ink">{freeText}</p>;
  } else if (available.length === 0) {
    body = held ? null : <p className="text-sm text-ink-muted">{NO_METHODS}</p>;
  } else {
    body = (
      <>
        {card && <p className="text-sm text-ink">{CARD_TITLE}, on Stripe&apos;s secure page.</p>}
        {card && manual && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-methods`}
            onClick={onToggle}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-accent underline underline-offset-2"
          >
            Pay with {manualWords(available)} instead
          </button>
        )}
        <div id={`${id}-methods`} hidden={!showRadios}>
          {showRadios && (
            <div className="mt-2 grid gap-3">
              {available.map((m) => (
                <label key={m} className={CHOICE}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value={m}
                    checked={method === m}
                    onChange={() => onChange(m)}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-violet"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{titles[m]}</span>
                    <span className="mt-1 block text-sm text-ink-muted">
                      {m === "stripe" ? cardChoiceBody(cardRenews, startsNow) : MANUAL_BODY}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      </>
    );
  }

  return (
    <Fieldset number={number} title="How you want to pay" describedBy={held}>
      {held && (
        <p id={held} className="max-w-[65ch] text-base leading-relaxed text-ink">
          {cardHeld}
        </p>
      )}
      {body}
      <p role="status" className={note && !free ? "mt-3 text-sm text-ink" : "sr-only"}>
        {free ? "" : note}
      </p>
    </Fieldset>
  );
}
