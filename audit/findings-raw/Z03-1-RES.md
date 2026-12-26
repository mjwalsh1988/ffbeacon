Reviewed: 79 files, 14948 lines. Skipped: nothing.

### Z03-1-RES-01
- Category: States and resilience
- Severity: High
- Title: An order whose bank payment fails is stuck and can never be paid, switched or canceled
- What is wrong: Some payment methods on Stripe's page, such as a bank transfer, take days and can fail at the end. When that happens the site emails the customer "You can try again from your order", but every button on that order then answers "Your bank is still confirming the payment. Nothing more to do". The customer cannot pay again, switch to PayPal or Venmo, or cancel. The owner cannot cancel it or confirm another payment on it either. Ordering the same review again, or any Beacon Plus plan, leads back to the stuck order, so the sale is lost.
- Location: app/api/orders/webhook/route.ts:333-347, with app/actions/commerce.ts:79, 537, 638 and 770; app/admin/orders/actions.ts:286 and 474; app/plus/checkout/load.ts:61-79; lib/commerce/stripe.ts:65-69; lib/commerce/maintenance.ts:201-205; lib/email/order-emails.ts:550
- Evidence: The failure branch only adds an event and sends the email. The order keeps its status "unpaid" and its stripe_session_id. A session that failed this way stays "complete" and not paid at Stripe, and closeOpenSession reads that as still settling:
  `return paid ? "paid" : "pending";`
  The hourly job skips it too: `if (session.data.status !== "expired") continue;`
- How checked: code trace only
- Proposed fix: In the async_payment_failed branch, when the order is still unpaid and its stripe_session_id is the session in the event, clear stripe_session_id and stripe_session_expires_at in the same conditional update, before the event and email. closeOpenSession then answers "proceed", and pay, switch and cancel all work. Throw on a failed update so Stripe sends the event again. Orders already stuck need the same clearing once.
- What the fix could break: The session id would no longer be on the order for looking up the failed session, so keep it in the event's data. The update must check the session id, or a late event could clear a newer session. startStripeCheckout would add a second "Payment page opened" line to the timeline, which is harmless.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; it can only happen if a delayed method such as bank payment is switched on in the Stripe dashboard, which the code cannot show (the pay panel and the Terms both mention paying by bank)

### Z03-1-RES-02
- Category: States and resilience
- Severity: Medium
- Title: A dropped connection while ordering a review replaces the whole page and loses what was typed
- What is wrong: If the connection drops, the server times out or a database read fails while a review order is being placed, the checkout is replaced by the general "Something went wrong" page. The customer loses the questions they typed and is not told whether the order was placed. The same happens when applying a code, paying from the order page, canceling an order, or sending answers for a free review. The Beacon Plus checkout and the admin panels already handle this case and keep the page as it was.
- Location: components/commerce/checkout-parts.tsx:292-315; components/commerce/coupon-field.tsx:32-49; components/commerce/pay-panel.tsx:106-118; components/commerce/cancel-order-button.tsx:25-37; components/commerce/intake-update-form.tsx:26-34
- Evidence: Each one awaits the server action inside startTransition with no try/catch, for example:
  `const result = await createOrderAction(args.buildInput(method));`
  In React 19 an error thrown there goes to the nearest error page, which is app/error.tsx. Server-side throws are possible too: countOpenOrders, resolveCoupon and buildTeamReviewContext are awaited without a catch in app/actions/commerce.ts:145, 181 and 230. Compare components/membership/checkout-form.tsx:283-294 and components/admin/order-action.tsx:131-139, which catch.
- How checked: code trace only
- Proposed fix: Wrap each await in try/catch, call unstable_rethrow first as components/admin/order-action.tsx does, then show a message in the existing alert. For the order form, say the answer did not arrive and to check My Beacon, Orders before trying again. For a code, say it could not be checked.
- What the fix could break: Little. Leaving out unstable_rethrow would swallow redirects thrown by the framework.
- Needs database change: no
- Effort: small
- Confidence: high, because the sibling forms in the same codebase already catch this case

### Z03-1-RES-03
- Category: States and resilience
- Severity: Medium
- Title: A free review order can be left half done with a payment button that never works
- What is wrong: When a code covers the whole price, the order is created first and marked as done second. If the second step fails, the customer is sent to an order that says it is waiting for payment of $0.00, with an "Open the payment page" button that always refuses. The order never expires, it keeps the code in use, and trying again leads back to the same order. The customer has to work out that they must cancel it.
- Location: app/actions/commerce.ts:278-290, with app/actions/commerce.ts:205-213 and 245-246; components/commerce/pay-panel.tsx:151-177; lib/commerce/coupons.ts:25
- Evidence: A failed result is ignored:
  `if (marked.won) after(marked.followUp);`
  `return { ok: true, redirect: orderPath(order.id) };`
  The Beacon Plus version of the same step cancels the order and tells the buyer it was not placed (app/actions/membership.ts:298-318).
- How checked: code trace only
- Proposed fix: Copy the Beacon Plus handling. When marked.won is false, cancel the unpaid order conditionally, record the event, and return a refusal saying the order could not be placed.
- What the fix could break: If the order was marked paid by something else in the same moment, the cancel must not touch it. The "still unpaid" condition on the update covers that.
- Needs database change: no
- Effort: small
- Confidence: high on the path; it needs a database failure at that exact step, so it will be rare

### Z03-1-RES-04
- Category: States and resilience
- Severity: Medium
- Title: A review can be marked delivered with nothing in it, and the "your review is ready" email is then never sent
- What is wrong: Publishing a review marks the order delivered first and makes the written sections visible second. If the second step fails, the customer's page says "Delivered" but shows no review. When the owner presses publish again it is treated as an update, so the customer never gets the "Your review is ready" email or timeline entry unless the owner notices and uses the separate resend button.
- Location: app/admin/orders/actions.ts:815-836 (order of the two writes), 838-869 (first delivery against update); lib/commerce/deliverables.ts:191-200
- Evidence: `const firstDelivery = !order.delivered_at;` is read before the write that sets delivered_at, and `await publishAll(admin, order.id, now);` comes after it and throws on a failed write. On the retry delivered_at is already set, so the first-delivery branch is skipped.
- How checked: code trace only
- Proposed fix: Decide firstDelivery from whether a "delivered" event exists on the order, so a retry after a half-finished publish still records the delivery and sends the email. Alternatively, publish the sections first and move the status second.
- What the fix could break: Publishing first would briefly let the customer's page show the sections of an order in progress, and two admins publishing at once would no longer be stopped before the sections go live. The event check avoids both, but an old delivered order with no "delivered" event would send the ready email on its next update.
- Needs database change: no
- Effort: small
- Confidence: high on the code; the failure itself is rare

### Z03-1-RES-05
- Category: States and resilience
- Severity: Medium
- Title: The store settings page can show built-in defaults as if they were the saved settings, and saving would overwrite the real ones
- What is wrong: If the settings cannot be read for a moment, the admin page fills the form with the built-in defaults and says nothing. If the owner then changes one field and saves, every other setting is replaced by its default, including which payment methods are on, the order limits and who is emailed. The defaults are also kept for a minute, so reloading straight away can show them again. The Beacon Plus settings page warns about this; the store one does not.
- Location: app/admin/orders/settings/page.tsx:14-22; lib/commerce/settings.ts (loadCommerceSettings)
- Evidence: `if (error || !data?.settings) return DEFAULT_COMMERCE_SETTINGS;` runs inside a 60 second memo, and the page passes the result straight to the form. app/admin/membership/settings/page.tsx:57-61 has the warning this page lacks.
- How checked: code trace only
- Proposed fix: Give this page a strict read that is not memoized and throws on an error. On failure show "The settings could not be read. Refresh before you change anything" in place of the form.
- What the fix could break: A first-time setup with no settings row must still show the defaults, so treat only a read error as a failure, not a missing row.
- Needs database change: no
- Effort: small
- Confidence: high, because the loader's fallback and the page are both plain to see

### Z03-1-RES-06
- Category: States and resilience
- Severity: Low
- Title: If a price changes while a code is applied, the review checkout keeps refusing the order
- What is wrong: When a review's price changes while someone has the checkout open, the form says "The price changed while this page was open. Review it and order again" and reloads the price. If a code is applied, the total still comes from the old answer about the code, so it does not change, and every further try is refused with the same message. Nothing tells the customer to remove the code and apply it again.
- Location: components/commerce/checkout-form.tsx:88; components/commerce/trade-review-checkout-form.tsx:54; components/commerce/checkout-parts.tsx:313-314
- Evidence: `const total = coupon ? coupon.amountCents : product.price_cents;` and the stale branch only runs `router.refresh()`, which keeps the form's own state, including the old coupon amounts. That total is then posted again as expectedCents.
- How checked: code trace only
- Proposed fix: When the answer is "stale", clear the applied code and say so. The team form already has this wording for a changed review: "was removed. Apply it again for this review."
- What the fix could break: Nothing notable. The customer has to apply the code once more.
- Needs database change: no
- Effort: small
- Confidence: high on the logic; it needs a price or code change while a checkout is open

### Z03-1-RES-07
- Category: States and resilience
- Severity: Low
- Title: The donation thank-you page says there is nothing to confirm when it was Stripe that did not answer
- What is wrong: If Stripe is slow or down when a donor comes back from paying, the page is titled "Thanks for stopping by", says "Nothing to confirm here" and says there is no session in the link to ask about. That is wrong: the link has one, and the donor may just have been charged. A donor could take this as a failed payment and give twice.
- Location: app/donate/thanks/page.tsx:87-101 (failure falls through to "unknown"), 122, 144, 178-190
- Evidence: A failed Stripe read, a rate limit refusal, an unfinished session and a link with no session id all end as "unknown", which prints "there is no session in this link to ask about".
- How checked: code trace only
- Proposed fix: Add a fourth state for "the link has a valid session id but we could not check it". Say that the payment could not be checked just now, that a completed donation still went through, not to pay again, and to refresh or wait for the emailed receipt.
- What the fix could break: The wording must not claim a payment was made. Any test of the page's three states needs the new one.
- Needs database change: no
- Effort: small
- Confidence: high, because the branch and its text are in one file

### Z03-1-RES-08
- Category: States and resilience
- Severity: Low
- Title: A brief database problem is told to customers as "no longer offered" or "we could not find that order"
- What is wrong: When a read fails for a moment, customers get a definite wrong answer. They may be told that a review is no longer offered, that a plan is not sold, that their team or trade cannot be found, or that their own order does not exist. A buyer told this has no reason to try again a minute later. The owner's order page likewise shows "not found" for an order that is there.
- Location: app/actions/commerce.ts:140-142, 157-165, 387-389; app/actions/membership.ts:145-146; app/my-beacon/orders/[order_id]/page.tsx:47-48; app/admin/orders/[order_id]/page.tsx:124-125; lib/commerce/products.ts:40-47; lib/commerce/orders.ts (loadDetail, readOrder)
- Evidence: loadActiveProducts logs the error and returns an empty list, so `if (!product) return refused(PLAN_NOT_SOLD);` runs on a failure. ownedOrder uses readOrder, which returns null on an error, although readOrderStrict exists for this reason.
- How checked: code trace only
- Proposed fix: In the actions, use the strict readers (readOrderStrict, and a product read that throws) and answer "We could not check that. Try again in a moment." On the two order pages, throw on a read error so the error page with its "Try again" button shows, and keep "not found" for a real miss.
- What the fix could break: Read errors would reach the review forms as thrown errors unless the action catches them, so do this together with Z03-1-RES-02.
- Needs database change: no
- Effort: medium
- Confidence: high on the behavior

### Z03-1-RES-09
- Category: States and resilience
- Severity: Low
- Title: An internal note on an order says "Note saved" even when it was not
- What is wrong: The owner's internal note is written without checking whether the write worked. If it fails, the page still says "Note saved." and empties the text box, so the note is gone with no sign of a problem.
- Location: app/admin/orders/actions.ts:634-656; components/admin/internal-notes-panel.tsx:40
- Evidence: insertEvent returns false on a failed write, and the action ignores it, then returns `{ ok: true, message: "Note saved." }`. The panel clears the box on ok.
- How checked: code trace only
- Proposed fix: Check the return value and answer `{ ok: false, error: "The note was not saved. Try again." }` when it is false. The panel already keeps the text on a failure.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, because both sides are plain in the code

### Z03-1-RES-10
- Category: States and resilience
- Severity: Low
- Title: Donation receipts that could not be sent wait for someone to run a command by hand
- What is wrong: If the email service is not set up, or keeps failing for longer than Stripe keeps retrying, a donor's receipt is stored as waiting. Only a script run by hand sends it, and nothing tells the owner that any are waiting. The thank-you page promises the receipt, so a donor may never get it. Receipts for orders are retried every hour.
- Location: app/api/donate/webhook/route.ts:301-347; package.json:68; app/donate/thanks/page.tsx:117
- Evidence: The code comment names the recovery path: "`npm run donate:receipts` drains it once the key is in place." No scheduled job and no admin page mentions donation_receipts; the only references found are that script and the generated types.
- How checked: code trace only
- Proposed fix: In the hourly order maintenance job, count donation receipts older than a few hours that are deferred or failed and email the owner once a day when there are any. A fuller fix would send them from that job.
- What the fix could break: Sending from the job has to use the same claim step as the webhook, or a donor could get two receipts. The count and alert alone carry no such risk.
- Needs database change: no
- Effort: small for the alert, medium for automatic sending
- Confidence: high that nothing scheduled does this

### Z03-1-RES-11
- Category: States and resilience
- Severity: Low
- Title: The Membership page silently leaves out plan changes when their prices cannot be worked out
- What is wrong: If the read that prices plan changes fails, the choices to move to yearly, move to the season pass or extend access disappear with no message. If the read for undoing a move to a smaller plan fails, "Keep my current plan" is left out the same way, and that choice has a deadline. The member would think these are not possible. The other parts of this page say when something could not be loaded.
- Location: app/my-beacon/membership/page.tsx:157-179 and 181-205; components/membership/member-state.ts:934-965 and 1003; components/membership/member-change-panel.tsx:15
- Evidence: Both catch blocks only log, for example `console.error("[membership] offers failed", ...)`. The rows are drawn only when a price is present, and the panel draws nothing when no rows are left. Compare codesFailed and payments.failed on the same page.
- How checked: code trace only
- Proposed fix: Record that either read failed and pass it to the change panel, which adds one line: "Some plan changes could not be loaded. Refresh the page to try again." Draw the panel for that line even when it has no rows.
- What the fix could break: A suspended account must not see the line, because it is not offered those changes.
- Needs database change: no
- Effort: small
- Confidence: high on the code

### Z03-1-RES-12
- Category: States and resilience
- Severity: Low
- Title: Pages say they update by themselves when a payment lands, but they do not
- What is wrong: The order page tells a waiting customer "This page updates when it lands" and "This page updates as soon as we do". Nothing on the page checks again, so it stays on the old state until the customer reloads it. A screen reader user would wait for an announcement that never comes.
- Location: app/my-beacon/orders/[order_id]/page.tsx:24; app/actions/commerce.ts:79; components/commerce/order-sheet.tsx:73; components/commerce/pay-panel.tsx:244-248; components/commerce/membership-order-details.ts:80
- Evidence: None of the order page's components has a timer, a poll or a live subscription. router.refresh is called only after the customer presses something.
- How checked: code trace only
- Proposed fix: Change the words to "Refresh this page to see when it lands". Or, only in the short "still confirming" state after paying by card, refresh a few times over the first minute and announce the change.
- What the fix could break: The wording change breaks nothing beyond tests that match the text. An automatic refresh asks Stripe each time, so it must stay inside the existing limit on that check and must not move focus.
- Needs database change: no
- Effort: small
- Confidence: high on the listed files; I did not find a refresher in the surrounding layout but did not read every layout component

### Z03-1-RES-13
- Category: States and resilience
- Severity: Low
- Title: A failed file download shows a page of raw code, and calls a paid file "not found"
- What is wrong: When a customer opens an attachment from their review and the database or file storage does not answer, the browser shows a bare page with {"error":"Not found"}. It looks as if the paid file is gone, and there is no link back or advice to try again.
- Location: app/api/orders/[order_id]/files/[deliverable_id]/route.ts:37-57; components/commerce/order-sheet.tsx:155-158
- Evidence: The two reads take only `data` and drop `error`, and `if (error || !signed) return notFound();` gives the same answer for a storage failure. The link is a normal page link, so the answer is what the customer sees.
- How checked: code trace only
- Proposed fix: On a read or storage error, log it and send the customer back to the order page with a notice such as "The file could not be opened. Try again in a minute." Keep the 404 for a file that is missing or not theirs.
- What the fix could break: The redirect must happen only after the ownership check, or in a way that says nothing about whether an order exists.
- Needs database change: no
- Effort: small
- Confidence: high

Outside my piece (root cause in files not on my list, one line each):
- lib/commerce/orders.ts, loadDetail: errors reading events, messages and deliverables are ignored, so a delivered review can show with no review text and no warning.
- lib/commerce/orders.ts, listOrdersForOwner and listOrdersForAdmin: a failed read returns an empty list, so a customer sees "No orders yet" and the owner sees an empty queue.
- lib/commerce/orders.ts, loadOwnerFigures, loadAdminFigures and loadCustomerHistory: failed counts are shown as 0, including a customer's chargeback count.
- lib/commerce/orders.ts, findOpenDuplicate: a failed check counts as "no duplicate", so a second open order can be created.
- lib/commerce/coupons.ts:118-121, resolveCoupon: a failed read is told as "That code is not valid."
- lib/commerce/settings.ts, loadCommerceSettings: after one failed read the built-in defaults run the store for up to a minute on that server.
- lib/stripe/outcome.ts: a donation whose bank payment has failed still reads as "pending", so /donate/thanks keeps saying nothing more is needed.
