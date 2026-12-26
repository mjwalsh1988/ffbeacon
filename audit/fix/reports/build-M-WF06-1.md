Build report M-WF06-1: #333, #334, #335, #336

DATABASE STEP
supabase/migrations/0413_donation_money_events.sql (unapplied). Adds refunded_cents,
refunded_at, dispute_status, disputed_at, dispute_closed_at, owner_alerted_at to
donation_receipts, plus a partial index on stripe_payment_intent_id. No policy change
(table stays service role only). APPLY BEFORE DEPLOY: without it a refund or dispute on a
donation answers 500, the hourly order-maintenance run is marked failed on its new step,
and the admin open-disputes figure reads "Not available". Then regenerate
lib/database.types.ts. New code reads the table through an untyped client cast
(lib/donate/money-events.ts, receipt-alerts.ts, missing-receipts.ts) so typecheck passes
before and after.

#333 (app/donate/thanks/page.tsx, new page.test.tsx)
State is local to the page; the shared CheckoutOutcome type is unchanged.
- Slot refused, or Stripe read failed (not a 404): title "We could not check yet.",
  description "We could not reach Stripe to check this donation just now. Please do not
  pay again.", panel "Not checked yet", body "If your payment went through, a receipt
  follows by email. Reload this page in a minute to check again. If you are still unsure,
  email {contact} and I will look it up."
- Session open or expired: title unchanged "Thanks for stopping by.", description
  "Stripe does not show a completed payment for this checkout.", panel "No completed
  payment", body "The checkout for this link was not finished or has expired. If your
  bank or card shows a charge, email {contact} before paying again. Otherwise you can
  start again on the donation page."
- Missing or malformed id, or Stripe 404: current text.

#334 (app/api/orders/webhook/route.ts and test, lib/donate/money-events.ts,
lib/email/donation-emails.ts)
A refund or dispute that matches no order is looked up in donation_receipts by payment
intent. Read or write failures throw (500, retried). No match still answers "no-order".
Refunded total never goes down; a closed dispute is not reopened by a late event.
charge.dispute.created emails the owner (adminEmailFor, imported, not edited). A failed
send answers 500; with no email key it logs and finishes.
New owner email: subject "Donation disputed: {amount}", heading "A donation was
disputed", body "A donor's bank has opened a dispute on a donation. Answer it in the
Stripe Dashboard before the deadline.", rows Amount, "Answer by" (or "Stripe gave no
deadline"), Reference; button "Open in Stripe".
The donation webhook needed no change.

#335 (app/api/cron/order-maintenance/route.ts and test, lib/donate/receipt-alerts.ts,
missing-receipts.ts, scripts/send-pending-donation-receipts.ts, app/admin/page.tsx,
components/admin/donation-health.tsx)
- Own settled step in the hourly job: one digest email for receipts unsent for over an
  hour (pending, sending, failed, deferred; test-mode rows excluded), 50 per run, each
  row stamped once, only after the send succeeds. A failed send fails the run.
  Email: subject "{n} donation receipt(s) not sent", heading "Donation receipts not
  sent", body "{n} donation receipt(s) did not go out within an hour of the donation. Run
  npm run donate:receipts to send what can still be sent.", button "Open the admin
  overview".
- Admin overview, new section "Donations": "Receipts not sent after an hour", "Open
  disputes", "Not available" on a failed read; "Run npm run donate:receipts to send what
  can still be sent." and "Answer each dispute in the Stripe Dashboard before its
  deadline."
- Script: also lists 30 days of paid sessions tagged ffbeacon_donation and reports any
  with no row (report only). Its empty message is now "No recorded donation is waiting
  for a receipt." Not run here (live Stripe).
- Not built: automatic receipt retry from the hourly job (mentioned by one verifier).
  Each try uses one of the 8 claim attempts, so an email outage would leave rows that
  neither the job nor the script could send.

#336 (components/donate/donate-form.tsx, app/donate/page.tsx)
- "One-time, in US dollars. Nothing repeats next month, and we never see your card
  number."
- "A donation is a gift to the person who builds FF Beacon. It is not a purchase. It adds
  no features and does not include a membership. Donors get no ranking boost, no private
  data and no say in a player's value."

Checks
- vitest: donate, donate webhook, orders webhook, order-maintenance, lib/donate,
  lib/email all pass (228 tests in the wide run; new tests for each behavior). No test
  renders the admin section.
- eslint on touched folders: clean.
- tsc: no errors in my files. Errors remain in other builders' work: membership-manage.ts,
  same-page-controls.test.tsx, manager-pulse/freshness.test.ts, relays/threads.ts.
- Not checked in a browser.

Noticed, not fixed
- app/privacy/page.tsx (about line 236) lists what the donation record holds and will not
  mention refund or dispute status. Proposed addition: "If a donation is refunded or
  disputed, the record also notes that."
- A donation whose webhook never arrives is found only by the script, not by the hourly
  alert or the admin page.
- supabase/migrations has two files numbered 0414 (from other builders).

Review fixes (findings 1 to 12 of review-M-WF06-1.md)

Changes
1. Tagged donation with no ledger row: a refund answers 500 (Stripe retries, stamped once
   the row exists). A dispute reads the payment intent; a failed read answers 500; if
   tagged ffbeacon_donation, a new dispute emails the owner with the payment intent id as
   reference and answers "donation-dispute-no-row". Untagged stays "no-order".
2. 0413 change: added "add column if not exists dispute_id text" (nullable, no default)
   and its column comment. Nothing else changed. Still additive and safe to apply with the
   old code running. money-events.ts uses it: a second dispute replaces a closed one and
   reopens; a late "created" for a closed dispute stamps disputed_at only and sends
   nothing; another dispute's later events are ignored; writes are conditional on the
   dispute id read, and a lost race answers 500.
4. lib/cron-runs.ts order-maintenance description.
5. Tab title. 6. Non-donation sessions show the "nothing to confirm" state.
7, 8. Script messages. 9. Test-mode disputes are not counted or emailed. 10. Admin text.
11. Cast removed. 12. Tests added, including components/admin/donation-health.test.tsx.
Also added metadata to the CheckoutSession and PaymentIntent types (lib/stripe/client.ts).

Privacy page (app/privacy/page.tsx), stage these two hunks only
- Added after "and whether the receipt was sent.": "If a donation is refunded or disputed,
  the record also holds the amount refunded, the status of the dispute and the dates."
- Retention entry now reads: "A row holds an amount, Stripe's identifiers, whether we
  managed to email a receipt, and any refund or dispute."

Sentences added or changed in this round
- Tab title: "Your donation"
- Admin: "Answer any dispute you have not answered yet in the Stripe Dashboard before its
  deadline."
- Cron description, added: "Last, it emails the owner once about donation receipts that
  have not gone out after an hour. If the error is only about donation receipts, orders and
  memberships were still handled. Otherwise, while it fails, a refunded or canceled member
  can be charged again."
- Script: "Stripe key mode: live." / "Stripe key mode: test or missing. Live donations are
  NOT checked by this run." / "... Check the donation webhook and resend the events from
  the Stripe Dashboard (up to 15 days after the event) or with the Stripe CLI (up to 30
  days):"
- Email wording is unchanged from the first build.

All other final copy is as listed above under #333 to #336, except the admin dispute
sentence, which is replaced by the one here.

Release steps, in order
1. Apply 0413 (with dispute_id).
2. Regenerate lib/database.types.ts.
3. Stripe Dashboard, live mode, Webhooks: the /api/orders/webhook endpoint is enabled and
   sends charge.refunded, charge.dispute.created, charge.dispute.closed,
   charge.dispute.funds_withdrawn, charge.dispute.funds_reinstated. The
   /api/donate/webhook endpoint sends checkout.session.completed and
   checkout.session.async_payment_succeeded.
4. Confirm production has STRIPE_ORDERS_WEBHOOK_SECRET, STRIPE_WEBHOOK_SECRET,
   RESEND_API_KEY and a STRIPE_SECRET_KEY that can read payment intents.
5. Push. Check the next order-maintenance run (minute 40) succeeds.
6. Run npm run donate:receipts -- --dry with the live Stripe key.

Checks
vitest (donate, webhooks, order-maintenance, lib/donate, lib/email, lib/stripe, cron-runs,
donation-health): 23 files, 289 tests pass. tsc: clean across the project. eslint on the
changed files: clean. No migration applied, no Stripe calls, no email, nothing committed.
