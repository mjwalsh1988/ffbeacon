Reviewed: 42 files, 8717 lines. Skipped: nothing on the main path was skipped. Five more files were read only in part and are not in the count: supabase/migrations/0398_beacon_plus.sql (lines 105 to 414), 0401 (first 40 lines), 0405 (lines 335 to 374), app/admin/orders/actions.ts (lines 120 to 519) and lib/email/order-emails.ts (searched for the payment problem email). Not traced because other flows own them: membership pricing and renewals, dispute handling, deliverables, and the internals of account suspension and the rate limit SQL function.

## Flow map

1. The team review form is drawn inside a league page. A signed-out reader gets a sign-in panel. The page syncs the league and offers only teams that can have a review. app/leagues/[league_id]/review/page.tsx:115, :176, :247, :269.
2. The trade review form is drawn from a saved Signal Check result named by its share id. A private save opens only for the account that made it. app/tools/trade-calculator/review/page.tsx:35, :62; lib/commerce/context.ts:40, :53.
3. There is no cart. One product is ordered at a time. The products, prices and open or closed state on the page come from a one minute memory copy. lib/commerce/offer.ts:33.
4. The reader may press Apply on a code. The server checks the sign-in, a rate limit, the code, its dates, its product and its use limits, and returns the discount for display only. app/actions/commerce.ts:323; lib/commerce/coupons.ts:51, :102.
5. The reader presses the order button. The browser sends the product slug, the subject, the method, the code, the answers and the total it displayed. components/commerce/checkout-parts.tsx:284; components/commerce/checkout-form.tsx:115.
6. The server validates the shape, the session, the suspension state, the store settings and the payment method. app/actions/commerce.ts:104, :116, :125, :130.
7. The server reads the active product and checks it takes the posted form, then counts open orders against the cap. app/actions/commerce.ts:140, :145; lib/commerce/orders.ts:568.
8. The server reads the league and team, or the saved trade, itself. app/actions/commerce.ts:156 to :166.
9. The code is resolved again and the price is recalculated from the product row. The browser's total is compared and never used. app/actions/commerce.ts:171, :190; lib/commerce/orders.ts:131.
10. No tax is calculated. The Stripe session has one line at the order's amount and no tax setting, so the listed price is the charged price. lib/commerce/stripe.ts:118 to :147.
11. An open unpaid order for the same product and subject is returned in place of a new one. Then the order rate limit is claimed. app/actions/commerce.ts:205, :216.
12. The order row is inserted by the service role. A database trigger enforces the coupon limits under a lock, and a check holds amount = list price minus discount. lib/commerce/orders.ts:230; supabase/migrations/0399_coupon_limits_never_block_a_payment.sql:13; supabase/migrations/0345_orders.sql:39.
13. A copy of the Game Plan and the customer's choices are saved to an admin-only table. A failure is noted and does not stop the order. app/actions/commerce.ts:274; lib/commerce/order-snapshot.ts:31.
14. Free order: it is marked paid at once and the emails go out after the response. app/actions/commerce.ts:278.
15. Card order: any earlier session is closed, an attempt number is claimed, a Stripe Checkout Session is created with an idempotency key, the returned address is checked to be Stripe's, and the session is stored only if the attempt is still the newest. lib/commerce/stripe.ts:166, :188, :208, :214, :220.
16. PayPal or Venmo order: the order waits for confirmation, and the customer gets an email with the instructions. app/actions/commerce.ts:300 to :311.
17. Stripe sends the buyer back to the order page. It is read through the buyer's own session, so another person's order is a 404. app/my-beacon/orders/[order_id]/page.tsx:47; policy in supabase/migrations/0354_commerce_rls_initplan_and_fk_indexes.sql:26; readable columns in 0353_orders_owner_columns.sql:20.
18. For a recent unpaid or expired card order that page asks Stripe about the session stored on the order. The session id in the address is only compared. If Stripe says paid and the amount and currency match, the order is marked paid; if Stripe says the session expired, the order is marked expired. lib/commerce/reconcile.ts:97, :120, :142, :171.
19. The webhook does the same from Stripe's side: signature first, event id recorded, amount checked, then paid. app/api/orders/webhook/route.ts:476, :509, :231, :236.
20. All paths to paid use one SQL function that succeeds for one caller only, and only that caller sends the receipt and the owner's notice. lib/commerce/orders.ts:873; supabase/migrations/0398_beacon_plus.sql:365.
21. From the order page the buyer can open a new payment page, switch to PayPal or Venmo, cancel, or report a manual payment. Each re-reads the order and compares its owner. app/actions/commerce.ts:377, :565, :646, :741, :799.
22. An hourly job sends reminders, closes unpaid orders, records missed card payments and retries receipts. lib/commerce/maintenance.ts:259.

Checked and found sound: price and discount are derived on the server; ownership is compared on every order action; a customer cannot write orders directly; a double payment by reopening the card page is prevented by closing the old session first; a webhook, the return page and the hourly job racing each other give one paid order and one receipt; a changed amount is never recorded as paid.

## Manual test steps

These run against the production database. Use a test-mode Stripe key where possible, use an account you own, and remove the test rows afterwards.

1. Open a league review page, order by card, and stop on Stripe's page. Writes one orders row, timeline rows, and usually one order_admin_snapshots row. Creates one Stripe session. Sends no email at this point.
2. Press Back on Stripe's page. Confirm the order page says nothing was charged. Loading the order page can claim a rate limit slot and asks Stripe about the session.
3. Go back to the form, apply a discount code, pick PayPal and submit again. Expect to land on the first order at the full price with no explanation (WF03-WF-02). Writes only rate limit rows.
4. On the order page press "Open the payment page" twice in two tabs. Only the newest Stripe page should be payable. Updates the order and creates Stripe sessions.
5. Pay with a Stripe test card. Expect a paid order, one receipt to the customer, and one paid notice to the owner. Writes the order, timeline rows and a webhook ledger row.
6. In Stripe test mode with a bank debit method switched on, pay with Stripe's test account that fails after submission. Then try to pay again, switch and cancel (WF03-WF-01). Writes timeline rows and sends the "payment did not go through" email.
7. Place an order with a code that covers the full price. Writes a paid order that enters the work queue, and sends the receipt and the owner's notice.
8. Place a PayPal order, report it as sent, then try to cancel it. Sends the instructions email to the customer and the reported-payment notice to the owner. The cancel should be refused.
9. Cancel an unpaid card order. Closes the Stripe session and marks the order canceled. Sends no email.
10. Open another account's order address while signed in. Expect a 404. Writes nothing.

## Findings

### WF03-WF-01
- Category: Write flow
- Severity: High
- Title: An order gets stuck for good when a bank payment fails after checkout
- What is wrong: Some payment methods, such as a bank debit, finish checkout first and fail days later. When that happens the customer is emailed that they can try again from the order, but every button on the order then answers that the bank is still confirming. They cannot pay, switch to PayPal or cancel, and ordering the same review again sends them back to the stuck order. The owner cannot confirm or cancel it from admin either. A Beacon Plus order gets stuck the same way, and the one-open-order rule then blocks that person from buying a membership.
- Location: lib/commerce/stripe.ts:65, app/api/orders/webhook/route.ts:333, app/actions/commerce.ts:537, app/actions/commerce.ts:770, app/actions/commerce.ts:213, lib/commerce/maintenance.ts:205, app/admin/orders/actions.ts:286, app/admin/orders/actions.ts:474, lib/email/order-emails.ts:550, supabase/migrations/0401_membership_grant_in_one_step.sql:23
- Evidence: closeOpenSession treats any completed, unpaid session as still settling: `return paid ? "paid" : "pending";`. A Stripe session whose delayed payment failed stays `complete` with `payment_status` `unpaid`, so the answer is "pending" forever. The failure webhook only writes a timeline row and sends the email; it leaves the order unpaid with the same session id. The hourly job skips it too: `if (session.data.status !== "expired") continue;`.
- How checked: code trace only
- Proposed fix: When the async_payment_failed event is for the order's current session, record that the session is dead, for example by clearing stripe_session_id or marking the order expired and clearing the id in one conditional update. As a second guard, have closeOpenSession read the payment intent of a completed unpaid session and answer "proceed" when it is canceled or needs a new payment method.
- What the fix could break: Clearing the id means a late success event for that session is matched by the order id in its metadata, which the webhook already supports. The conditional update must match the session id, or an older event could release a newer payment.
- Needs database change: no
- Effort: small
- Confidence: medium, because the code path is certain but it only happens if a delayed payment method is switched on in the Stripe Dashboard, which was not checked. The code leaves the choice of methods to the Dashboard, and the pay panel says "Paying by card or bank" (components/commerce/pay-panel.tsx:173).

### WF03-WF-02
- Category: Write flow
- Severity: Medium
- Title: A second try with a discount code silently returns the old full-price order
- What is wrong: If a customer leaves the card page, goes back to the form, adds a code or changes the payment method or answers, and orders again, the site sends them to their first unpaid order. The code, the method and the new answers are dropped and nothing says so. The form had just told them the lower total, so they can pay the full price by mistake. With a one-use code already on the first order, they are told they have used the code, with no pointer to the order that holds it.
- Location: app/actions/commerce.ts:213, app/actions/commerce.ts:171, lib/commerce/orders.ts:595, components/commerce/checkout-parts.tsx:295, app/my-beacon/orders/[order_id]/page.tsx:65
- Evidence: `if (existing) return { ok: true, redirect: orderPath(existing) };` runs after the new price is worked out but compares nothing with the existing order. The order page has notices for a canceled, failed or confirming payment only. Returning the open order is the written plan (docs/completed/commerce/commerce-and-team-review-plan.md:359 and :3239); the silent loss of the new terms is the defect.
- How checked: code trace only
- Proposed fix: Redirect with a marker such as `?existing=1` and show a sentence on the order page: this order was already open, your new code and answers were not added, cancel it to start again. Better, when the code, amount or method differs, say so on the form and link to the open order.
- What the fix could break: Very little. The marker must be handled as a fixed value and never printed.
- Needs database change: no
- Effort: small
- Confidence: high, the return happens before anything from the new request is saved

### WF03-WF-03
- Category: Write flow
- Severity: Medium
- Title: An error or dropped connection while ordering is not caught by the form
- What is wrong: The order form does not handle a request that fails outright, such as a lost phone connection or a failed database count. The error goes to the page's error screen in place of the form's own message, and the answers the customer typed, up to 2,000 characters, are likely lost. They also cannot tell whether the order was placed. The code box and the buttons on the order page have the same gap.
- Location: components/commerce/checkout-parts.tsx:292, components/commerce/coupon-field.tsx:33, components/commerce/pay-panel.tsx:108, components/commerce/cancel-order-button.tsx:27, app/actions/commerce.ts:145, lib/commerce/orders.ts:577, lib/commerce/coupons.ts:97
- Evidence: `const result = await createOrderAction(args.buildInput(method));` has no try and catch. On the server, countOpenOrders and countCouponRedemptions throw on a failed read, and createOrderAction does not catch them. The offer page does catch the same count (lib/commerce/offer.ts:45). With React 19, an error thrown inside an async transition goes to the nearest error boundary.
- How checked: code trace only
- Proposed fix: Wrap each call in try and catch and show a plain message in the existing alert, such as "We could not reach the server. Check My Beacon orders before you try again." Return a refusal from createOrderAction when the count throws.
- What the fix could break: A catch must let Next's own redirect errors through. None of these actions uses redirect() today.
- Needs database change: no
- Effort: small
- Confidence: medium, the missing catch is certain but the exact screen the customer sees was not tested

### WF03-WF-04
- Category: Write flow
- Severity: Low
- Title: A code that leaves less than 50 cents creates an order a card cannot pay
- What is wrong: Stripe refuses US dollar charges under 50 cents. If a code leaves 1 to 49 cents on a review, the form offers card payment, the order is created, and the payment page never opens. The customer is told to try again, which can never work, and must switch to PayPal or Venmo. Beacon Plus already handles this by waiving a balance that small.
- Location: lib/commerce/orders.ts:137, lib/commerce/coupons.ts:35, lib/commerce/stripe.ts:133, app/actions/commerce.ts:296, lib/membership/pricing.ts:32
- Evidence: checkPrice only separates zero from not zero: `complimentary: amountCents === 0`. The membership code has `export const MIN_CHARGE_CENTS = 50;` with the comment that a card cannot be charged under 50 cents. No review pricing code uses it.
- How checked: code trace only
- Proposed fix: In discountFor or a shared pricing helper, raise the discount to the full price when the remainder is under MIN_CHARGE_CENTS, so the preview and the order agree and the order is free.
- What the fix could break: resolveCoupon is shared, so membership pricing must be checked for a double waiver. The stored discount must still satisfy the amount check on the orders table.
- Needs database change: no
- Effort: small
- Confidence: high, on the code; it needs a coupon that leaves such a remainder, and existing coupons were not looked at

### WF03-WF-05
- Category: Write flow
- Severity: Low
- Title: An expired order can be reopened later at its old price
- What is wrong: A review order whose payment page expired can be reopened with no age limit. The site checks that the store is open, there is room, the review is still sold and the code still works, but it does not compare the price. After a price rise the customer still pays the old price months later; after a price cut they pay more than the page now shows. Beacon Plus orders are priced again when reopened.
- Location: app/actions/commerce.ts:408, app/actions/commerce.ts:419, app/actions/commerce.ts:423, app/actions/commerce.ts:646, lib/commerce/stripe.ts:133, lib/membership/order-age.ts:24
- Evidence: reopenRefusal finds the current product and resolves the coupon but never reads product.price_cents or the new discountCents. The session is then built from the stored row: `unit_amount: order.amount_cents`. The function's own comment calls reopening "a new purchase in all but name".
- How checked: code trace only
- Proposed fix: In reopenRefusal, compare the current price and the resolved discount with the order's stored figures. If they differ, refuse and point to a new order, using the existing reorderPlace wording.
- What the fix could break: A customer who comes back after a price change must fill in the form again. If honoring old prices is intended, set an age limit and leave the rest.
- Needs database change: no
- Effort: small
- Confidence: high, on the behavior; medium on whether the owner wants it, since the plan lists the checks on reopening and price is not among them

### WF03-WF-06
- Category: Write flow
- Severity: Low
- Title: After a price change, a form with a code applied keeps refusing the order
- What is wrong: If the owner changes a price while a customer has the form open with a code applied, the order is refused with a message to review the new price. The form refreshes, but the total still comes from the old code result, so the old total stays on screen and every new try is refused the same way. It ends only when the customer removes or reapplies the code, which the message does not say.
- Location: components/commerce/checkout-form.tsx:88, components/commerce/trade-review-checkout-form.tsx:54, components/commerce/checkout-parts.tsx:314, app/actions/commerce.ts:196
- Evidence: `const total = coupon ? coupon.amountCents : product.price_cents;` and on a stale answer the only step is `if (result.code === "stale") router.refresh();`. A refresh keeps client state, so the stored coupon amount does not change.
- How checked: code trace only
- Proposed fix: Give useCheckoutSubmit an onStale callback that clears the coupon and shows the existing note that the code was removed and must be applied again.
- What the fix could break: Nothing beyond the form. The note must stay in its live region so a screen reader hears it.
- Needs database change: no
- Effort: small
- Confidence: high, both values are visible in the code

### WF03-WF-07
- Category: Write flow
- Severity: Low
- Title: A free order that fails to complete is left asking for a zero dollar payment
- What is wrong: A code that covers the full price creates the order first and marks it paid in a second step. If that second step fails, the customer is still told the order went through and lands on a page that says it is waiting for payment, with a $0.00 total and a payment button that always refuses. Nothing retries it, it is not in the owner's Needs attention list, and it holds the customer's code. The owner can still confirm it by hand if he notices it.
- Location: app/actions/commerce.ts:288, app/actions/commerce.ts:245, lib/commerce/orders.ts:887, lib/commerce/maintenance.ts:185, lib/commerce/figures.ts:80, components/commerce/pay-panel.tsx:151, app/actions/commerce.ts:571
- Evidence: `if (marked.won) after(marked.followUp);` is followed by a success return whether or not it won. The hourly job's card step selects payment_method stripe only, and the free order is stored with no expiry.
- How checked: code trace only
- Proposed fix: Add a step to the hourly job that finds complimentary customer orders still unpaid after a few minutes and runs markPaidIfWon on them. Until then, show such an order as being recorded and hide the pay panel.
- What the fix could break: The job must skip orders younger than a few minutes. The paid function already lets only one caller win, so no second receipt would go out.
- Needs database change: no
- Effort: small
- Confidence: high, on the path; it needs a database failure between two calls, so it should be rare

### WF03-WF-08
- Category: Write flow
- Severity: Low
- Title: If the store settings cannot be read, the store opens with default settings
- What is wrong: When the read of the store settings fails, the site uses built-in defaults and keeps them for a minute. The defaults have the store on, not fully booked, and all three payment methods on. If the owner has closed the store or switched a method off, a brief database problem can open it again for that server, and orders placed in that minute are real.
- Location: lib/commerce/settings.ts:139, lib/commerce/settings.ts:142, lib/commerce/default-settings.ts:14, app/actions/commerce.ts:130
- Evidence: `if (error || !data?.settings) return DEFAULT_COMMERCE_SETTINGS;` treats a failed read the same as no saved row, inside a 60 second memo. The defaults include `enabled: true`.
- How checked: code trace only
- Proposed fix: Separate a failed read from a missing row. On a failure, return the defaults with the storefront switched off, and do not keep that answer in the memo.
- What the fix could break: A brief read failure would hide the offers for a moment. The webhook and the hourly job use the same loader, and they need the notification and retry settings, so only the storefront switch should change.
- Needs database change: no
- Effort: small
- Confidence: high, on the code; the live settings were not read, so whether they differ from the defaults is not known

### WF03-WF-09
- Category: Write flow
- Severity: Low
- Title: Two tabs can create two orders for the same review
- What is wrong: The site looks for an open order for the same review and then creates one, as two separate steps. Two submissions at the same moment, or a failed lookup, can both create an order. The customer then has two payable orders and could pay twice for one review, and each takes a place in the owner's capacity count. The button blocks a double press in one tab.
- Location: app/actions/commerce.ts:205, app/actions/commerce.ts:254, lib/commerce/orders.ts:612, supabase/migrations/0401_membership_grant_in_one_step.sql:23
- Evidence: findOpenDuplicate logs a failed read and returns null, which means "no duplicate". The orders table has a unique index for one open membership order per account, and the migrations searched show none for reviews.
- How checked: code trace only
- Proposed fix: Add a partial unique index on user, product and subject for unpaid and awaiting_confirmation review orders, and on a 23505 error send the customer to the existing order. In code alone, refuse the order when the lookup fails.
- What the fix could break: The index would fail to build if duplicates exist now, so check first. Reopening an expired order while another is open would then fail and needs the same redirect that memberships have.
- Needs database change: yes
- Effort: medium
- Confidence: high, on the missing guard; the race itself needs two near-simultaneous requests

### WF03-WF-10
- Category: Write flow
- Severity: Low
- Title: Canceling in one tab can miss a payment started or reported in another
- What is wrong: Cancel reads the order, closes the card page it knows about, and then marks the order canceled. If another tab opens a new card page in between, that page stays payable on a canceled order. If another tab reports a PayPal payment in between, the cancel still goes through although the site says a reported order waits for the owner. A card payment that lands this way reaches the owner as a second payment, and he has to return it by hand.
- Location: app/actions/commerce.ts:751, app/actions/commerce.ts:765, app/actions/commerce.ts:775, app/api/orders/webhook/route.ts:272
- Evidence: The cancel update matches only the order id and `.in("payment_status", ["unpaid", "awaiting_confirmation", "expired"])`. It does not require the session attempt number it read, or that customer_reported_paid_at is still empty.
- How checked: code trace only
- Proposed fix: Add `.eq("stripe_session_attempts", order.stripe_session_attempts)` and `.is("customer_reported_paid_at", null)` to the cancel update. The existing "Refresh and try again" message covers the miss. Add the attempt check to the PayPal and Venmo switch at line 689 too.
- What the fix could break: A cancel during another tab's checkout start is refused once and works on the next try.
- Needs database change: no
- Effort: small
- Confidence: high, on the missing conditions; the timing window is short

### WF03-WF-11
- Category: Write flow
- Severity: Suggestion
- Title: Placing an order does its database reads before the rate limit
- What is wrong: A signed-in person can call the order action repeatedly with a wrong total and no code. Each call reads the products, the open order counts, the league and all its rosters, then stops at the price check without using up a rate limit slot. The other order actions claim their slot first for this reason. The cost per call is small, so this is a tidy-up.
- Location: app/actions/commerce.ts:145, app/actions/commerce.ts:157, app/actions/commerce.ts:196, app/actions/commerce.ts:216, app/actions/commerce.ts:583
- Evidence: The order-checkout slot is claimed at line 216, after those reads and after the stale price return at line 196. The retry action's comment says such reads are ones "which a caller over the limit must not be able to force".
- How checked: code trace only
- Proposed fix: Claim a slot right after the shape and session checks, in a separate and looser bucket so honest corrections are not blocked.
- What the fix could break: A customer who corrects the form many times in a minute could meet the limit, so the new bucket must be generous.
- Needs database change: no
- Effort: small
- Confidence: high, the order of the calls is plain in the code
