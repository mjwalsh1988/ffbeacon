Reviewed: 24 files in full, about 11,700 lines, plus parts of 5 more, about 900 lines. Skipped: the parts of app/actions/commerce.ts, app/admin/orders/[order_id]/page.tsx, lib/email/order-emails.ts, app/api/orders/webhook/route.test.ts and migration 0398 that this flow does not use; the deeper membership helpers (renewal-start.ts, perk-codes.ts, open-chargebacks.ts, waiting-renewal.ts, store.ts, hold-emails.ts, lib/membership/notify.ts) and the body of the grant_membership_period SQL function were not opened, so nothing is claimed about them.

## Flow map

1. Stripe posts to /api/orders/webhook. The session middleware skips this address (middleware.ts:72). Anyone can call it, so the signature is the only door.
2. The raw body is read (app/api/orders/webhook/route.ts:470) and the signature is checked before anything is parsed (route.ts:476, lib/donate/webhook-signature.ts:81). It uses a constant-time compare and a 5 minute window, and refuses everything when the secret is missing. A failure answers 400.
3. Event types outside the handled list are answered 200 and dropped with no record (route.ts:501). The handled list is 14 types (route.ts:84): 4 checkout session events, charge.refunded, 4 dispute events, 2 invoice events, 2 subscription events and customer.updated.
4. The event id is inserted in payment_webhook_events (route.ts:129, table in supabase/migrations/0351_payment_webhook_events.sql:18). A finished repeat stops here (route.ts:148). An unfinished one is processed again (route.ts:151).
5. Paid session: the order is found by session id, then by the order id in the session metadata (route.ts:171). Amount and currency are compared with the order (route.ts:231, lib/commerce/reconcile.ts:39). The database function try_mark_order_paid (final version supabase/migrations/0398_beacon_plus.sql:365) moves the order to paid for one caller only (lib/commerce/orders.ts:879). Then the redacted event (orders.ts:893) and a "paid" timeline row (orders.ts:901) are written, and a membership gets its access, review code and renewal (orders.ts:917, lib/membership/fulfill.ts:39).
6. After the answer to Stripe: the receipt, any review code email and the owner's "order paid" notice (orders.ts:924).
7. A session with the wrong amount: the order is not marked paid. The reported amount and an internal timeline row are written, and the owner is emailed (reconcile.ts:53).
8. A payment for an order already paid: the second payment id is stored, an internal timeline row is written and the owner is emailed (route.ts:276).
9. Checkout finished with the money still to come (a bank payment): a "Payment in progress" row (route.ts:363). If the bank payment later fails: a timeline row and email E7 (route.ts:333). An expired page marks the order expired, only for the current session (route.ts:325).
10. charge.refunded: the order is found by payment id (route.ts:383). The refund total is written with a conditional update (orders.ts:1038), a full refund takes a membership back (orders.ts:1081), and email E8 goes to the customer (route.ts:420).
11. Disputes: found by payment id (route.ts:440). The status and an internal timeline row are written, a loss is recorded as money gone, renewals are held or ended, and the owner is emailed (lib/commerce/disputes.ts:392).
12. Renewal events: a renewal order is created once per invoice, marked paid by the same path, and the subscription row is brought in line with Stripe (lib/membership/renewals.ts:648). Declined cards (renewals.ts:744), changed subscriptions (renewals.ts:816) and ended ones (renewals.ts:855) each have a handler. customer.updated moves the renewal to a newer saved card (lib/membership/stripe.ts:1292).
13. On success the event is stamped complete (route.ts:154). On any thrown error the answer is 500 and the stamp stays empty, so Stripe retries (route.ts:536).
14. Safety net: the hourly job finds unrecorded card payments (lib/commerce/maintenance.ts:175), resends receipts (maintenance.ts:213) and repairs memberships (lib/membership/maintenance.ts:1435).

What holds up in this trace: a forged request cannot get past the signature. The price and the order are taken from the database and compared with Stripe. Two deliveries at once cannot mark an order paid twice. A failed main database write answers 500 and is retried. The customer cannot read the internal order columns or rows (migrations 0353 and 0405).

## Manual test steps

Do these with Stripe test mode keys and a test webhook secret. A local copy still writes to the production database, so every step below leaves real rows that need deleting afterward.

1. Resend a finished event from the Stripe Dashboard (Webhooks, the orders endpoint, an old event, Resend). Expect 200 with "duplicate-event". Writes nothing, sends nothing.
2. Pay a test order by card. Writes: one ledger row, the order as paid, a "Payment received" timeline row. Sends: the receipt to the buyer and the paid notice to the owner.
3. Refund part of that payment in Stripe, then the rest. Writes: the refund total and one timeline row each time. Sends: one refund email each time.
4. Pay with Stripe's test card for disputes. Writes: the order as paid, then an open chargeback. Sends: the receipt, the paid notice and the chargeback notice to the owner.
5. In the Stripe Dashboard, look at Settings, Payment methods. If any bank debit method is on, pay a test order with Stripe's failing test bank account. Writes: "Payment in progress", then "The payment did not go through". Sends: email E7. Then press the pay button on the order and see whether it opens (finding WF04-WF-01 says it will not).
6. Let a test payment page expire. Writes: the order as expired and one timeline row. Sends nothing.

## Findings

### WF04-WF-01
- Category: Write flow
- Severity: High
- Title: An order gets stuck for good when a bank payment fails
- What is wrong: Some payment methods, such as a bank debit, take days and can fail after checkout. When that happens the buyer gets an email saying they can try again from the order. The order page then refuses with "Your bank is still confirming the payment", and it keeps refusing. The buyer cannot pay again, switch to PayPal or Venmo, or cancel, and the owner's cancel and confirm buttons refuse for the same reason. This only happens if a delayed payment method is switched on in the Stripe Dashboard, which this audit could not see.
- Location: app/api/orders/webhook/route.ts:333; lib/commerce/stripe.ts:65-70; lib/commerce/stripe.ts:174; app/actions/commerce.ts:537, 638 and 770; app/admin/orders/actions.ts:286 and 474; lib/commerce/maintenance.ts:205; lib/email/order-emails.ts:550
- Evidence: The failure handler writes a timeline row and an email and leaves the order unpaid with the same session. closeOpenSession then reads a session that is "complete" but not paid and answers "pending": `return paid ? "paid" : "pending";`. Every action stops on "pending". The hourly job skips it too: `if (session.data.status !== "expired") continue;`. The checkout does not limit payment methods (lib/stripe/client.ts:29-35), so the Dashboard setting decides.
- How checked: code trace only
- Proposed fix: In the async_payment_failed handler, when the session is still the order's current one, mark the order expired and clear stripe_session_id in one conditional update before the email. closeOpenSession then answers "proceed" and the retry works. Or have closeOpenSession read the payment itself when a session is complete and unpaid, and answer "proceed" when that payment has failed.
- What the fix could break: Clearing the session id removes the main way a late event finds the order, but the order id in the metadata still finds it. The hourly job would no longer ask Stripe about that session. A test should cover retry, switch and cancel after a failure.
- Needs database change: no (a data fix only if an order is already stuck)
- Effort: small
- Confidence: medium, because the code path is clear but it depends on Stripe keeping a failed session as "complete" and on a delayed method being on

### WF04-WF-02
- Category: Write flow
- Severity: Medium
- Title: A refund or chargeback that arrives before its payment is recorded is dropped for good
- What is wrong: Refund and chargeback notices are matched to an order by the payment id, which is stored only once the order is marked paid. If the refund notice is handled first, for example while Stripe catches up after an outage, the site answers "finished" and Stripe never sends it again. When the payment is recorded later, the order shows as paid in full, and a refunded member is given access and a card renewal. A chargeback handled that way never reaches the owner through the site. Renewals already have a guard for refunds; first payments do not.
- Location: app/api/orders/webhook/route.ts:383-384; app/api/orders/webhook/route.ts:440-441; app/api/orders/webhook/route.ts:236; lib/membership/renewals.ts:611-646; lib/commerce/maintenance.ts:135; lib/commerce/reconcile.ts:150
- Evidence: `if (!found) return { handled: false, reason: "no-order" };` is stamped complete and answered 200, with no log line. recordEarlierRefund says of renewals: "Its own event found no order and is not sent again", and it is called only from handleInvoicePaid. The webhook, the order page check and the hourly job all mark a first payment paid without asking Stripe about refunds. A payment with the wrong amount is in the same position, because its payment id is kept only in a timeline row (reconcile.ts:73-86).
- How checked: code trace only
- Proposed fix: After a first card payment is recorded, run the same "was it already refunded" check that renewals use, before the membership renewal is set up if possible. For a notice with no order, look at the payment's own metadata, which carries product "ffbeacon_order" and the order id (lib/commerce/stripe.ts:141-143). If it names an order that is still unpaid, answer 500 so Stripe retries. Donations share this Stripe account, so a plain "retry when no order" would be wrong.
- What the fix could break: One more Stripe call on each payment. If the retry rule is too wide, donation refunds would be retried for days.
- Needs database change: no
- Effort: medium
- Confidence: high on the code path, medium on how often the events arrive in that order

### WF04-WF-03
- Category: States and resilience
- Severity: Medium
- Title: Alert emails to the owner are tried once and then lost
- What is wrong: The owner's emails about a paid order, a chargeback, a double payment and a wrong amount are each sent a single time. If the email service is down at that moment, the failure goes to the server log and nothing tries again. The customer's receipt does have an hourly retry. The owner could miss a paid review with a due date or the deadline to answer a chargeback, unless he opens the admin orders page, where chargebacks, double payments and wrong amounts are still flagged.
- Location: lib/commerce/notify.ts:55-64; lib/commerce/orders.ts:924-929; app/api/orders/webhook/route.ts:247, 290 and 452; lib/commerce/maintenance.ts:213
- Evidence: `console.error("[orders] admin notice failed", order.order_number, result.error);` is the only thing that happens on a failure, and a missing email key is not logged there at all. retryReceipts calls sendReceipt only. No timeline row is written for an owner notice.
- How checked: code trace only
- Proposed fix: Write an internal timeline row when an owner notice fails, and have the hourly job retry those rows a few times.
- What the fix could break: A retry could send the same alert twice if the first one did go out and its answer was lost. That is harmless for an alert.
- Needs database change: no, if timeline rows are used as the record
- Effort: medium
- Confidence: high, because the send function and the hourly job were both read in full

### WF04-WF-04
- Category: Write flow
- Severity: Low
- Title: If the server stops partway, the timeline entry and some emails are never written
- What is wrong: The payment, the refund and the second payment are each saved first, and the timeline row and emails follow. If the server is cut off in between, Stripe sends the event again, but the site sees the money already recorded and skips the rest. The money and the membership stay right, because other steps repair them. What can be missing is the "Payment received" or "Refunded" line, the refund email to the customer, and the owner's notice of a paid order or a second payment.
- Location: lib/commerce/orders.ts:879-907; app/api/orders/webhook/route.ts:277-289 and 301; lib/commerce/orders.ts:1038-1078; app/api/orders/webhook/route.ts:414-418
- Evidence: On the repeat, markPaidIfWon returns `if (!data) return { won: false, error: null };` and the route answers "already-paid" with no follow-up. For a second payment the stored id then equals the incoming one, so isSecondPayment is false. For a refund the answer is "refund-already-recorded" with no email. A timeline row that fails to write is only logged (orders.ts:172), and these callers ignore the result.
- How checked: code trace only
- Proposed fix: On the "already" branches, check whether the matching timeline row exists, and write it and queue its notice when it does not.
- What the fix could break: A repeat that overlaps the first delivery could write the row twice, so the check should run only for an event whose ledger row was left unfinished.
- Needs database change: no
- Effort: medium
- Confidence: high on the code path, though the time window is very short

### WF04-WF-05
- Category: Write flow
- Severity: Low
- Title: A double payment is marked settled too early
- What is wrong: When an order is paid twice, the second payment is flagged until it is returned. Any refund on it clears the flag, even a refund of one dollar. A chargeback on it also clears the flag, and the site sends the owner no email about that chargeback. If a third payment arrives, it replaces the record of the second, and it is not flagged at all when the second was already settled.
- Location: app/api/orders/webhook/route.ts:387-402; lib/commerce/disputes.ts:164-171; app/api/orders/webhook/route.ts:277-280; lib/commerce/figures.ts:59
- Evidence: The refund branch never looks at charge.amount_refunded. The chargeback branch returns `columns: { duplicate_resolved_at: eventIso }` with `notify: null`. The third payment writes only `{ duplicate_payment_intent_id: paymentIntentId }`, so an old duplicate_resolved_at stays and the attention rule reads it as settled. The third payment does still send its own email.
- How checked: code trace only
- Proposed fix: Clear the flag only when the refund covers the whole second payment, send the chargeback notice for a second payment too, and set duplicate_resolved_at to null when a new second payment is stored.
- What the fix could break: The existing test "stamps the duplicate when the dispute is on it" (route.test.ts:660) expects the current behavior, so the owner should confirm the chargeback part first.
- Needs database change: no
- Effort: small
- Confidence: high, because each branch is short and was read in full

### WF04-WF-06
- Category: Write flow
- Severity: Low
- Title: A refund after a partly lost chargeback is counted short
- What is wrong: The site keeps one running total of money returned, which includes both refunds and lost chargebacks. A refund notice from Stripe carries a total of refunds only. The site subtracts its mixed total from Stripe's refund total, so money lost to an earlier chargeback hides part or all of a later refund. An order returned in full can then still show as partly paid, and a membership would keep its access and renewal.
- Location: app/api/orders/webhook/route.ts:406-408; lib/commerce/orders.ts:1018-1050
- Evidence: `deltaCents: stripeTotal - order.refunded_cents`. Example: a 44.99 order loses a 5.00 chargeback, then the other 39.99 is refunded. The step is 39.99 minus 5.00, so the recorded total is 39.99 and `full` is false.
- How checked: code trace only
- Proposed fix: Keep the cents lost to chargebacks beside the list of counted disputes in the order's metadata, and add them to Stripe's refund total before subtracting.
- What the fix could break: Older orders have no such figure, so it must default to zero. The admin's own refund button uses the same total and needs a test beside it.
- Needs database change: no
- Effort: small
- Confidence: high on the arithmetic; chargebacks for part of a payment are rare

### WF04-WF-07
- Category: Wiring
- Severity: Low
- Title: The Cancel order button on a wrong-amount payment never works
- What is wrong: When Stripe reports a different amount, the admin order page offers two buttons, Confirm payment anyway and Cancel order. Cancel asks Stripe about the payment page, hears that it was paid, and answers "This order has just been paid. Refresh the page." The order is not paid and refreshing changes nothing. The only way to clear the warning is to confirm the wrong amount.
- Location: components/admin/order-banners.tsx:107-114; app/admin/orders/actions.ts:467-473; lib/commerce/reconcile.ts:142-148
- Evidence: cancelOrderAction returns early when closeOpenSession answers "paid". The check with Stripe that it runs first returns "unchanged" for a wrong amount, and its result is not looked at. confirmManualPaymentAction skips this check for a wrong amount (actions.ts:271) and cancelOrderAction does not.
- How checked: code trace only
- Proposed fix: In cancelOrderAction, skip the paid-session stop when mismatch_amount_cents is set, and tell the admin to refund the payment in Stripe.
- What the fix could break: A canceled order would have taken money that must be returned by hand, so the message has to say so.
- Needs database change: no
- Effort: small
- Confidence: high, though a wrong amount should not happen through the site's own checkout

### WF04-WF-08
- Category: Write flow
- Severity: Suggestion
- Title: A refund that later fails at the bank is not noticed
- What is wrong: A refund can be accepted by Stripe and then fail, for example because the card account is closed. The site does not listen for that. The order stays marked refunded, the customer has been emailed that it was, and a member has lost access, while the money is back with the owner.
- Location: app/api/orders/webhook/route.ts:84-90; app/api/orders/webhook/route.ts:414-418
- Evidence: None of the 14 handled event types reports a failed refund, and refunded_cents is only ever raised (lib/commerce/orders.ts:962-966).
- How checked: code trace only
- Proposed fix: Handle Stripe's failed refund event by writing an internal timeline row and emailing the owner. Leave the order as it is for him to decide.
- What the fix could break: Nothing in the existing paths. The new event type must also be switched on for the endpoint in the Stripe Dashboard.
- Needs database change: no
- Effort: small
- Confidence: medium, because the gap is certain but the exact event name should be checked against Stripe's current documentation
