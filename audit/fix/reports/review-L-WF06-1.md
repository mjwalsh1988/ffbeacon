Review report L-WF06-1 (donations)

Verdict: PASS with 3 low findings. No high or medium finding. All six briefs are met.

Findings

1. Low. lib/donate/failed-payment.ts:108-109. When RESEND_API_KEY is missing the
   function puts the notice back to pending and answers 200, so Stripe never sends the
   event again. The receipt path can answer 200 there because the replay script and the
   owner's stuck receipt alert pick up a 'deferred' row. A failed payment row is
   'skipped', which both of those leave out, so nothing ever sends the notice.
   Failure case: a deploy window with no Resend key, a bank payment fails in it, the
   donor is never told, although the thank-you page says "If the payment fails, we email
   you."
   Fix: answer 500 for the skipped result too, so Stripe retries for up to three days
   while the key is restored. Correct the comment and add a test for it.

2. Low. lib/donate/failed-payment.test.ts. The fake replaces the claim's filter with
   "last_error is pending" and ignores the arguments to eq and or. The stale branch (a
   delivery that died while holding the claim) and the status = 'skipped' condition, which
   keeps a row that has a receipt from getting a failure email, have no test. A typo in
   the or() string would pass.
   Fix: record the eq and or arguments and assert them, and add a case where a stale
   sending row is claimed and sent. Also assert the donation-failed/{sessionId} key on
   sendDonationFailedNotice, as the receipt test does.

3. Low. app/api/donate/checkout/route.ts:132-149. The daily limit (#1566) has no test.
   The rule that matters is the verifier's: the day slot is claimed only after the minute
   slot passes.
   Fix: add a route test. Minute slot refused: the day bucket is not claimed and Stripe is
   not called. Day slot refused: 429 with the new sentence and Stripe is not called.

Confirmed from the code
- Signature: verifyStripeSignature still runs on the raw body before parsing and before
  any database call, and fails closed with no secret. The new event uses the same path.
- Redelivery: the receipt path keeps its unique row and its claim. A failed payment event
  sent again after the notice went out finds the "sent" marker and answers 200 with no
  email. One in flight answers 500. A lost answer from Resend is covered by the
  idempotency key inside 24 hours, the limit the brief already accepts.
- A failed payment row is 'skipped', so try_claim_donation_receipt (0270), the replay
  script and lib/donate/receipt-alerts.ts leave it alone. No code totals donations from
  this table.
- #1321 cannot drop an earlier or in-flight donation. The commit that introduced card
  donations (6c0646a1, 2026-09-06) already put product = ffbeacon_donation on the session,
  so this checkout code never made an untagged one. The live donation_receipts table
  has no rows (SELECT, 2026-12-30). An untagged paid session is logged.
- Personal data: the failed row stores the same allow-listed projection. The only new
  stored field is the event time. The email address is used to send and is not stored.
  The new log lines carry the session id and currency, no address.
- #1610: receipt, thank-you page, replay script and analytics all use the currency.
  Dollar output is unchanged.
- #1319: the key is optional, so other sendEmail callers are unchanged. The webhook and
  the script date the receipt from the same event time. Only Resend's changed-content 409
  counts as sent; the concurrent-request 409 is still a failure.
- #1611: already fixed, app/donate/thanks/page.tsx:99-101, with a test. The amount stays
  hidden for a session with another tag.
- Delayed payment methods stay on. The page's extra Stripe read happens only for a pending
  session and is behind the existing limit.
- Privacy page: only this unit's sentence (lines 561-563) was reviewed, and it is true.

Checks run
- vitest on lib/donate app/donate app/api/donate lib/email: 21 files, 194 tests passed.
- tsc: no errors. eslint on the unit's files: clean.

Deploy step
- The Stripe event checkout.session.async_payment_failed must be added to the donation
  endpoint when this deploys. Until then the page's promise of an email is not kept. The
  old code answers 200 to that event, so a failure delivered before the deploy is lost.

Not checked
- Live Stripe and Resend behavior, including whether the live Stripe key may read payment
  intents (if not, the page keeps the settling text). No browser pass.
- Resend's 24 hour and 409 rules were taken from the build report.
- app/donate/page.tsx, components/donate/donate-launcher.tsx and lib/email/order-emails.ts
  have changes the build report does not name. They were not reviewed here.
