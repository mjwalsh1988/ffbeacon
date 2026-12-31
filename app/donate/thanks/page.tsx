import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, Info } from "lucide-react";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { Panel } from "@/components/dashboard-panel";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { currencyDecimals, formatAmount } from "@/lib/donate/amounts";
import { retrievePaymentIntent } from "@/lib/stripe/client";
import { isCheckoutSessionId, retrieveCheckoutSession } from "@/lib/donate/stripe";
import { donationOutcome, type DonationOutcome } from "@/lib/donate/outcome";
import { pageShareMetadata } from "@/lib/page-og";
import { SITE } from "@/lib/site";
import { DonationCompleteTracker } from "@/components/donate/donation-complete-tracker";

export const metadata: Metadata = {
  title: "Your donation",
  description: "Your donation to FF Beacon.",
  // Nobody shares a receipt on purpose, but a pasted one should still look
  // like the site: it carries the donate card rather than the homepage one.
  ...pageShareMetadata({
    key: "donate",
    title: "Support FF Beacon",
    description: "Most of FF Beacon is free. Donations help pay for it.",
    path: "/donate",
  }),
  // A receipt is nobody's landing page and has no business in an index.
  robots: { index: false, follow: false },
};

// The page asks Stripe about one specific session on every view. Nothing here
// can be cached: a receipt served from a cache is somebody else's receipt.
export const dynamic = "force-dynamic";

/** Where a donor goes when something about their payment looks wrong. */
const CONTACT = SITE.legalContactEmail;

/**
 * /donate/thanks
 *
 * Where Stripe returns a reader after Checkout. The session id it appends is the
 * only thing the browser carries out, and this page does NOT take the browser's
 * word for what happened: it asks Stripe directly and reports what Stripe says.
 * A page that congratulated a reader on a donation because a query string said
 * so would congratulate anyone who typed one.
 *
 * Only the status, the total and its currency are read out of the session, plus
 * the payment's status while it is still settling. Nothing about the person, nothing about the card. Anything with their details on it
 * stays on Stripe, which is the right place for it.
 *
 * What the page can say:
 *   paid        the money arrived, say thank you and say how much
 *   pending     some methods settle after the redirect; say that plainly
 *   failed      such a payment did not go through
 *   unchecked   a real-looking session we could not ask Stripe about just now
 *   unfinished  Stripe has the session and it is open or expired
 *   unknown     no donation session in the link, or one Stripe does not have
 * None of the last three claims that a payment did or did not happen.
 */
export default async function DonateThanksPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { session_id: sessionId } = await searchParams;

  let outcome: DonationOutcome | "unchecked" | "unfinished" | "failed" = "unknown";
  let amountLabel: string | null = null;
  let amount: number | null = null;
  let currency = "usd";

  if (isCheckoutSessionId(sessionId)) {
    // METERED, because this is an unauthenticated GET that makes an outbound
    // Stripe call on every render. The id shape is trivial to generate, so a
    // loop over this URL would otherwise be an unmetered amplifier into the
    // same Stripe read quota that real donors' confirmations depend on, while
    // holding a serverless invocation open for up to ten seconds each time.
    // lib/rate-limit-claim.ts was written for exactly this: a page that decodes
    // work out of its own URL is an entry point too, and a cheaper one to
    // attack than the POST.
    //
    // The limit is deliberately loose. Reloading a receipt is a reasonable
    // thing to do. A refusal, like a Stripe read that fails, lands on
    // "unchecked", which asks the reader to reload and not to pay again.
    const allowed = await claimRateLimitSlot({
      bucket: "donate-thanks",
      max: 20,
      windowSeconds: 60,
    });

    if (!allowed) {
      outcome = "unchecked";
    } else {
      const result = await retrieveCheckoutSession(sessionId);
      if (!result.ok) {
        // A 404 is Stripe saying it has no such session. Anything else is no answer.
        const notFound = result.reason === "error" && result.detail === "stripe 404";
        outcome = notFound ? "unknown" : "unchecked";
      } else if (result.data.metadata?.product !== "ffbeacon_donation") {
        // An order's or a membership's session is not a donation to thank for.
        outcome = "unknown";
      } else {
        // The mapping lives in lib/donate/outcome.ts and is tested there. It was
        // inline here, and inline is how it came to read Stripe's `open` status
        // as "pending" and tell an abandoned checkout that their money was on
        // its way.
        const answered = donationOutcome(result.data);
        outcome = answered === "unknown" ? "unfinished" : answered;
        currency = result.data.currency ?? "usd";
        if (typeof result.data.amount_total === "number") {
          amount = result.data.amount_total / 10 ** currencyDecimals(currency);
          amountLabel = formatAmount(result.data.amount_total, currency);
        }
        // A session stays "complete" and unpaid after its payment fails; only
        // the payment itself says which. No answer leaves it as settling.
        const intent = result.data.payment_intent;
        const intentId = typeof intent === "string" ? intent : intent?.id;
        if (outcome === "pending" && intentId) {
          const payment = await retrievePaymentIntent(intentId);
          if (
            payment.ok &&
            (payment.data.status === "requires_payment_method" ||
              payment.data.status === "canceled")
          ) {
            outcome = "failed";
          }
        }
      }
    }
  }

  const title =
    outcome === "paid"
      ? "Thank you. Genuinely."
      : outcome === "pending"
        ? "Almost there."
        : outcome === "unchecked"
          ? "We could not check yet."
          : outcome === "failed"
            ? "That payment did not go through."
            : "Thanks for stopping by.";

  // THE RECEIPT IS OURS NOW, so this page can promise one again. It is sent from
  // /api/donate/webhook when Stripe confirms the payment, which means it does not
  // depend on the reader still having this page open. The wording stays "on its
  // way" rather than "sent": the webhook usually lands within seconds, but this
  // page is rendered by the redirect and the two are not ordered.
  const description =
    outcome === "paid"
      ? amountLabel
        ? `Your ${amountLabel} donation came through, and a receipt is on its way to your inbox.`
        : "Your donation came through, and a receipt is on its way to your inbox."
      : outcome === "pending"
        ? "Your payment has not finished settling yet. Some methods, such as bank payments, take several business days to clear. Your receipt is sent when it does."
        : outcome === "failed"
          ? "Your bank or payment provider did not complete this donation."
          : outcome === "unchecked"
          ? "We could not reach Stripe to check this donation just now. Please do not pay again."
          : outcome === "unfinished"
            ? "Stripe does not show a completed payment for this checkout."
            : "We could not confirm a donation for this link. If you completed one, it still went through.";

  const Icon =
    outcome === "paid"
      ? CheckCircle2
      : outcome === "pending" || outcome === "unchecked"
        ? Clock
        : Info;

  return (
    <main id="main">
      {outcome === "paid" && amount !== null && isCheckoutSessionId(sessionId) && (
        <DonationCompleteTracker
          sessionId={sessionId}
          amount={amount}
          currency={currency.toUpperCase()}
        />
      )}
      <PageBody>
        <PageMasthead eyebrow="Donation" title={title} description={description} />

        <div className="ss-stack mt-8">
          <Panel
            eyebrow={outcome === "paid" ? "Received" : "Status"}
            title={
              outcome === "paid"
                ? amountLabel
                  ? `${amountLabel}, received`
                  : "Donation received"
                : outcome === "pending"
                  ? "Payment still settling"
                  : outcome === "unchecked"
                    ? "Not checked yet"
                    : outcome === "failed"
                      ? "Payment not completed"
                      : outcome === "unfinished"
                      ? "No completed payment"
                      : "Nothing to confirm here"
            }
            glow={outcome === "paid"}
          >
            <div className="flex items-start gap-3">
              <Icon aria-hidden="true" className="h-6 w-6 shrink-0 text-ink" />
              <div className="min-w-0 space-y-3 text-sm leading-relaxed text-ink-muted">
                {outcome === "paid" && (
                  <>
                    <p>
                      That goes straight against the hosting, the data feeds and the
                      domain. A donation is a gift and does not add any features.
                    </p>
                    <p>
                      Your receipt is emailed to the address you gave Stripe, usually
                      within a minute. If it has not arrived, check the spam folder
                      first, then email {CONTACT} and I will send it again.
                    </p>
                    <p>
                      Donations are a gift rather than a purchase, so they are final and
                      are not refunded. If something looks wrong, a duplicate charge or
                      an amount you did not mean to send, get in touch and we will sort
                      it out.
                    </p>
                  </>
                )}
                {outcome === "pending" && (
                  <p>
                    Nothing more is needed from you, and there is no reason to pay
                    again in the meantime. If the payment fails, we email you. If you
                    have heard nothing after a week, email {CONTACT} and I will look
                    it up.
                  </p>
                )}
                {outcome === "failed" && (
                  <p>
                    We did not receive this donation. If you still want to give, you
                    can start again on the{" "}
                    <Link href="/donate" className="text-violet-ink underline">
                      donation page
                    </Link>
                    . If your statement shows the money leaving your account, email{" "}
                    {CONTACT} and I will look it up.
                  </p>
                )}
                {outcome === "unchecked" && (
                  <p>
                    If your payment went through, a receipt follows by email.
                    Reload this page in a minute to check again. If you are still
                    unsure, email {CONTACT} and I will look it up.
                  </p>
                )}
                {outcome === "unfinished" && (
                  <p>
                    The checkout for this link was not finished or has expired. If
                    your bank or card shows a charge, email {CONTACT} before
                    paying again. Otherwise you can start again on the{" "}
                    <Link href="/donate" className="text-violet-ink underline">
                      donation page
                    </Link>
                    .
                  </p>
                )}
                {outcome === "unknown" && (
                  <p>
                    This page confirms a donation by asking Stripe about it, and there
                    is no session in this link to ask about. If you came here by hand,
                    the{" "}
                    <Link
                      href="/donate"
                      className="text-violet-ink underline"
                    >
                      donation page
                    </Link>{" "}
                    is where to start one.
                  </p>
                )}
              </div>
            </div>
          </Panel>

          <Panel eyebrow="Back to it" title="Go and use it">
            <div className="grid gap-2 sm:grid-cols-2">
              <ThanksLink href="/rankings" label="Open the rankings board" />
              <ThanksLink href="/tools/league-pulse" label="Sync a Sleeper league" />
              <ThanksLink href="/brief" label="Read the Beacon Brief" />
              <ThanksLink href="/join" label="Join the Discord" />
            </div>
          </Panel>
        </div>
      </PageBody>
    </main>
  );
}

function ThanksLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="ss-btn ss-btn-outline justify-between"
    >
      {label}
      <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
    </Link>
  );
}
