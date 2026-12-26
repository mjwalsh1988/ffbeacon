"use client";

/**
 * Section 02 of the order page: how to finish paying.
 *
 * A card order gets the button that opens Stripe (the action closes any open
 * session first) and the switch to PayPal or Venmo. A manual order gets the amount,
 * the order number with a copy button, the link and the "I sent it" form, because
 * neither service can tell us the money arrived. A reported payment is never
 * auto-confirmed: the panel says so and waits for the admin.
 *
 * A card review order past its 24 hours takes no payment of any kind, so it gets
 * a sentence, the way to a new order and the cancel button.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import type { Route } from "next";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import {
  reportManualPaymentAction,
  startStripeCheckoutAction,
  switchPaymentMethodAction,
} from "@/app/actions/commerce";
import { trackEvent } from "@/lib/analytics";
import { formatMoney } from "@/lib/commerce/constants";
import { manualPayUrl } from "@/lib/commerce/pay-links";
import type { PaymentMethod, PaymentStatus } from "@/lib/commerce/types";
import { hoursWords } from "@/lib/membership/default-settings";
import type { MembershipPlan } from "@/lib/membership/types";
import { CancelOrderButton } from "./cancel-order-button";
import { manualWords } from "./manual-words";
import { PERIOD_WORDS } from "./membership-order-details";

const PRIMARY =
  "ss-btn ss-btn-violet w-full sm:w-auto";
const SECONDARY =
  "ss-btn ss-btn-outline ss-btn-sm";

function CopyNumber({ value }: { value: string }) {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("Order number copied to clipboard.");
    } catch {
      setMessage("Clipboard unavailable. Select the order number and copy it.");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(""), 2500);
  };
  return (
    <>
      {/* The visible word stays Copy, so the name a voice-control user says keeps matching. */}
      <button type="button" onClick={copy} aria-label={`Copy order number ${value}`} className={SECONDARY}>
        Copy
      </button>
      <span role="status" className="sr-only">
        {message}
      </span>
    </>
  );
}

export function PayPanel({
  orderId,
  orderNumber,
  amountCents,
  paymentMethod,
  paymentStatus,
  reportedAt,
  methods,
  notice,
  membershipPlan = null,
  laterStart = null,
  activationHours,
  startOver = null,
}: {
  orderId: string;
  orderNumber: string;
  amountCents: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  reportedAt: string | null;
  /** What is switched on right now. */
  methods: PaymentMethod[];
  /** "cancelled", "failed" or "confirming", from the page. */
  notice: string | null;
  /** Set on a membership order, whose manual payment buys one period. */
  membershipPlan?: MembershipPlan | null;
  /** Said when that access starts later than the payment. */
  laterStart?: string | null;
  /** How long a membership payment can take to confirm. */
  activationHours: number;
  /** Set by the server when the order can no longer be paid: where a new one begins. */
  startOver?: { href: string; place: string } | null;
}) {
  const router = useRouter();
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const manual = paymentMethod === "paypal" || paymentMethod === "venmo";
  const word = paymentMethod === "venmo" ? "Venmo" : "PayPal";

  const run = (work: () => Promise<{ ok: true; redirect?: string } | { ok: false; message: string }>) => {
    setError("");
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof work>>;
      try {
        result = await work();
      } catch (err) {
        unstable_rethrow(err);
        setError(
          "The answer did not arrive, so this may or may not have gone through. Reload the page to check before you try again.",
        );
        return;
      }
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (result.redirect?.startsWith("https://")) window.location.assign(result.redirect);
      else if (result.redirect) router.push(result.redirect as Route);
      else router.refresh();
    });
  };

  const report = (event: React.FormEvent) => {
    event.preventDefault();
    run(() => reportManualPaymentAction(orderId, reference));
  };

  const payUrl = manual
    ? manualPayUrl(paymentMethod === "venmo" ? "venmo" : "paypal", amountCents, orderNumber)
    : null;

  const switchTargets = (["paypal", "venmo"] as const).filter((m) => methods.includes(m));
  const switchWords = manualWords(switchTargets);

  const manualTerms = membershipPlan
    ? `A ${manual ? word : switchWords} payment is a one-time payment for ${PERIOD_WORDS[membershipPlan]} and does not renew. ${
        laterStart
          ? `We confirm it by hand, which can take up to ${hoursWords(activationHours)}. ${laterStart}`
          : `We confirm it by hand, so your membership can take up to ${hoursWords(activationHours)} to activate.`
      }`
    : null;

  return (
    <div>
      <p role="status" className="sr-only">
        {pending ? "Working on it." : ""}
      </p>
      {notice && (
        <p role="status" className="mb-4 border-t border-line py-3 text-sm font-semibold text-ink">
          {notice}
        </p>
      )}

      {!manual && startOver && (
        <>
          <p className="max-w-2xl text-sm leading-relaxed text-ink">
            This order is more than 24 hours old, so it can no longer be paid. Start a new order from{" "}
            {startOver.place}.
          </p>
          <Link href={startOver.href as Route} className={`${PRIMARY} mt-4`}>
            Start a new order
          </Link>
        </>
      )}

      {!manual && !startOver && (
        <>
          <p className="ss-display text-5xl tabular-nums text-ink">{formatMoney(amountCents)}</p>
          {paymentStatus === "expired" && (
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              The last payment page expired. Nothing was charged. You can open a new one.
            </p>
          )}
          <div className="mt-4">
            {methods.includes("stripe") ? (
              <button
                type="button"
                onClick={() => {
                  if (!pending) run(() => startStripeCheckoutAction(orderId));
                }}
                aria-disabled={pending}
                className={`${PRIMARY} aria-disabled:opacity-60`}
              >
                {pending ? "Opening..." : "Open the payment page"}
              </button>
            ) : (
              <p className="text-sm leading-relaxed text-ink-muted">
                Paying by card or bank is switched off at the moment.{" "}
                {switchWords ? `Switch to ${switchWords} below.` : "Check back shortly."}
              </p>
            )}
          </div>
          {switchTargets.length > 0 && (
            <div className="mt-6">
              <p className="text-sm font-semibold text-ink">Or switch to {switchWords}</p>
              {manualTerms && (
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-muted">{manualTerms}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {switchTargets.map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => switchPaymentMethodAction(orderId, m))}
                    className={SECONDARY}
                  >
                    Pay with {m === "paypal" ? "PayPal" : "Venmo"}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {manual && paymentStatus !== "awaiting_confirmation" && (
        <p className="text-sm leading-relaxed text-ink-muted">
          This order has closed. If you sent the payment, write to michael@ffbeacon.com and quote {orderNumber}.
        </p>
      )}

      {manual && paymentStatus === "awaiting_confirmation" && (
        <>
          <p className="ss-display text-5xl tabular-nums text-ink">{formatMoney(amountCents)}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <p className="ss-fig break-all text-2xl font-bold text-ink">{orderNumber}</p>
            <CopyNumber value={orderNumber} />
          </div>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
            Put {orderNumber} in the payment note so we can match it to this order.
            {paymentMethod === "paypal" && " PayPal does not carry the note across, so type it there yourself."}
          </p>
          {manualTerms && (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">{manualTerms}</p>
          )}
          {payUrl && (
            <a
              href={payUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Pay ${formatMoney(amountCents)} with ${word}, opens ${word} in a new tab`}
              onClick={() => {
                if (membershipPlan) return;
                trackEvent("review_external_click", {
                  method: paymentMethod === "venmo" ? "venmo" : "paypal",
                  value: amountCents / 100,
                  currency: "USD",
                });
              }}
              className={`${PRIMARY} mt-4`}
            >
              Pay {formatMoney(amountCents)} with {word}
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
            </a>
          )}

          {reportedAt ? (
            <p role="status" className="mt-6 border-t border-line py-3 text-sm leading-relaxed text-ink">
              Thanks. We confirm {word} payments by hand,{" "}
              {membershipPlan ? `which can take up to ${hoursWords(activationHours)}` : "usually within a day"}. This page updates as soon as
              we do.
            </p>
          ) : (
            <form onSubmit={report} className="mt-6 max-w-lg">
              <label htmlFor="payment-reference" className="block text-sm font-semibold text-ink">
                Transaction id or the name on your {word} account
              </label>
              <p id="payment-reference-hint" className="mt-0.5 text-xs text-ink-muted">
                Optional, and it helps us find the payment faster.
              </p>
              <input
                id="payment-reference"
                type="text"
                value={reference}
                maxLength={120}
                aria-describedby="payment-reference-hint"
                onChange={(event) => setReference(event.target.value)}
                className="ss-field mt-1"
              />
              <button type="submit" disabled={pending} className={`${SECONDARY} mt-3 w-full sm:w-auto`}>
                {pending ? "Saving..." : "I sent the payment"}
              </button>
            </form>
          )}
        </>
      )}

      {error && (
        <p role="alert" className="mt-4 border border-flare-ink px-4 py-3 text-sm font-semibold text-ink">
          {error}
        </p>
      )}

      {/* A reported payment may already be on its way, so the cancel waits for the admin. */}
      {!(manual && reportedAt) && (
        <div className="mt-6 border-t border-line pt-2">
          <CancelOrderButton orderId={orderId} orderNumber={orderNumber} />
        </div>
      )}
    </div>
  );
}
