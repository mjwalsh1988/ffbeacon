"use client";

/**
 * The Beacon Plus checkout form (design section 2). Every amount and date on it
 * is a server quote: the page sends one per plan, and a code or a review add-on
 * asks the server for another. The browser posts choices and the total it showed,
 * and createMembershipOrderAction prices the order again.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { createMembershipOrderAction, previewMembershipQuoteAction } from "@/app/actions/membership";
import { CHOICE, useLeaving } from "@/components/commerce/checkout-parts";
import { manualWords } from "@/components/commerce/manual-words";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { formatMoney } from "@/lib/commerce/constants";
import type { MembershipPreview } from "@/lib/membership/checkout";
import type { MonthlyChoice } from "@/lib/membership/season-switch";
import type { IncludedReview, MembershipPlan } from "@/lib/membership/types";
import { CheckoutCodeField } from "./checkout-code-field";
import {
  accessSentence,
  appliedMessage,
  consentSentence,
  coverSentence,
  earlierRenewalSentence,
  isManual,
  manualNote,
  planChoice,
  PLAN_LABEL,
  renewalSentence,
  submitLabel,
  summaryRows,
  upgradeDescription,
  type CheckoutMethod,
} from "./checkout-copy";
import { CheckoutMonthlyField } from "./checkout-monthly-field";
import { CheckoutPaymentField } from "./checkout-payment-field";
import { CheckoutPlanField } from "./checkout-plan-field";
import { CheckoutReviewField } from "./checkout-review-field";
import { CheckoutSummary } from "./checkout-summary";

const NO_CHOICE = "Pick what happens to your monthly plan before you pay.";
const FAILED = "That did not go through. Try again.";

export interface CheckoutFormProps {
  /** The server's quote for each plan offered, with no code and no add-on. */
  quotes: Partial<Record<MembershipPlan, MembershipPreview>>;
  initialPlan: MembershipPlan;
  /** The review prices, for the sentences on the plans. */
  reviewPrices: Record<IncludedReview, number | null>;
  methods: CheckoutMethod[];
  /** Why card is not among the methods while a payment dispute is open; else null. */
  cardHeld: string | null;
  couponsEnabled: boolean;
  startManual: boolean;
  /** How long we allow ourselves to confirm PayPal and Venmo. */
  manualActivationHours: number;
}

export function CheckoutForm({
  quotes,
  initialPlan,
  reviewPrices,
  methods,
  cardHeld,
  couponsEnabled,
  startManual,
  manualActivationHours,
}: CheckoutFormProps) {
  const router = useRouter();
  const firstManual = methods.find(isManual) ?? null;
  const hasCard = methods.includes("stripe");

  const [plan, setPlan] = useState(initialPlan);
  const [code, setCode] = useState("");
  const [addOn, setAddOn] = useState<IncludedReview | null>(null);
  /** The quote for a code or an add-on; null means the page's own quote. */
  const [override, setOverride] = useState<MembershipPreview | null>(null);
  /** A refusal or a removal; without one the field says what the code does. */
  const [codeNote, setCodeNote] = useState("");
  const [codeRefused, setCodeRefused] = useState(false);
  const [removedNote, setRemovedNote] = useState("");
  const [open, setOpen] = useState(startManual && firstManual !== null);
  const [picked, setMethod] = useState<CheckoutMethod | null>(startManual ? firstManual : null);
  // A refreshed page can take the picked method away, and one is always checked.
  const method =
    picked && methods.includes(picked) ? picked : hasCard ? "stripe" : firstManual;
  /** The consent sentence the reader ticked; a change of terms unticks the box. */
  const [agreed, setAgreed] = useState("");
  const [consentError, setConsentError] = useState(false);
  /** What happens to a monthly renewal; nothing is picked for the reader. */
  const [monthly, setMonthly] = useState<MonthlyChoice | null>(null);
  const [monthlyError, setMonthlyError] = useState("");
  const [error, setError] = useState("");
  /** Pay was pressed while a price was still on its way. */
  const [early, setEarly] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [quoting, startQuote] = useTransition();
  const [sending, startPlacing] = useTransition();
  const { leaving, leave } = useLeaving();
  /** Still true while the browser moves on, so a second press does nothing. */
  const placing = sending || leaving;
  const request = useRef(0);
  const alertRef = useRef<HTMLDivElement>(null);
  const monthlyRef = useRef<HTMLInputElement>(null);

  const quote = override ?? (quotes[plan] as MembershipPreview);
  const free = quote.amountCents === 0;
  const access = accessSentence(plan, quote, method);
  const renewal = renewalSentence(plan, quote, method);
  const earlier = earlierRenewalSentence(quote, monthly, method);
  // From the quote on screen, so an add-on or another way to pay rewords it.
  const codeMessage = codeNote || (code ? appliedMessage(code, quote, method) : "");
  const consent = !free && method === "stripe" ? consentSentence(plan, quote) : null;
  const agreedNow = consent !== null && agreed === consent;
  // New terms untick the box, which nothing on screen near the reader says.
  const askAgain = consent !== null && agreed !== "" && !agreedNow;
  const reducedPass =
    plan === "season" && quote.seasonReductionCents > 0 && quote.basicReviewCents !== null;
  const showReview = quote.freeByCoupon || reducedPass;
  /** Nothing can be paid with until the dispute closes, so there is no pay button. */
  const cannotPay = !free && method === null && cardHeld !== null;

  // A card payment with nothing to agree to: the renewal box is gone, so say why.
  const onePayment = !free && method === "stripe" && consent === null;

  // One announcement after the choices settle, never on first render.
  const changeKey = `${plan}|${addOn}|${code}|${method}|${quote.amountCents}|${access}|${earlier}|${consent}`;
  const announced = useRef(changeKey);
  useEffect(() => {
    if (announced.current === changeKey) return;
    const timer = setTimeout(() => {
      announced.current = changeKey;
      setAnnouncement(
        `Total today ${formatMoney(quote.amountCents)}. ${access}${earlier ? ` ${earlier}` : ""}${onePayment ? " This is one payment. It does not renew." : ""}${askAgain ? " Check the renewal box again." : ""}`,
      );
    }, 600);
    return () => clearTimeout(timer);
  }, [changeKey, quote.amountCents, access, earlier, askAgain, onePayment]);

  useEffect(() => {
    if (!quoting) setEarly(false);
  }, [quoting]);

  const showError = (message: string) => {
    setError(message);
    requestAnimationFrame(() => alertRef.current?.focus());
  };

  /** Ask the server for a quote; an answer overtaken by a later choice is dropped. */
  const askQuote = (
    forPlan: MembershipPlan,
    forCode: string,
    forAddOn: IncludedReview | null,
    done: (result: Awaited<ReturnType<typeof previewMembershipQuoteAction>>) => void,
  ) => {
    const mine = ++request.current;
    startQuote(async () => {
      try {
        const result = await previewMembershipQuoteAction(forPlan, forCode, forAddOn);
        if (mine === request.current) done(result);
      } catch {
        if (mine === request.current) done({ ok: false, message: FAILED });
      }
    });
  };

  const resetQuote = () => {
    request.current += 1;
    setOverride(null);
    setAddOn(null);
    setCode("");
    setCodeRefused(false);
  };

  const pickPlan = (next: MembershipPlan) => {
    if (next === plan) return;
    setRemovedNote(code ? `${code} was removed. Apply it again for this plan.` : "");
    setCodeNote("");
    resetQuote();
    setPlan(next);
    setMonthlyError("");
    setError("");
    const url = new URL(window.location.href);
    url.searchParams.set("plan", next);
    window.history.replaceState(null, "", url);
  };

  const pickAddOn = (next: IncludedReview | null) => {
    const before = addOn;
    setAddOn(next);
    setError("");
    if (next === null && code === "") {
      request.current += 1;
      setOverride(null);
      return;
    }
    askQuote(plan, code, next, (result) => {
      if (result.ok) {
        setOverride(result);
      } else {
        setAddOn(before);
        showError(result.message);
      }
    });
  };

  const applyCode = (typed: string) => {
    const clean = typed.trim().toUpperCase();
    const keep = quote.freeByCoupon ? null : addOn;
    setRemovedNote("");
    setError("");
    // Cleared first, so a second refusal with the same words is still a change
    // in the status line and is read out again.
    setCodeNote("");
    setCodeRefused(false);
    const applied = (result: MembershipPreview, withAddOn: IncludedReview | null) => {
      setCode(clean);
      setAddOn(withAddOn);
      setOverride(result);
      setCodeRefused(false);
      setCodeNote("");
    };
    const refused = (message: string) => {
      // The total on screen is still right, with any code and add-on in it.
      setCodeRefused(true);
      setCodeNote(code ? `${message} ${code} is still applied.` : message);
    };
    // Priced without the add-on first: a free membership preselects no review.
    askQuote(plan, clean, null, (result) => {
      if (!result.ok) return refused(result.message);
      if (result.freeByCoupon || keep === null) return applied(result, null);
      askQuote(plan, clean, keep, (second) =>
        second.ok ? applied(second, keep) : refused(second.message),
      );
    });
  };

  const removeCode = () => {
    const keep = quote.freeByCoupon ? null : addOn;
    resetQuote();
    setCodeNote("Code removed.");
    if (keep) {
      setAddOn(keep);
      askQuote(plan, "", keep, (result) => {
        if (result.ok) setOverride(result);
        else setAddOn(null);
      });
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (placing) return;
    if (quoting) return setEarly(true);
    setError("");
    setConsentError(false);
    setMonthlyError("");
    if (quote.monthlySwitch && monthly === null) {
      setMonthlyError(NO_CHOICE);
      // The question is several sections back, so focus goes to it.
      requestAnimationFrame(() => monthlyRef.current?.focus());
      return;
    }
    if (!free && method === null) {
      return showError(
        cardHeld ?? "No payment method is switched on right now. Check back shortly.",
      );
    }
    if (consent !== null && !agreedNow) {
      setConsentError(true);
      return showError(
        firstManual
          ? `Check the box to agree to the renewal, or choose ${manualWords(methods)} to pay once.`
          : "Check the box to agree to the renewal.",
      );
    }

    startPlacing(async () => {
      let result: Awaited<ReturnType<typeof createMembershipOrderAction>>;
      try {
        result = await createMembershipOrderAction({
          plan,
          paymentMethod: free ? "none" : (method as CheckoutMethod),
          couponCode: code,
          reviewAddOn: showReview ? addOn : null,
          expectedCents: quote.amountCents,
          monthlyChoice: quote.monthlySwitch ? monthly : null,
          renewalConsent: consent,
        });
      } catch {
        return showError(FAILED);
      }
      if (result.ok) {
        leave();
        if (result.redirect.startsWith("https://")) window.location.assign(result.redirect);
        else router.push(result.redirect as Route);
        return;
      }
      if (result.code === "signin") {
        const back = `/plus/checkout?plan=${plan}`;
        router.push(`/login?next=${encodeURIComponent(back)}` as Route);
        return;
      }
      if (result.code !== "stale") return showError(result.message);
      showError(result.message);
      router.refresh();
      if (override) {
        askQuote(plan, code, addOn, (next) => {
          if (next.ok) setOverride(next);
          else {
            if (code) setRemovedNote(`${code} was removed. ${next.message}`);
            setCodeNote("");
            resetQuote();
          }
        });
      }
    });
  };

  const choices = (Object.keys(quotes) as MembershipPlan[]).map((p) => {
    const choice = planChoice(p, quotes[p] as MembershipPreview, reviewPrices);
    return p === plan && quote.freeByCoupon
      ? { ...choice, review: "With your code this membership is free, so it includes no team review.", givesCode: false }
      : choice;
  });

  const upgrade = quote.kind === "upgrade";
  let numbered = 0;
  const next = () => String(++numbered).padStart(2, "0");
  const planNumber = next();
  const monthlyNumber = quote.monthlySwitch ? next() : null;
  // A reduced pass asks straight after the plan; a free code asks after the code.
  const passReviewNumber = showReview && !quote.freeByCoupon ? next() : null;
  const freeReviewNumber = quote.freeByCoupon ? next() : null;
  const payNumber = next();

  return (
    <>
      <PageMasthead
        eyebrow="Beacon Plus"
        title={upgrade ? `Move to ${PLAN_LABEL[plan]}` : "Check your dates and pay"}
        description={
          upgrade && quote.upgradeFromPlan ? upgradeDescription(quote, method) : undefined
        }
      />
      <form onSubmit={submit} noValidate className="ss-form-box mt-6">
        <CheckoutPlanField
          number={planNumber}
          choices={choices}
          codeLife={quote.reviewCodeLife}
          plan={plan}
          onPick={pickPlan}
        />

        {monthlyNumber && quote.monthlySwitch && (
          <CheckoutMonthlyField
            number={monthlyNumber}
            monthly={quote.monthlySwitch}
            manual={!free && isManual(method)}
            choice={monthly}
            error={monthlyError}
            firstRef={monthlyRef}
            onChange={(choice) => {
              setMonthly(choice);
              setMonthlyError("");
              setError("");
            }}
          />
        )}

        {passReviewNumber && (
          <CheckoutReviewField number={passReviewNumber} quote={quote} addOn={addOn} onChange={pickAddOn} />
        )}

        {couponsEnabled && (
          <>
            <CheckoutCodeField
              applied={code}
              message={codeMessage}
              invalid={codeRefused}
              pending={quoting}
              onApply={applyCode}
              onRemove={removeCode}
            />
            {/* Outside the disclosure, so a closed field still says why the total moved. */}
            <p role="status" className={removedNote ? "pb-2 text-sm text-ink-muted" : "sr-only"}>
              {removedNote}
            </p>
          </>
        )}

        {freeReviewNumber && (
          <CheckoutReviewField number={freeReviewNumber} quote={quote} addOn={addOn} onChange={pickAddOn} />
        )}

        <CheckoutPaymentField
          number={payNumber}
          free={free}
          freeText={`No payment needed. ${coverSentence(quote)}`}
          available={methods}
          cardHeld={cardHeld}
          cardRenews={quote.renewsAt !== null && quote.renewalCents !== null}
          startsNow={quote.startsNow}
          method={method}
          open={open}
          onToggle={() => {
            setOpen(!open);
            if (open && hasCard) setMethod("stripe");
            setError("");
          }}
          onChange={(m) => {
            setMethod(m);
            setError("");
          }}
          note={isManual(method) ? manualNote(plan, quote, manualActivationHours, method) : ""}
        />

        <CheckoutSummary
          rows={summaryRows(plan, quote, code)}
          totalCents={quote.amountCents}
          access={access}
          earlier={earlier}
          renewal={renewal}
        />
        <p role="status" className="sr-only">
          {announcement}
        </p>

        <div className="py-6">
          {consent !== null && (
            <label className={CHOICE}>
              <input
                type="checkbox"
                required
                checked={agreedNow}
                aria-invalid={consentError && !agreedNow ? true : undefined}
                aria-describedby={consentError && !agreedNow ? "checkout-alert" : undefined}
                onChange={(event) => {
                  setAgreed(event.target.checked ? consent : "");
                  setConsentError(false);
                  setError("");
                }}
                className="mt-0.5 h-5 w-5 shrink-0 accent-violet"
              />
              <span className="min-w-0 text-base text-ink">{consent}</span>
            </label>
          )}
          {!cannotPay && (
            <p className="mt-3 text-sm text-ink">
              By ordering you agree to the{" "}
              <Link href="/terms" className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
                Terms of Service
              </Link>
              , including the memberships section.
            </p>
          )}
          {/* Focus moves here, so a live role would read the message twice. */}
          <div
            ref={alertRef}
            id="checkout-alert"
            tabIndex={-1}
            className={error ? "mt-4 border border-flare-ink px-4 py-3 text-sm font-semibold text-ink" : ""}
          >
            {error}
          </div>
          {!cannotPay && (
            <button
              type="submit"
              aria-disabled={placing || quoting}
              className="ss-btn ss-btn-violet mt-4 w-full sm:w-auto"
            >
              {placing ? "Placing your order" : submitLabel(method, quote.amountCents)}
            </button>
          )}
          <p role="status" className={early && quoting ? "mt-3 text-sm text-ink" : "sr-only"}>
            {placing ? "Placing your order" : early && quoting ? "Checking the price." : ""}
          </p>
        </div>
      </form>
    </>
  );
}
