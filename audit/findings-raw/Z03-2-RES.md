Reviewed: 105 files, 15101 lines. Skipped: nothing.

### Z03-2-RES-01
- Category: States and resilience
- Severity: Medium
- Title: When an order cannot be read, a paying customer sees "page not found" or a delivered order with no review
- What is wrong: If the database does not answer for a moment, the order page treats that as "no such order" and shows a not found page to someone who has paid. If only the review text, messages or history fail to load, the order opens without them and nothing says so, so it can read "Delivered" with no review on it. Those three failures are not written to the log either, so the owner would not learn of them.
- Location: lib/commerce/orders.ts:308-333; app/my-beacon/orders/[order_id]/page.tsx:47-48; app/admin/orders/[order_id]/page.tsx:124; components/commerce/order-sheet.tsx (showReview needs at least one section or attachment)
- Evidence: loadDetail logs the error on the order read and returns null, and the page then calls `notFound()`. The other three reads use only their data, for example `(deliverables.data ?? [])`. readOrderStrict at lines 353-357 of the same file already separates a failed read from a missing order.
- How checked: code trace only
- Proposed fix: Throw in loadDetail when the order read or the deliverables read fails, so the error page with its retry shows. For messages and history, return a "could not load" flag and say so in that section. Same root cause as Z03-2-BUG-02.
- What the fix could break: The customer page and the admin page would show an error screen during a database failure, where today they show a page that is wrong.
- Needs database change: no
- Effort: small
- Confidence: high, the dropped errors are plain in the code; how often reads fail is not known

### Z03-2-RES-02
- Category: States and resilience
- Severity: Medium
- Title: The admin orders page can say "Nothing needs attention" when it could not check
- What is wrong: If the database reads behind the admin orders page fail, the counts become zero and the list becomes empty. The owner is then told nothing needs attention. An open chargeback has a deadline for sending evidence, and this page is where the owner would see it. Nothing on the page says the check failed.
- Location: lib/commerce/orders.ts:468-474; lib/commerce/orders.ts:544-554; app/admin/orders/page.tsx:40-47, 69 and 178
- Evidence: The counts are taken as `count ?? 0` and their errors are never read. A failed list read is logged and returned as an empty list. The revenue read in the same function does throw on an error, so the two halves disagree.
- How checked: code trace only
- Proposed fix: Throw when any of the counts or the list read fails, as the revenue read already does, so the page shows its error screen. A gentler version returns null for a failed figure and prints "Could not be loaded".
- What the fix could break: With the throw, one failed count takes the whole admin page to the error screen. The null version avoids that but needs wording on each tile.
- Needs database change: no
- Effort: small
- Confidence: high on the code; a chargeback also sends the owner an email, so this page is not the only signal

### Z03-2-RES-03
- Category: States and resilience
- Severity: Medium
- Title: A customer's orders list says "No orders yet" when it could not be loaded
- What is wrong: When the read fails, the customer's order list is treated as empty and the page tells someone with paid orders that they have none. The Open and Delivered counts fall back to zero and the Spent figure to zero or a partial sum. A customer could think a paid order was lost and order again.
- Location: lib/commerce/orders.ts:360-374; lib/commerce/orders.ts:386-417; app/my-beacon/orders/page.tsx:49-63
- Evidence: A failed read is logged and returned as `rows: []` with `total: count ?? 0`, and the page shows the empty state when the total is 0. The membership payments list on the sister page carries a `failed` flag for this case (components/membership/member-data.ts:177-214).
- How checked: code trace only
- Proposed fix: Return the same `failed` flag from listOrdersForOwner and loadOwnerFigures, and have the page say "Your orders could not be loaded. Refresh the page to try again." Same root cause as Z03-2-BUG-03.
- What the fix could break: Little. Each figure needs wording for the case where it is not known.
- Needs database change: no
- Effort: small
- Confidence: high, the page decides on the total alone

### Z03-2-RES-04
- Category: States and resilience
- Severity: Medium
- Title: One failed settings read runs the store on built-in defaults for a minute
- What is wrong: The store settings hold whether orders are open, whether the owner is fully booked and which payment methods are on. If they cannot be read once, the site uses built-in defaults (open, not booked, every method on) and keeps that wrong answer for 60 seconds on that server. A customer could order something the owner had switched off, or be told to pay by a method that is off.
- Location: lib/commerce/settings.ts:131-144; lib/commerce/default-settings.ts:15-30; app/actions/commerce.ts:130-137 and 413-417; app/actions/membership.ts:123
- Evidence: `if (error || !data?.settings) return DEFAULT_COMMERCE_SETTINGS;` runs inside a 60 second memo, and the memo drops only a read that throws. The membership settings (lib/membership/settings.ts:29-82) already do this properly: a strict loader that throws, and a display loader that keeps the last good value.
- How checked: code trace only
- Proposed fix: Copy the membership pattern. Throw inside the memo on an error, keep the last good value for display, and use the strict loader when placing an order. Same root cause as Z03-2-BUG-01.
- What the fix could break: Placing an order during a database failure would be refused, so the callers need a plain "try again in a moment" message. The webhook also loads these settings and must keep working on the last good value.
- Needs database change: no
- Effort: small
- Confidence: high, both the fallback and the memo are explicit

### Z03-2-RES-05
- Category: States and resilience
- Severity: Medium
- Title: Only receipts are retried, so a failed "your review is ready" email can go unnoticed
- What is wrong: When the email service or the address lookup fails, receipts are tried again every hour and shown to the owner. The other customer emails are tried once: how to pay by PayPal or Venmo, the payment reminder, the order closed notice, and "your review is ready". A failure is recorded only inside that one order's history. After publishing a review, the owner sees "Published and marked delivered" even if the email then fails. A failed address lookup is also recorded with the wrong reason, "No email address on the account".
- Location: lib/commerce/orders.ts:669-676 and 706-715; lib/commerce/maintenance.ts:68-90 and 125; lib/commerce/figures.ts:61-68 and 83-90; lib/commerce/customers.ts:32-41
- Evidence: customerEmailFor uses the lenient `lookupCustomers`, although customers.ts has a strict version written for senders. The reminder is marked as sent before the attempt, on purpose, so it cannot go twice, but nothing follows up on a known failure. The Needs attention rules look at receipt status only. The delivery email runs after the admin's answer has been returned (app/admin/orders/actions.ts, publishDeliveryAction).
- How checked: code trace only
- Proposed fix: Use the strict lookup in customerEmailFor and record "The address could not be looked up" when it throws. Then add paid or delivered orders whose latest delivery email failed to Needs attention, or retry a failed E2 and E5 in the hourly job with the same attempt cap that lib/membership/perk-email.ts uses.
- What the fix could break: An email that timed out may in fact have been delivered, so automatic retries can send a second copy. Flagging the order for the owner has no such risk.
- Needs database change: no
- Effort: medium
- Confidence: high on the code; the order's own page does show the failed email with a Resend button

### Z03-2-RES-06
- Category: States and resilience
- Severity: Low
- Title: When products cannot be read, buyers are told the item is no longer sold
- What is wrong: A failed read of the product list is returned as an empty list. A buyer is then told "That review is no longer offered", or the Beacon Plus page says nothing is on sale. That is a definite answer to a passing problem, so the buyer has no reason to try again. The review offers on other pages keep the empty list for a minute, so they disappear for that long.
- Location: lib/commerce/products.ts:40-47 and 61-69; lib/commerce/offer.ts:33-38; app/actions/commerce.ts:140-142 and 419-421; app/actions/membership.ts:145-146; components/membership/plus-page-data.ts:135
- Evidence: loadActiveProducts logs the error and returns `[]`, and every caller reads that as "not for sale". offer.ts stores the result in a 60 second memo, which drops only a read that throws.
- How checked: code trace only
- Proposed fix: Make loadActiveProducts throw on an error. Have the order actions answer "We could not check that. Try again in a moment.", and have the offer loader catch the throw outside its memo so an empty list is never kept.
- What the fix could break: Any page that calls the loader without a catch would go to its error screen, so each caller has to be checked. Offers on league pages must still fail quietly.
- Needs database change: no
- Effort: medium
- Confidence: high on the code path

### Z03-2-RES-07
- Category: States and resilience
- Severity: Low
- Title: A code that could not be checked is called not valid
- What is wrong: If the lookup of a discount code fails, the customer reads "That code is not valid." Members get a review code as part of what they paid for, so a member could believe the code they were sent is bad and pay full price or complain.
- Location: lib/commerce/coupons.ts:118-121
- Evidence: The read error leads to the same refusal as a code that does not exist. The use count a few lines earlier (line 97) throws on an error.
- How checked: code trace only
- Proposed fix: Return a separate refusal on a read error: "We could not check that code. Try again in a moment."
- What the fix could break: Nothing expected. A wrong code must keep its present message.
- Needs database change: no
- Effort: small
- Confidence: high, both cases share one branch

### Z03-2-RES-08
- Category: States and resilience
- Severity: Low
- Title: A member can be told their membership ended when the renewal check failed
- What is wrong: For a short time after a renewal date the payment is still on its way, and the page normally says the renewal is being processed. If that check cannot be read, the page takes the answer as "not renewing" and says "Your membership ended", which is wrong. A member could buy a plan again.
- Location: components/membership/member-data.ts:61-82; components/membership/member-state.ts:616-638
- Evidence: The catch block logs and then does `return false;`. The other readers in this file throw on a failure, so that an empty answer is never taken for "not a member".
- How checked: code trace only
- Proposed fix: When the check fails and the subscription is active, let the error through so the page's error screen shows, or return "unknown" and say "We could not check your renewal. Refresh the page."
- What the fix could break: The "unknown" version adds a third state that the status text and the offer block both have to handle.
- Needs database change: no
- Effort: small
- Confidence: medium, the path is clear but it needs a failure of this one read within the short time after a renewal date

### Z03-2-RES-09
- Category: States and resilience
- Severity: Low
- Title: When the check for an existing order fails, the site acts as if there is none
- What is wrong: Before creating an order the site looks for one already open for the same thing and sends the customer back to it. If that lookup fails, a second open order is created. The warning that a paid review is already under way for a team disappears in the same way, so a customer could buy the same review twice.
- Location: lib/commerce/orders.ts:595-613 and 624-661; app/actions/commerce.ts:205-213; app/leagues/[league_id]/review/page.tsx:191
- Evidence: `if (error) console.error("[orders] duplicate check failed", error.message);` is followed by `return data?.id ?? null;`. findReviewsInProgress logs its error and returns an empty result.
- How checked: code trace only
- Proposed fix: Throw in findOpenDuplicate on an error and have the action answer "We could not place that order. Try again in a moment." On the review page, say that orders under way could not be checked.
- What the fix could break: An order that would have gone through during a partial failure is now refused.
- Needs database change: no
- Effort: small
- Confidence: high on the code; the order insert that follows would often fail too, which limits how often this happens

### Z03-2-RES-10
- Category: States and resilience
- Severity: Low
- Title: One order that keeps failing can block the hourly payment repair for the orders behind it
- What is wrong: Each hour a job looks for card payments that Stripe took but the site never recorded. It goes through the orders oldest first, and an error on one order stops the whole pass. If one order fails every time, it is first in line every hour, and the orders after it are never repaired by this job. The reminder, closing and receipt passes stop on one error in the same way.
- Location: lib/commerce/maintenance.ts:180-208, with the throws at 141 and 167; also 66-92, 105-129 and 233-237
- Evidence: The loop calls recordMissedPayment with no try/catch around each order, and that function does `if (marked.error) throw new Error(marked.error);`. The query is ordered by expires_at with no cursor.
- How checked: code trace only
- Proposed fix: Catch errors per order, log the order id, go on to the next, and throw once at the end if any failed so the run is still marked as failed.
- What the fix could break: During a full database outage the job would try every row before it fails. The existing time limit bounds that.
- Needs database change: no
- Effort: small
- Confidence: high on the loop, low on how likely one order is to fail repeatedly

### Z03-2-RES-11
- Category: States and resilience
- Severity: Low
- Title: A brief read failure tells a buyer their order, team or trade does not exist
- What is wrong: When a customer pays, switches method or cancels, a failed read of the order is reported as "We could not find that order." The loaders for the team or trade being reviewed do the same. The customer is told that something they own is missing, when trying again would work.
- Location: lib/commerce/orders.ts:340-351; lib/commerce/context.ts:51-52 and 90-91; app/actions/commerce.ts:153-165 and 387-388
- Evidence: readOrder logs the error and returns null, and the action turns null into "We could not find that order." readOrderStrict, directly below it, throws.
- How checked: code trace only
- Proposed fix: Use readOrderStrict in the customer actions, make the two context loaders throw on a read error, and answer "We could not check that. Try again in a moment."
- What the fix could break: The actions must catch the new errors, or the review checkout would be replaced by the general error page.
- Needs database change: no
- Effort: small
- Confidence: high on the code path

### Z03-2-RES-12
- Category: States and resilience
- Severity: Low
- Title: Membership buttons say "Nothing changed" when the answer was lost
- What is wrong: If the connection drops after a member confirms canceling, changing plan or turning renewal back on, the page says "That did not go through. Nothing changed. Try again." The server may have finished the change by then. The page does not refresh, so the member can hold a wrong belief about whether they will be charged again.
- Location: components/membership/member-confirm-button.tsx:71; components/membership/member-resume-button.tsx:35
- Evidence: Each catch block runs for any thrown error, a lost response included, and only sets that message.
- How checked: code trace only
- Proposed fix: Say "We could not confirm that change. Check your plan before you try again." and refresh the page data. Same root cause as Z03-2-BUG-10.
- What the fix could break: The refresh can remove the button that had focus, so the message should go through the page's announcer.
- Needs database change: no
- Effort: small
- Confidence: high, the browser cannot tell a lost answer from a failure here

### Z03-2-RES-13
- Category: States and resilience
- Severity: Low
- Title: Removing a code at checkout can untick the added review without saying so
- What is wrong: When a shopper removes a code on the Beacon Plus checkout, the page asks for a new price. If that request is refused, the added team review is unticked and the total drops, with no message. The shopper can pay for a plan without the review they chose. A screen reader user has even less chance of noticing.
- Location: components/membership/checkout-form.tsx:242-253
- Evidence: Line 250 is `else setAddOn(null);`, with no error or announcement beside it.
- How checked: code trace only
- Proposed fix: When this happens, show and announce "The code was removed. We could not price your added review, so it was removed too. Add it again if you want it."
- What the fix could break: Nothing beyond one more announcement.
- Needs database change: no
- Effort: small
- Confidence: high on the code; it needs a failed price request at that moment

### Z03-2-RES-14
- Category: States and resilience
- Severity: Low
- Title: Deleting a review attachment can leave the private file behind with no record of it
- What is wrong: Deleting an attachment removes the stored file and then its database record. If removing the file fails, the record is deleted anyway. The private file then stays in storage and nothing on the site points to it, so it cannot be found or cleaned up later.
- Location: lib/commerce/deliverables.ts:91-102 and 203-219
- Evidence: The result of the storage `remove([row.storage_path])` call is not read before the row is deleted. The hourly cleanup of unfinished uploads uses the same function.
- How checked: code trace only
- Proposed fix: Read the returned error and keep the row when the removal failed, so the delete can be tried again. Same root cause as Z03-2-BUG-15.
- What the fix could break: If storage reports an already missing file as an error, that row could never be deleted, so that case must pass.
- Needs database change: no
- Effort: small
- Confidence: high, the result is not assigned

### Z03-2-RES-15
- Category: States and resilience
- Severity: Low
- Title: If the scheduled job alert email fails to send, the job still reports success
- What is wrong: A daily check emails the owner when a scheduled job has stopped running, and another emails when the value reference has drifted. Both throw away the answer from the email service. If the email is refused or the service is down, the run is still recorded without a problem, and the only trace is in the server log.
- Location: lib/email/cron-health-emails.ts:68-73 and 165; lib/email/beacon-reference-emails.ts:53-55 and 128; app/api/cron/cron-health/route.ts:126; app/api/cron/beacon-reference-drift/route.ts:86
- Evidence: Both functions return `Promise<void>`, and sendEmail reports a failure in its result without throwing. The newer alert senders (cron-failure-emails.ts, client-error-emails.ts, league-view-alert-emails.ts) return that result and their callers check it.
- How checked: code trace only
- Proposed fix: Return the SendEmailResult from both functions and store whether the email went out in the job's result, so the admin jobs page can show it.
- What the fix could break: Nothing if the result is only recorded. Failing the job on it could trigger a second alert email that also cannot be sent.
- Needs database change: no
- Effort: small
- Confidence: high on the code; the health job also writes the same problems to the server log on purpose, and its check runs again the next day

Outside my piece
- app/actions/commerce.ts:278-289: a free review order whose "paid" step fails is left open at zero and reported as placed (already in Z03-1-RES-03).
- app/api/orders/webhook/route.ts:333-347: after a failed bank payment the order keeps its finished Stripe session, so it cannot be paid again (already in Z03-1-RES-01).
