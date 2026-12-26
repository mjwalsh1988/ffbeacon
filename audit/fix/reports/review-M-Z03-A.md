VERDICT: safe to commit once findings 1 and 2 are fixed. No blocker, no high, 2 medium, 9 low.

Nothing found that charges a wrong amount, charges twice or loses a payment. Prices still come from the products table at order time and never from the settings.

How checked: diffs and new files read, callers of every changed read function traced. vitest on the batch: 28 files, 438 tests pass; then components/commerce, lib/commerce, app/admin/orders, lib/email and the order page auth test: 53 files, 873 tests pass. tsc: no error in this batch (3 errors in lib/membership/stripe.test.ts, another batch). One read-only database query. No browser, no screen reader, no Stripe call, no PostgREST request.
Live facts: commerce_settings has no saved settings, so the store runs on the code defaults (10 open orders, 6 checkouts a minute, PayPal and Venmo held 7 days). There are 2 orders: 1 paid and delivered, 1 canceled. One E5 email, sent. No failed emails.

FINDINGS

1. MEDIUM (#265). A half-finished delivery can still be silent.
Where: app/admin/orders/actions.ts:839 (firstDelivery) and 867-890 (rollback).
Scenario: the database stops answering during publish. The sections fail, and the rollback goes to the same database a moment later, so it is likely to fail too. Or the function is killed between the two writes, so the catch never runs. The order reads delivered with delivered_at set and no review on it. When the admin publishes again it counts as an update: the customer's timeline says "We updated your review", and "Your review is ready" is never emailed unless the admin remembers the Resend button. Needs attention does not list the order, because loadFailedDeliveryOrderIds only finds a recorded failed email and here none was tried.
Fix: keep the rollback, and also
 a. When order.delivered_at is set, read order_events for a "delivered" event on this order. A read error returns an error before any write. firstDelivery = no delivered_at, or no such event. A retry then writes the event and sends E5. The conditional status move at line 855 must still key on delivered_at being null, not on the new firstDelivery. The one live delivered order has its event (builder's check), so the old-order risk in the brief does not apply.
 b. Have the attention read also return paid, delivered review orders from the last 30 days that have no "delivered" event.
 c. Shorten the message to: "The review could not be published, and the order still reads delivered. Publish again."
 d. Tests: retry after a failed rollback sends E5; an ordinary update does not; a failed event read writes nothing.

2. MEDIUM (#235). A customer who has already sent the money can be stuck, with advice they cannot follow.
Where: lib/commerce/orders.ts:709 (countUnpaidReviews); app/actions/commerce.ts:83, 255 and 469.
Scenario: someone orders three reviews by Venmo, pays all three and presses "I sent the payment". Those orders stay awaiting_confirmation until the owner confirms. A fourth order is refused with "Pay for one or cancel one", but all three are paid and a reported order cannot be canceled (commerce.ts:813).
Fix: keep counting reported orders, because leaving them out lets an abuser press the button and carry on. Return both counts (all, and those with customer_reported_paid_at set). When every counted order is reported, say instead: "You have 3 review orders with a payment we are still confirming. You can order another once one is confirmed." Test both sentences. See owner question 1.

3. LOW (#237). One failed read on a fresh server closes the offers for a full minute.
Where: lib/commerce/offer.ts:34-37.
loadCommerceSettings does not keep the closed fallback, but loadOfferState stores the result built on it for 60 seconds. The order actions read again each time and are not affected.
Fix: in loadCommerceSettings, when the read fails and lastGood is null, try once more before falling back; or do not memoize an offer built on the fallback.

4. LOW (#265). "Nothing changed" can be untrue.
Where: app/admin/orders/actions.ts:889.
If the database saved the sections but its answer was lost, the status goes back to in progress while the sections are published, and order-sheet.tsx:283-285 shows published sections on an order in progress. The customer can read the review before the email. Pressing publish again repairs it and sends the email.
Fix: say "The review may not have been published. Publish again."

5. LOW (#266). A failed chargeback count still reads as none in the owner's paid email.
Where: lib/commerce/notify.ts:124, history?.openChargebacksElsewhere ?? 0.
Fix: pass null through and have buildAdminOrderPaid say "Other open chargebacks could not be checked."

6. LOW (#267). The flag only covers failures that were recorded.
Where: lib/commerce/orders.ts:489 and 880.
If the background send dies, or the insertEvent for the failed email fails, no event exists and the order is not listed. Also, an account with no email address stays in Needs attention for good, as a failed receipt already does.
Fix: optional. Finding 1b could be widened to delivered orders with no E5 event at all.

7. LOW (#264). The questions form tells people to do what loses their text.
Where: components/commerce/intake-update-form.tsx:36.
The form keeps the answers, then says to reload, which clears them.
Fix: "The answer did not arrive, so your answers may or may not be saved. Copy them, then reload the page to check before you send them again."

8. LOW (#236). The address key is an unsalted sha256.
Where: app/api/guide/submit/route.ts:42.
Anyone holding the ledger could test a guessed address against it. The nightly cleanup removes rows after about a day, so exposure is short, and the privacy page's "deleted within about two days" is true of it.
Fix: use HMAC with the existing IP salt and a "guide-confirmation" purpose, inside the after() block with a catch that skips only the confirmation.

9. LOW (#235). Orders sent at the same instant can pass the limit.
Where: app/actions/commerce.ts:253-265.
Not race safe: the count and the insert are separate, so up to 6 requests in one minute (the checkout limit) can all read a low count. The brief accepts this. No fix needed now. If it is ever abused, count under a lock in the database.

10. LOW (tests).
publish-delivery.test.ts ignores the filters, so it would pass if the rollback lost its conditions. The checkout form's in-progress sentence and the admin page's history sentence have no test (the builder says so).
Fix: record the eq calls and assert fulfillment_status and delivered_at; add the two render tests.

11. LOW (tidy).
Two doc comments in a row on one prop (components/commerce/checkout-form.tsx:67-68), a double blank line (lib/commerce/orders.ts:1250-1251), and one overlong comment line (guide submit route.ts:28).

PER ISSUE

#235 Built as briefed. The limit is MAX_UNPAID_REVIEWS_PER_ACCOUNT = 3, a constant in lib/commerce/constants.ts, not an admin setting. Unpaid means a review order, not a membership, that is unpaid or awaiting confirmation and not past its expiry. Checked on the server after the duplicate guard and before the rate limit and the context build. Paid orders never count. Paying an existing unexpired order is never blocked; an expired or lapsed one is counted. Findings 2 and 9.

#265 The rollback is correct and conditional. No double email in the paths read: the email goes only after both writes succeed. Findings 1 and 4.

#264 All five calls catch, rethrow framework errors and keep the form. Messages use the existing alert or status regions, and checkout moves focus to its alert. dropped-connection.test.tsx was run alone, in the batch run and with its folder: it passed each time (5 tests) with no unhandled error. I did not reproduce the two errors the other builder saw.

#101 Correct. Late is decided by comparing times, days are Eastern calendar days. Boundary tests are there.

#42 Correct. All four notices write a note with visible false on failure or skip. sendEmail never throws, and its error text carries no address.

#266 The order and review reads throw to the error page; history and messages say so on both pages. The duplicate check and the counts throw, so no order is placed on an unknown. The customer order list already had a failed flag. The membership page's use is inside a catch. The admin orders page now shows the error page if any one figure fails, which matches the brief. Finding 5.

#267 Correct for recorded failures. The order leaves the list after a later successful E5 or E12, a refund, or the order moving off delivered. The in-memory rule and the query agree in tests. Finding 6.

#237 Correct. A last good copy stands in, so a blip cannot close sales on a server that has read the settings once. The webhook, reconcile and hourly job keep normal values. The order page passes the offer's settings to reconcile, but the closed copy keeps normal limits and notice values, so recording a payment is unaffected. A row that fails validation closes every fresh server until it is saved again. Finding 3.

#236 Matches the brief. Neither confirmation holds the name or the message, in HTML or plain text. The order is validate, network limit, save, team email, then claim the address slot, then send. A refusal skips only the confirmation. A stranger can use up someone's 3 confirmations, but that person's messages still arrive and still get a reply, so the harm is small. No page promises a copy.
For the #245 batch (M-Z12-1-1): no conflict. The network key hashClientIp(req, "guide-submit") is unchanged. ip_hash is still saved on the row and the privacy sentence still says "a contact message"; both are that batch's work. It should use its own bucket name, not "guide-confirmation-address". The route test's single claim mock must then answer by bucket, or "over the address limit" would also refuse the message.

Tests: none weakened. No guard.test.ts or naming.test.ts is in this batch.

OWNER QUESTIONS

1. How many unpaid reviews may one person hold?
What happens: a person with 3 unpaid review orders cannot start a fourth until one is paid, canceled or expired. PayPal and Venmo orders count until you confirm the money, even after the customer says they sent it.
Choices: keep 3 and count the ones they say they paid; keep 3 and stop counting those, which lets someone hold more places by pressing the button; or pick another number.
My pick: keep 3, count them all, and tell people who have paid that we are confirming it.

2. Should the store look closed when its settings cannot be read?
What happens: a server that has read your settings before carries on with them and visitors notice nothing. A server that has just started and cannot read them shows "Reviews are not on sale right now", hides the review offers, and turns off card, PayPal, Venmo and codes, on the Beacon Plus checkout too. It lasts about a minute after the database answers again. Payments already made are still recorded.
The other choice: carry on with everything switched on, which could sell while you have the store closed or take a payment method you turned off.
Prices are not affected either way.
My pick: closed, with the second try from finding 3.

3. People no longer get a copy of what they wrote to you.
What happens: the confirmation email says the message arrived and nothing more, so nobody can use the form to send their own words to a stranger. One address gets at most 3 of these a day.
The other choice: send the copy only to signed-in people whose account has that address.
My pick: leave it out.

STRIPE TEST MODE CASES BEFORE RELEASE (test keys only)

1. Card order paid: webhook marks it paid, one receipt, one owner notice.
2. Same with the webhook off: returning to the order page records the payment once.
3. Three unpaid card orders, then a fourth: refused, no session created. Cancel one, then the fourth goes through.
4. Three unpaid orders, then a free order with a full-value code: allowed.
5. With three unpaid orders, open the pay page of an expired fourth: refused, and its old session is closed.
6. An unpaid order inside its time, with two others open: still payable.
7. Three Venmo orders all marked as sent, then a fourth: the new sentence from finding 2.
8. Drop the connection after pressing Pay: the form keeps its text, and pressing again leads to the same order, not a second one.
9. Switch a card order to PayPal, then try the old card page: it cannot be paid.
10. Second payment on one order, and a disputed test card, with the email key unset locally: each writes an internal note the customer cannot see.
11. Partial then full refund on a delivered order whose delivery email failed: it leaves Needs attention after the full refund.
12. Store settings unreadable on a fresh local server: checkout refuses, and a webhook for an order already paid still records it.
13. Beacon Plus checkout with settings readable: unchanged, for card, PayPal and Venmo.
