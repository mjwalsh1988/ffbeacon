Build report L-WF04-1: orders webhook (refunds, chargebacks, double payments)

Issues: #1310, #1311, #1312, #1313, #1609. All built. No migration (0445 not used).

Files changed
- app/api/orders/webhook/route.ts, route.test.ts
- lib/commerce/orders.ts
- lib/commerce/disputes.ts, disputes.test.ts
- lib/commerce/notify.ts
- lib/commerce/earlier-refund.ts (new)
- lib/commerce/cut-off-delivery.ts (new)
- lib/membership/renewals.ts
- lib/email/order-emails.ts, order-emails.test.ts

#1310 A refund or chargeback before its payment
- Both halves are built, with the verifiers' limits.
- The renewals' "was it already refunded" check moved out of lib/membership/renewals.ts into
  lib/commerce/earlier-refund.ts. markPaidIfWon now runs it for a first card payment, after
  the paid row and before the membership gets its access and renewal. That one place covers
  the webhook, the order page check and the hourly job. Renewals still ask for themselves.
- A full refund found this way: no receipt, no paid notice, no access. The customer gets the
  refund email (E8). A partial one: receipt, then E8.
- If Stripe cannot be read, the payment stays recorded and its emails go out. The webhook then
  answers 500 and the retry asks again. The order page check and the hourly job only log it.
- The webhook also asks when it finds the payment already recorded (order page check, hourly
  job, or a card order confirmed by hand).
- A payment of the other Stripe mode is not asked about.
- A refund or chargeback with no order: if the payment's own tags name one of our orders that
  is unpaid or expired, the answer is 500. Wrong-amount orders, canceled orders, unknown ids
  and other products still answer "no-order". A dispute reads the payment from Stripe for its
  tags. A refund uses the tags on the charge.

#1311 Work lost when the server stops partway
- claimEvent now also reads received_at. An unfinished event is "recent" (under 300 seconds)
  or "dead". maxDuration = 300 is now written in the route so that limit is a known figure.
- Dead: the missing "Payment received", "Refunded" or "Partly refunded", or second payment row
  is written and its email queued. Recent, with something missing: 500, so Stripe comes back.
  A first delivery never runs any of this.
- Two additions beyond a missing row, for a cut off after the row but before the emails:
  no refund email on the timeline sends it, and no receipt attempt sends the paid notice.
  No refund email is sent for a refund the admin typed in or for a chargeback.
- Not covered: a process that dies inside after(), as the verifier said; and the owner's paid
  notice when the hourly job has already tried the receipt before the event comes back. Two
  late retries at the same moment could still write a row twice.

#1312 A double payment settled too early
- A refund settles the second payment only when amount_refunded reaches the charge's own
  amount. A partial one adds an internal note and keeps the flag.
- A third payment clears duplicate_resolved_at, so it is flagged.
- A chargeback on a second payment never clears the flag. The owner is emailed when it opens
  and when it closes, with a link to the second payment. The order's own dispute columns and
  money are not touched. An "opened" notice that arrives after the close sends no email.
- The verifiers asked for the owner's agreement on the chargeback part. The issue is marked
  APPROVE with no note, so it was built as proposed. A lost chargeback also keeps the flag up;
  the email says to press Mark duplicate refunded.
- lib/commerce/figures.ts needed no change.

#1313 A refund after a partly lost chargeback
- recordRefund writes chargeback_cents in the order's metadata, in the same conditional update
  as refunded_cents and counted_disputes. It is the amount applied after the cap.
- newRefundCents adds it to Stripe's total before the cap. The webhook and the earlier refund
  check both use it. Older orders read as zero.

#1609 A refund that fails
- Checked against docs.stripe.com/refunds on 2026-12-30: the event is refund.failed, with a
  Refund object carrying payment_intent, amount and failure_reason. The amount returns to the
  Stripe balance.
- The webhook handles it: one internal note per refund id and one email to the owner. The
  order is unchanged. Only the refund id, payment id and amount are stored, with the reason in
  the note's text.

New text, all for the owner only. Nothing a visitor reads changed.
Timeline
- "Duplicate payment partly refunded in Stripe" / "$X has gone back so far. The rest still has to be refunded."
- "Chargeback opened on the duplicate payment"
- "Chargeback opened on the duplicate payment (this notice arrived after it closed)"
- "Stripe withdrew the disputed funds of the duplicate payment"
- "Stripe returned the disputed funds of the duplicate payment"
- "Chargeback on the duplicate payment closed: won" (or lost, or closed)
- "A refund failed in Stripe" / "A refund of the duplicate payment failed" / "$X did not reach the customer. Reason: expired or canceled card."
Chargeback opened email, second payment
- "It is on the second payment for this order. The first payment and the order have not changed."
- "The duplicate payment stays flagged on the order until it is refunded or you press Mark duplicate refunded."
Chargeback closed email, second payment
- "It was on the second payment for this order. The first payment and the order have not changed."
- "$X went back to the customer."
- "Press Mark duplicate refunded on the order if that was all of it."
- "Refund it in Stripe, then press Mark duplicate refunded on the order."
Failed refund email, subject "[Orders] FFB-100001: a refund of $X failed"
- "Stripe could not return $X to the customer. Reason: declined."
- "The money goes back to your Stripe balance, so the customer does not have it."
- "The site has not changed the order. If it was refunded in full, the member's access is still off."
- "The site has not changed the order."
- "It was a refund of the second payment for this order."
- "Pay the customer back another way, or decide what to do on the order page."

DATABASE STEP: none.

DASHBOARD STEP (Stripe, live mode, after the deploy)
1. Developers, Webhooks, open the endpoint for https://ffbeacon.com/api/orders/webhook.
2. Edit the endpoint and add the event refund.failed. It then sends 15 event types.
3. Save. Do the same on a test mode endpoint if there is one.

Tests
- New or changed cases for each issue in route.test.ts, disputes.test.ts and
  order-emails.test.ts.
- Existing tests changed because the behavior changed: the two that pinned the chargeback on a
  duplicate (named by the verifiers); the two duplicate refund tests now send a charge amount;
  "takes a membership back when the first delivery died" now expects 500 on an immediate
  repeat, then the finished work and the email once the first delivery is over.
- vitest, last run: lib/membership, app/api/orders/webhook and app/admin/orders, 54 files and
  1389 tests pass. Run before it: lib/commerce and order-emails.test.ts pass.
- One test in lib/membership/renewals.test.ts ("leaves a draft alone when the end was not
  ours") failed once in between. It covers handleDeleted, which another builder was editing in
  renewals.ts at that time. It passed on the next run.
- tsc: clean on the last run. eslint: clean on every file above.
- Not run against real Stripe.

Shared files
- lib/membership/renewals.ts also holds another builder's edit in handleDeleted. Not mine and
  not touched.

Noticed, not fixed
- A failed refund on a donation is answered "no-order", so nobody is told.
- When a third payment replaces the second on an order, a later refund of the second finds no
  order. The timeline still has its id.
- A lost chargeback cut off after its money was saved never gets its "Refunded" row on the
  repeat. Its "Chargeback closed" row and the email are written.

Review fixes

Finding 1 (work that belongs to another caller still running)
- lib/commerce/cut-off-delivery.ts: missing work is now done only when the event's own earlier
  delivery is over AND the order has not been saved for 300 seconds. Otherwise the answer is 500
  and Stripe sends the event again. This covers the payment row and paid notice, the refund row
  and email, and the second payment's row.
- The order's updated_at comes from the row read before this delivery's own writes. The column,
  its trigger (0345) and its type already exist, so the Order type needed no change and there is
  no DATABASE STEP.
- app/api/orders/webhook/route.ts: claimEvent uses the same limit through mustBeOver. The route's
  maxDuration must stay a plain number, so a comment names the two places to change together.
  The signature check and the ledger order are unchanged.
- Still possible: two late deliveries at the same moment, on an order nobody has saved for 300
  seconds, can both do the missing work. The file comment says so.

Tests, app/api/orders/webhook/route.test.ts
- New: the refund came first and both are retried together, one refund email; no second refund row
  between the payment delivery's writes; a payment or second payment someone else just recorded.
- All three fail with the new condition taken out, and pass with it.
- The fake database now sets updated_at on every order write, as the trigger does, and a single
  row read returns a copy. "takes a membership back" also ages the order, not only the event.
- vitest on app/api/orders/webhook and lib/commerce: 32 files, 475 tests pass. tsc and eslint clean.
