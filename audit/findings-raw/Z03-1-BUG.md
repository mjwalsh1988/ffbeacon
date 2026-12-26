Reviewed: 79 files, 14948 lines. Skipped: nothing.

### Z03-1-BUG-01
- Category: General bugs
- Severity: Medium
- Title: A failed publish can leave a review marked delivered with nothing in it and no email sent
- What is wrong: When you publish a review, the order is first marked delivered and only then are the review sections made visible. If the second step fails, the customer's order says delivered but shows no review. Pressing publish again takes the "we updated your review" path, so the customer never gets the "your review is ready" email unless you notice and resend it yourself.
- Location: app/admin/orders/actions.ts:815-836; the failing step is publishAll in lib/commerce/deliverables.ts:192-200
- Evidence: `const firstDelivery = !order.delivered_at;` is read at 815, delivered_at is written at 822-834, then `await publishAll(admin, order.id, now);` runs at 836 with no catch. publishAll throws on a database error. On the retry delivered_at is already set, so firstDelivery is false, and the delivered event and the E5 email are both skipped.
- How checked: code trace only
- Proposed fix: Catch a publishAll failure, put fulfillment_status, delivered_at and started_at back to what they were, and return an error message. Or decide "first delivery" by whether a delivered event exists for the order.
- What the fix could break: Rolling back must be conditional on the values just written, or it could undo a second admin's publish.
- Needs database change: no
- Effort: small
- Confidence: high, the order of the two writes and the retry path are plain in the code

### Z03-1-BUG-02
- Category: General bugs
- Severity: Medium
- Title: A free review order whose last step fails gets stuck as unpaid with buttons that cannot work
- What is wrong: When a code covers the whole price, the order is created and then marked paid. If that second step fails, the customer is still sent to the order page as if all went well. The page then shows a price of $0.00 and an "Open the payment page" button that is always refused. The order never expires, it keeps the code used up, and a new try for the same team is sent back to the same stuck order.
- Location: app/actions/commerce.ts:276-290; app/actions/commerce.ts:205-213; components/commerce/pay-panel.tsx (the block that starts with "!manual"); lib/commerce/maintenance.ts:182-190
- Evidence: `if (marked.won) after(marked.followUp);` is followed by `return { ok: true, redirect: orderPath(order.id) };` whether or not it was won. The hourly cleanup only looks at orders whose payment method is stripe. The membership version of the same step does handle this: app/actions/membership.ts:298-319 cancels the order and tells the buyer.
- How checked: code trace only
- Proposed fix: Copy the membership handling: when the paid step is not won, cancel the order (which frees the code) and return a message asking the customer to try again.
- What the fix could break: If the write succeeded but its answer was lost, canceling must not touch a paid order. Keep the cancel conditional on the unpaid status, as the membership code does.
- Needs database change: no
- Effort: small
- Confidence: high on the code path, though it needs a database failure at that moment, so it will be rare. The customer can cancel the order, or the admin can confirm it by hand.

### Z03-1-BUG-03
- Category: General bugs
- Severity: Medium
- Title: A dropped connection at review checkout can replace the page with an error screen and lose what was typed
- What is wrong: The review checkout, the code box, the pay buttons, the cancel button and the "send us your answers" form all assume the server always replies. If the connection drops, or the server hits an error, the failure is not caught, so the visitor gets the site's error screen in place of a message beside the button. Up to 2,000 characters of typed answers can be lost, in the middle of paying.
- Location: components/commerce/checkout-parts.tsx:292-316; components/commerce/pay-panel.tsx:108-118; components/commerce/cancel-order-button.tsx:27-28; components/commerce/coupon-field.tsx:33-34; components/commerce/intake-update-form.tsx:29-33; server throws that reach them: app/actions/commerce.ts:145 and 415
- Evidence: Each one does `startTransition(async () => { const result = await ...Action(...)` with no try and catch. Under React 19 an error thrown inside an async transition goes to the nearest error page. countOpenOrders (lib/commerce/orders.ts:577 and 586) throws on a failed read and createOrderAction does not catch it. The membership checkout does catch this (components/membership/checkout-form.tsx:285-294).
- How checked: code trace only
- Proposed fix: Wrap each awaited action in try and catch and show the existing inline alert, for example "We could not reach the server. Check My Beacon orders before you try again."
- What the fix could break: The order may have been created even though the reply was lost, so the message must not say that nothing happened. The duplicate guard already sends an unpaid repeat back to the first order. A redirect thrown by the framework must be rethrown if any of these actions uses one.
- Needs database change: no
- Effort: small
- Confidence: high on the missing handling; medium on the exact screen shown, which was not run

### Z03-1-BUG-04
- Category: General bugs
- Severity: Medium
- Title: The admin orders list says "Due today" for a review that is already late
- What is wrong: The due line rounds the wrong way. A review that is up to a day late reads "Due today", one that is a day and a half late reads "Overdue by 1 day", and one due in two hours reads "Due in 1 day". In practice "Due today" appears only once the promised time has passed, so you could plan your day around the wrong deadline.
- Location: components/commerce/order-list.tsx:50-56
- Evidence: `const days = Math.ceil((due - now) / DAY_MS);` then `if (days < 0)` for overdue and `if (days === 0)` for due today. For a due time 30 minutes ago the result is negative zero, which is not below zero and does equal zero. For a due time two hours ahead the result is 1.
- How checked: code trace only
- Proposed fix: Decide late by comparing the two times directly, then count the Eastern calendar days between them, with "Overdue" or "Due today" for a difference of zero days.
- What the fix could break: A test that expects the present wording at the boundary would need its expected text looked at.
- Needs database change: no
- Effort: small
- Confidence: high, plain arithmetic. The "Needs attention" tab uses a separate, correct test, which softens the effect.

### Z03-1-BUG-05
- Category: General bugs
- Severity: Medium
- Title: A customer with a free review who leaves the main question blank is told nothing was received
- What is wrong: On a review you give for free, the customer is asked three things. If they choose a direction or list players they will not trade, but leave the main question blank, the answers are saved and then the same empty form comes back with no confirmation. Once you start work, the page says "the questions are set" and still does not show what they wrote. They will think it failed, and a second send with blanks overwrites the first.
- Location: components/commerce/order-sheet.tsx:203-207 and 210-222; components/commerce/intake-update-form.tsx:29-33; app/actions/commerce.ts:873
- Evidence: The page treats an order as unanswered when `intake.providedBy === "admin"` and `!intake.questions`. The save keeps providedBy as "admin", and lib/commerce/intake.ts:45-49 allows an empty question. The form shows no success text: `if (result.ok) router.refresh();`.
- How checked: code trace only
- Proposed fix: Save a mark that the answers arrived (for example an answeredAt value in the intake object) and use it in both tests. Fall back to "any of the three is filled in" for older orders. Also announce "We have your answers" after a save.
- What the fix could break: The form disappears after the first send, so a customer who wants to add more would need an edit path. Check other readers of the intake object, such as the admin page.
- Needs database change: no
- Effort: small
- Confidence: high, both tests and the save were read

### Z03-1-BUG-06
- Category: General bugs
- Severity: Low
- Title: The "Cancel order" button on a wrong-amount payment never works
- What is wrong: When Stripe reports a different amount than the order, the admin page shows a warning with two buttons, one of them "Cancel order". That button is always refused with "This order has just been paid. Refresh the page.", which is not true, and refreshing changes nothing. The only way out is to confirm the payment. A customer who tries to cancel gets the same wrong message.
- Location: app/admin/orders/actions.ts:467-473; components/admin/order-banners.tsx:107-114; app/actions/commerce.ts:764-769; lib/commerce/reconcile.ts:142-149
- Evidence: The Stripe page for such an order is already complete, so `closed === "paid"` and the action returns before the update that would clear `mismatch_amount_cents: null`. That line shows canceling was meant to work.
- How checked: code trace only
- Proposed fix: In the admin action, when the order already has a recorded mismatch, skip the session check and allow the cancel, with a reminder to refund the money in Stripe. In both actions, report "paid" only if the re-read order really is paid.
- What the fix could break: Canceling an order whose money Stripe holds leaves a refund to do by hand, so the reminder matters.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; a wrong amount should be very rare

### Z03-1-BUG-07
- Category: General bugs
- Severity: Low
- Title: A fully refunded order is described as "partly refunded" in the admin list
- What is wrong: The admin orders list adds "partly refunded" beside the price of any order that has had money returned, including one refunded in full. The same row then also shows a "Refunded" label, so the two disagree.
- Location: components/commerce/order-list.tsx:124
- Evidence: `{row.refunded_cents > 0 ? ", partly refunded" : ""}` never compares the refund with the order amount.
- How checked: code trace only
- Proposed fix: Show the words only when refunded_cents is above zero and below amount_cents.
- What the fix could break: Nothing expected.
- Needs database change: no
- Effort: small
- Confidence: high, one line

### Z03-1-BUG-08
- Category: General bugs
- Severity: Low
- Title: An orders page number past the end says there are no orders
- What is wrong: If you are on page 2 of "Needs attention" and clear enough orders that page 2 no longer exists, a reload shows the message for an empty list although page 1 still has orders waiting. The customer's own orders page can say "No orders yet" the same way. The members list already handles this correctly.
- Location: app/admin/orders/page.tsx:62, 86 and 177-178; app/my-beacon/orders/page.tsx:29, 36 and 49-54
- Evidence: `page` is never limited to `totalPages`, and an empty page of rows prints `EMPTY[view]`. app/admin/membership/page.tsx:55 does limit it: `Math.min(totalPages, Math.max(1, ...))`.
- How checked: code trace only
- Proposed fix: When the page asked for is above 1 and comes back empty, load the last real page or go to page 1.
- What the fix could break: One extra read in that rare case.
- Needs database change: no
- Effort: small
- Confidence: medium, the missing limit is certain; whether the count comes back as zero past the end depends on the database service and was not run

### Z03-1-BUG-09
- Category: General bugs
- Severity: Low
- Title: An order can be canceled just after the customer said the PayPal or Venmo payment was sent
- What is wrong: A customer who has reported a payment is meant to be stopped from canceling, because the money may be on its way. The check uses a copy of the order read a moment earlier, and the write does not check again. With two tabs open, a report made in between is ignored and the order is canceled with money coming.
- Location: app/actions/commerce.ts:751 (check) and 775-785 (write)
- Evidence: The update filters only on `.in("payment_status", ["unpaid", "awaiting_confirmation", "expired"])`. The report action guards its own write with `.is("customer_reported_paid_at", null)` at line 831.
- How checked: code trace only
- Proposed fix: Add `.is("customer_reported_paid_at", null)` to the cancel write.
- What the fix could break: Nothing expected; a lost race answers "Refresh and try again", which is right.
- Needs database change: no
- Effort: small
- Confidence: high on the gap; the timing window is under a few seconds, so it is unlikely

### Z03-1-BUG-10
- Category: General bugs
- Severity: Low
- Title: Confirming a card order by hand can record it as fully paid when Stripe took a different amount
- What is wrong: When you confirm a card order by hand, the site first asks Stripe about it. If Stripe says a different amount was paid, the site records that mismatch and then carries on and marks the order paid in the same press, which also clears the warning. You never see on the page that the amount was wrong.
- Location: app/admin/orders/actions.ts:271-285; lib/commerce/reconcile.ts:142-149
- Evidence: reconcileStripeOrder returns "unchanged" for a mismatch, for a throttled check and for a check outside its time window alike. The action treats every answer except "paid" as "the admin is looking at the payment" and falls through. try_mark_order_paid then sets `mismatch_amount_cents = null`.
- How checked: code trace only
- Proposed fix: After the check, re-read the order. If a mismatch has just been recorded, stop and show the two amounts, so that "Confirm payment anyway" is a deliberate second press.
- What the fix could break: One extra press in a rare case.
- Needs database change: no
- Effort: small
- Confidence: medium, the path is clear, but a notice may already have been emailed when the mismatch was recorded, and a mismatch is very rare

### Z03-1-BUG-11
- Category: General bugs
- Severity: Low
- Title: The donate and pay buttons work again before the browser has left for Stripe
- What is wrong: After Stripe's page address arrives, the donate button and the "Open the payment page" button become pressable again while the browser is still loading Stripe. An impatient second press starts another payment page. For an order, the second press closes the page the browser is already heading to, so the customer can land on an expired page.
- Location: components/donate/donate-form.tsx:172-173 and 186-188; components/commerce/pay-panel.tsx:106-118
- Evidence: In the donate form `return;` after `window.location.assign(data.url)` still runs the finally block, which sets inFlight to false and pending to false. The review checkout has a useLeaving helper for exactly this (components/commerce/checkout-parts.tsx, used at line 296).
- How checked: code trace only
- Proposed fix: Use useLeaving in both places, and clear the donate form's in-flight state only when it failed.
- What the fix could break: The button must work again when the visitor comes back with the browser's Back button; useLeaving was written with that in mind, so reuse it.
- Needs database change: no
- Effort: small
- Confidence: high on the gap; the harm needs a second press within a second or two. No double charge was found.

### Z03-1-BUG-12
- Category: General bugs
- Severity: Low
- Title: A real donor can be told their link has no payment in it
- What is wrong: After donating, the thank-you page asks Stripe about the payment. If Stripe is slow, or the page has been loaded too often in a minute, the page says "there is no session in this link to ask about" and suggests starting a donation. The link does hold one, so a person who has just paid may think it failed and pay twice.
- Location: app/donate/thanks/page.tsx:178-191, reached from lines 81-100
- Evidence: One "unknown" branch serves three cases: no session id, a refused rate limit, and a failed answer from Stripe. A payment page that was left unpaid may also land here.
- How checked: code trace only
- Proposed fix: Keep a separate state for "there is an id but we could not check it" and say so: a completed donation still went through, a receipt will come by email, and there is no need to pay again.
- What the fix could break: Nothing expected.
- Needs database change: no
- Effort: small
- Confidence: high, all three paths were read. The line at the top of the page does say a completed donation still went through.

### Z03-1-BUG-13
- Category: General bugs
- Severity: Suggestion
- Title: The "could not open the payment page" message offers PayPal and Venmo even when they are off
- What is wrong: When Stripe's page cannot be opened, the message tells the customer to pay with PayPal or Venmo. It is fixed text and does not look at which methods you have switched on, so it can point to a choice that is not on the page.
- Location: app/actions/commerce.ts:82; app/my-beacon/orders/[order_id]/page.tsx:70
- Evidence: `const OPEN_FAILED = "We could not open the payment page. Try again, or pay with PayPal or Venmo.";`
- How checked: code trace only
- Proposed fix: Build the sentence from the enabled methods with the existing manualWords or manualMethodWords helper.
- What the fix could break: A test that matches the exact text.
- Needs database change: no
- Effort: small
- Confidence: high on the text; it only shows when a method is off and Stripe also fails

Outside my piece
- lib/commerce/orders.ts:308-333: a failed order read becomes null, so the customer's order page answers "not found" during a database hiccup; errors on the events, messages and files reads are ignored.
- lib/commerce/orders.ts (listOrdersForAdmin and the owner's list): a failed read becomes an empty list, so the page can say there are no orders.
- lib/commerce/maintenance.ts:182-190: a stuck unpaid order with payment method "complimentary" is never cleaned up (see Z03-1-BUG-02).
