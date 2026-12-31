Build report L-WF06-1 (donations)

Issues

#1566 built. app/api/donate/checkout/route.ts claims a second bucket,
"donate-checkout-day", 60 per 86400 seconds, only after the minute limit passes.
New sentence: "That is a lot of checkouts for one day. Try again tomorrow, or use
PayPal or Venmo." lib/donate/amounts.ts needed no change for this.

#1320 built. The webhook handles checkout.session.async_payment_failed for
tagged donations. New lib/donate/failed-payment.ts records a row with status
'skipped' (so no receipt, replay or stuck alert picks it up) and moves
last_error from pending to sending to sent, so one email goes out. A failed
send answers 500 for a Stripe retry. No schema change. The thank-you page reads
the payment intent when a session is complete and unpaid; requires_payment_method
or canceled shows the failed state. Email is in lib/email/donation-emails.ts.
Privacy page and docs/completed/donations/donations.md updated.
Delayed payment methods stay on.

New or changed visitor text:
- Email subject: "Your {amount} donation did not go through"
- Email heading: "The payment did not go through"
- "Your bank or payment provider did not complete your {amount} donation to FF Beacon, so we did not receive it."
- "You do not need to do anything. If you still want to give, you can start again on the donation page."
- "If your statement shows the money leaving your account, reply to this email and we will look it up."
- Email rows "Amount" and "Reference"; button "Go to the donation page"
- Page title: "That payment did not go through."
- Page description: "Your bank or payment provider did not complete this donation."
- Panel title: "Payment not completed"
- Page body: "We did not receive this donation. If you still want to give, you can start again on the donation page. If your statement shows the money leaving your account, email {CONTACT} and I will look it up."
- Pending description: "Your payment has not finished settling yet. Some methods, such as bank payments, take several business days to clear. Your receipt is sent when it does."
- Pending body: "Nothing more is needed from you, and there is no reason to pay again in the meantime. If the payment fails, we email you. If you have heard nothing after a week, email {CONTACT} and I will look it up."
- Privacy: "If a payment that settles later fails, we keep the same kind of record and email you to say the donation did not go through."

#1321 built. The webhook requires metadata.product = ffbeacon_donation. A paid
session with no tag is logged with console.warn. The one test in
route.test.ts that expected the old behavior was changed (owner approved).
Do not resend very old untagged donation events.

#1610 built. formatAmount and currencyDecimals in lib/donate/amounts.ts: dollars
print as before, others as "19.95 EUR". Used by the receipt, thank-you page,
replay script (lib/donate/missing-receipts.ts now returns currency) and the
donation_complete analytics event (lib/analytics.ts type widened to string).
The webhook logs a non-usd currency.

#1611 already fixed. app/donate/thanks/page.tsx treats a session whose product
tag is not ffbeacon_donation as unknown (the metadata check before
donationOutcome), lib/stripe/client.ts CheckoutSession has metadata, and
page.test.tsx "does not thank an order's session as a donation" covers it.

#1319 built. sendEmail takes an optional idempotencyKey (Idempotency-Key
header). Receipts use donation-receipt/{sessionId}, failure notices
donation-failed/{sessionId}. Resend's docs say keys last 24 hours and reuse with
other content is a 409 invalid_idempotent_request; with a key, that answer counts
as sent. The webhook stores the event time in the redacted metadata
(lib/donate/redact.ts) and the replay script dates the receipt with it
(row.created_at for older rows). The "sent" update is tried twice in both.

DATABASE STEP
None.

DASHBOARD STEP
Stripe, Developers, Webhooks, the donation endpoint
(https://ffbeacon.com/api/donate/webhook): add the event
checkout.session.async_payment_failed. Until then no failure email goes out.

Tests
New: lib/donate/failed-payment.test.ts, lib/donate/receipt-idempotency.test.ts.
Extended: webhook route.test.ts, thanks page.test.tsx. Expectation updated in
lib/donate/receipt-alerts.test.ts (new currency field).
vitest on lib/donate app/donate app/api/donate lib/email app/privacy: 21 files,
194 tests passed. eslint clean. tsc: the only error in my files (the analytics
currency type) is fixed; lib/would-you-rather/pool.ts errors belong to another
builder. Not checked in a browser or against Stripe or Resend. The daily limit
has no route test.

Noticed, not fixed
- buildDonationDisputeAlert and buildStuckReceiptsAlert still print formatUsd.
- A failure notice that still fails after Stripe's three days of retries is not
  resent by any script.
- A replay run with a different NEXT_PUBLIC_SITE_URL than production builds a
  different email body. Within 24 hours of the webhook's send, Resend refuses
  it and the script counts it as sent.

Review fixes

1. lib/donate/failed-payment.ts: when email is not configured the answer is now
500 ("email-disabled"), so Stripe retries for up to three days. The notice goes
back to pending, the comment is corrected and the session id is logged. Test
added in failed-payment.test.ts. No visitor text changed.

2. lib/donate/failed-payment.test.ts: the fake now applies and records the eq and
or arguments. New cases: a stale sending row is claimed and sent, and a row that
is not 'skipped' gets no email. The donation-failed/{sessionId} key is asserted
in lib/donate/receipt-idempotency.test.ts, which uses the real email module.

3. New app/api/donate/checkout/route.test.ts: a refused minute slot claims no day
slot and does not call Stripe; a refused day slot answers 429 with the new
sentence and does not call Stripe; both buckets are claimed in order.

Checks: vitest lib/donate app/api/donate app/donate, 10 files, 80 tests passed.
eslint on lib/donate and app/api/donate clean. tsc has errors only in other
builders' files (app/waiver-wire, lib/league-relay, lib/long-shot,
lib/signal-scout, lib/would-you-rather), none in donation files.
