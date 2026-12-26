Review M-WF06-1: #333, #334, #335, #336 (security, code, database)

VERDICTS
- #333: safe to commit as built. Findings 5 and 6 are small and worth taking.
- #334: not safe until findings 1, 2 and 3 are fixed.
- #335: safe to commit once finding 4 is fixed (one description).
- #336: safe to commit as built.
- Migration 0413: safe to apply before the deploy. If finding 2 is taken, add its column to 0413 first.
No blocking finding.

WHAT I RAN
Database (project cilvpyivysjxpxbudkfa). Nothing persisted.
1. One select: payment_webhook_events grouped by endpoint, type, outcome and mode; donation_receipts
   grouped by status; its policies, grants, RLS flag and columns. Result: one webhook event ever stored
   (a live checkout.session.completed on "orders"); donation_receipts has NO rows; RLS on; one policy,
   donation_receipts_service_role_all, for service_role only.
2. list_migrations. 0413 is not applied, and no applied migration or other file uses 0413.
3. One execute_sql call, begin to rollback: the 0413 alter table and index (not the comments), then an
   insert shaped like the live donate webhook's, try_claim_donation_receipt, the refund update twice
   (500, then 200), the dispute close, then a second dispute "created", then reads as anon and
   authenticated and an update as authenticated. Results: the old insert and claim work; refunded_cents
   stayed 500; the second dispute changed nothing (finding 2); anon and authenticated saw 0 rows and
   the authenticated update changed 0.
4. One select after it: 0 rows, new column absent, so the rollback held.
Local: vitest on app/donate, app/api/donate, app/api/orders/webhook, order-maintenance, lib/donate and
lib/email: 19 files, 228 tests, all pass. eslint on the changed files: clean. I did not run typecheck,
build, the script, Stripe, or a browser. I read Stripe's public webhook and metadata documentation.

RELEASE STEPS, IN ORDER
1. Settle finding 2 (it may add a column), then apply 0413 and save the same SQL in the file.
2. Regenerate lib/database.types.ts.
3. Stripe Dashboard, live mode, Webhooks. The endpoint for /api/orders/webhook must be enabled and send
   charge.refunded, charge.dispute.created, charge.dispute.closed, charge.dispute.funds_withdrawn and
   charge.dispute.funds_reinstated. handoff.md line 1257 says all 14 types were set on 2026-12-24; the
   database has never received a refund or dispute event, so it cannot confirm that. The endpoint for
   /api/donate/webhook must be enabled and send checkout.session.completed and
   checkout.session.async_payment_succeeded. No new event type is needed.
4. Confirm production has STRIPE_ORDERS_WEBHOOK_SECRET, STRIPE_WEBHOOK_SECRET and RESEND_API_KEY.
5. Push. Check that the next order-maintenance run (minute 40) succeeds.
6. Run npm run donate:receipts -- --dry with the LIVE Stripe key. The ledger is empty, so any live card
   donation in the last 30 days will be listed as having no row.
Until the push, the old code answers a donation refund or dispute "no-order" and Stripe never resends it.
With no rows in the ledger there is nothing to backfill today.

FINDINGS

1. #334, should fix. lib/donate/money-events.ts:41 and :74; app/api/orders/webhook/route.ts:431 and :501.
   A refund or dispute on a donation that has no row is answered 200 "no-order" and is finished for good.
   That happens when the refund arrives before the donation webhook has succeeded, and always when that
   webhook is broken (the case #335 is about). If the row is written later it says nothing was refunded,
   and a dispute with a deadline produces no alert, which is the harm in #334.
   Change: refund: add metadata to StripeCharge. When no order and no row match and
   charge.metadata.product is "ffbeacon_donation", throw, so Stripe retries for up to three days. Stripe
   documents that payment intent metadata is copied to the charge, and createDonationCheckout sets it.
   Dispute: the event does not carry that tag. When neither matches, read the payment intent with
   retrievePaymentIntent (add metadata to its type). If the read fails, throw. If it is tagged as a
   donation, on "created" email the owner without needing a row (use the payment intent id as the
   reference), then answer handled with a reason such as "donation-dispute-no-row". Anything else stays
   "no-order". Do not throw after that email, or every retry sends it again.
   Tests: tagged refund with no row gives 500, then is stamped on the retry once the row exists; tagged
   dispute with no row emails once; untagged stays "no-order".

2. #334, should fix. lib/donate/money-events.ts:76-102 and 0413.
   The row does not say WHICH dispute it holds, so "closed" locks it forever. lib/commerce/disputes.ts
   records that one payment can be disputed twice. After the first closes, a second "created" updates no
   row: the status stays "won" (reproduced in the rollback test) and the admin "Open disputes" count
   misses it. If both are open, closing one marks the donation closed. The reverse fault is in the email:
   a late "created" for a dispute that has already closed still tells the owner to answer it.
   Change: add dispute_id text to 0413 and pass dispute.id. On "created": same id and closed, stamp only
   disputed_at and send no email; a different id, write the new id, status and disputed_at, clear
   dispute_closed_at, and email. On other events, write only when the id matches or is null; a "closed"
   for another id leaves the row alone. Make the update conditional on the dispute_id that was read and
   throw if no row changed. Do not copy the order timeline; the newest dispute is enough here.
   Tests: second dispute after a close; first closes while the second is open; late "created" sends nothing.

3. #334, should fix, same commit. app/privacy/page.tsx, the donation record paragraph (about line 236)
   AND the retention list (about line 682).
   The builder is right that a sentence is needed but named one place. The retention entry says "A row
   holds an amount, Stripe's identifiers, and whether we managed to email a receipt", which also stops
   being complete. The proposed sentence is true but leaves out the amount and dates.
   Change: in the first place add "If a donation is refunded or disputed, the record also holds the
   amount refunded, the status of the dispute and the dates." In the second, "A row holds an amount,
   Stripe's identifiers, whether we managed to email a receipt, and any refund or dispute."
   Another builder has uncommitted edits in this file; stage only these hunks. No new personal data is
   stored: amounts, dates and a Stripe status word.

4. #335, should fix. lib/cron-runs.ts:452.
   The order-maintenance description is what the owner reads when the job fails. It does not mention
   donation receipts and says "While it fails, a refunded or canceled member can be charged again". This
   change adds a failure that has nothing to do with members: with Resend down, or no email key, and one
   stuck receipt, the run fails every hour.
   Change: add "Last, it emails the owner once about donation receipts that have not gone out after an
   hour." and end with "If the error is only about donation receipts, orders and memberships were still
   handled. Otherwise, while it fails, a refunded or canceled member can be charged again."

5. #333, minor. app/donate/thanks/page.tsx:16.
   The browser tab title is always "Thank you", and a screen reader reads it first, including on "We could
   not check yet" and "No completed payment". Change the title to "Your donation".

6. #333, minor, older than this change. app/donate/thanks/page.tsx:91-107.
   The page never checks that the session is a donation. A buyer who puts their own order or membership
   session id in the address sees "Your $X donation came through", and the donation analytics event fires.
   It shows only a status and an amount, and needs a session id Stripe made. Change: add metadata to
   CheckoutSession and treat a product other than "ffbeacon_donation" as "unknown". Add a test.

7. #335, minor. scripts/send-pending-donation-receipts.ts:62.
   It lists 30 days and says to resend from the Stripe Dashboard. Stripe's documentation allows Dashboard
   resends for 15 days after the event and CLI resends for 30. Change the message to say "from the Stripe
   Dashboard (up to 15 days after the event) or with the Stripe CLI (up to 30 days)".

8. #335, minor. lib/donate/missing-receipts.ts. With a test key the script compares test sessions with
   the production ledger and prints them as missing donations. Print the mode of the key above the
   list. The same run should not be read as clean for live donations when the key is a test key.

9. #334, minor. Test mode is handled two ways. lib/donate/receipt-alerts.ts:94 counts test-mode disputes
   while the receipts count leaves them out. Add .not("livemode", "is", false) to the dispute count, and
   skip the owner email when event.livemode is false.

10. #334, minor. components/admin/donation-health.tsx:34. charge.dispute.updated is not subscribed, so a
    dispute that has been answered still counts as open until the bank decides, and the page keeps saying
    to answer it. Change to "Answer any dispute you have not answered yet in the Stripe Dashboard before
    its deadline."

11. #334, minor. app/api/orders/webhook/route.ts:490. StripeDispute already has evidence_details, so
    the cast is not needed. Use dispute.evidence_details?.due_by ?? null.

12. #334 and #335, minor, tests. Missing: the dispute with no email key (answers 200, and says so in the
    log); a donation step that rejects makes the hourly run answer 500; the test-mode exclusion
    and the one-hour cutoff (the fake records the calls but nothing asserts them); a render of
    DonationHealth with null and with zero; funds_withdrawn updates the status and sends nothing.

QUESTIONS IN THE BRIEF
- Missing columns: keep the 500. If 0413 were late, only donation events would fail, orders would not,
  and Stripe's retries would record them once it is applied. Tolerating it would lose the event.
- Which webhook: charge events carry a payment intent and no session. The donate webhook drops every
  type but its two, so an event cannot be handled twice. The orders endpoint is the one subscribed.
- Signature: checked on the raw body before parsing or any read, and fails closed without the secret.
- Repeats: a finished event id is refused by the ledger. Partial and repeated refunds are safe because
  Stripe sends a running total and the update only raises it.
- Dispute email: sent after the stamp; a failed send answers 500 and is retried. A crash between the send
  and the ledger stamp, or two deliveries at once, could send it twice, which is acceptable for an alert
  with a deadline. It carries the amount, the deadline, the session id and a Dashboard link, and nothing
  about the donor. With no email key it answers 200, logs, and the admin count shows the dispute; it is
  not sent later when the key is added.
- Hourly job: minute 40 of every hour in vercel.json. It reads up to 50 ledger rows and never leagues.
  "Once" is a stamp written after the send, not a claim before it. That is the right order here: a
  claim first could lose the alert. The cost is a repeat if the stamp fails, and the run then fails too.
- No automatic retry: right. The brief asks for an alert, the second verifier agrees, and the
  builder's reason is true: every claim uses one of 8 attempts (0270). A receipt left "deferred" by a
  missing email key therefore still needs the script to be run by hand.
- Script: the missing-row report only reads, pages Stripe by cursor, and looks up at most 100 ids at a
  time. A failed read throws.
- Thank-you page: status and amount come from Stripe, never the address. A made-up id gives "unknown" or
  "unchecked", and neither claims a payment. Both new states are in the h1, the intro and the panel of a
  server-rendered page, so they are read on load and need no live region. The sentences are plain and true.
- 0413: additive, constant defaults, no table rewrite; names describe our data; the access matrix is there;
  no policy change is needed. The index is not unique and does not need to be: idempotence rests on the
  unique session id and the event ledger.
- Collision: the only edits in the webhook route are this builder's (one import moved, two "no order"
  branches). It uses adminEmailFor, stripeDashboardUrl and loadCommerceSettings from files others are
  changing; their current versions fit. Rerun the webhook tests after the commerce work lands.
- Tests against the old code, by reading and not by reverting: the new-state tests, the donation
  webhook tests, the cron step test and the library tests would fail. The 404 and malformed id test would
  pass, as it should: it guards text that did not change.

LOOKED AND FOUND NOTHING
#336 copy, including a search of app, components and lib for the old claims elsewhere; escaping in the owner
emails; rate limit order on the thank-you page; heading order and names in the admin section; client access to
the new columns; dashes and other non-ASCII punctuation in the new copy I read.
