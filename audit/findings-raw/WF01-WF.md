Reviewed: 53 files, about 13,600 lines (47 read whole, 6 in part). Skipped: read in part only: lib/membership/stripe.ts lines 481 to 1194 (cancel, resume and change-plan actions, not part of a purchase), lib/membership/maintenance.ts outside lines 140 to 454, lib/commerce/disputes.ts lines 1 to 119, app/admin/orders/actions.ts outside lines 240 to 514, lib/email/order-emails.ts outside lines 530 to 589, components/membership/member-data.ts outside lines 75 to 134. Not read: lib/membership/renewals.ts, chargeback-hold.ts, season-switch.ts and monthly-charges.ts, the small checkout field components and copy, and the admin notice emails. Migrations were read as files; the live database was not queried.

## Flow map

1. The buyer opens /plus/checkout. A signed-out visitor goes to sign in, a suspended account is refused. app/plus/checkout/page.tsx:66-82
2. The server refuses when sales are off (the owner excepted) or a membership order is already open, then prices all three plans from one set of reads. app/plus/checkout/load.ts:48-106
3. The form shows the price, dates and renewal agreement. A code or a review add-on asks the server for a new quote. components/membership/checkout-form.tsx:154-253, app/actions/membership.ts:353
4. The buyer presses pay. The browser sends the choices, the total it showed and the agreement sentence. components/membership/checkout-form.tsx:255-296
5. The server checks the input, the account, suspension, the payment method, sales and the rate limit. app/actions/membership.ts:105-143
6. It sends the buyer to an order that is already open. app/actions/membership.ts:149-151. A unique index backs this up when two requests race. supabase/migrations/0401_membership_grant_in_one_step.sql:23-27
7. It checks the code, account lock and use limits. lib/commerce/coupons.ts:102. A database trigger holds the limits when two requests race. supabase/migrations/0399_coupon_limits_never_block_a_payment.sql:13
8. It works out eligibility, dates, upgrade credit and price from the database. lib/membership/checkout.ts:114, lib/membership/eligibility.ts:160, lib/membership/pricing.ts:78
9. It compares its total and its agreement sentence with what the page showed, and refuses a difference. app/actions/membership.ts:186-246
10. It writes the order. app/actions/membership.ts:257, lib/commerce/orders.ts:230
11. A free order is marked paid at once. app/actions/membership.ts:287. A PayPal or Venmo order waits for the owner to confirm it. app/actions/membership.ts:330
12. A card or bank order gets a Stripe Customer and one Stripe payment page, whose id is stored on the order. lib/commerce/stripe.ts:166-251
13. After paying, the buyer lands on /my-beacon/membership?welcome=1, which asks Stripe directly if the order is still unpaid. lib/commerce/stripe.ts:122, app/my-beacon/membership/page.tsx:88, components/membership/member-reconcile.ts:19
14. Stripe calls the webhook. The signature is checked on the raw body, the event is recorded, then the amount is checked. app/api/orders/webhook/route.ts:466-541, 231
15. One database function marks the order paid, and only one caller can win. supabase/migrations/0398_beacon_plus.sql:365, lib/commerce/orders.ts:873
16. The access period is written under a per-account lock, and only while the order is still paid. lib/membership/grants.ts:579, supabase/migrations/0405_membership_review_fixes.sql:74
17. The included review code is made. lib/membership/perk-codes.ts:59
18. The Stripe renewal is made with its first charge on the renewal date. lib/membership/stripe.ts:1689
19. The receipt, the review code email and the owner's notice go out. lib/commerce/orders.ts:924
20. The hourly run expires old orders, recovers missed payments and retries receipts (lib/commerce/maintenance.ts:175, 213). Membership housekeeping finishes missing access, codes and renewals (lib/membership/maintenance.ts:387).

## Manual test steps

These are for the owner. Use Stripe test keys. The local copy writes to the production database, so test orders must be cleaned up afterwards.

1. Open /plus/checkout and switch plans, without paying. Writes nothing except rate limit counters when a code or an add-on is priced.
2. Type a wrong code. Writes a rate limit counter only.
3. Press pay, then use the back link on Stripe's page. Writes an order, its timeline rows and a Stripe Customer, and opens a Stripe payment page. No email is sent by this step.
4. Go back to /plus/checkout with that order open. It should say an order is waiting and link to it. Writes nothing.
5. Cancel that order from its page. Closes the Stripe page and writes the cancel.
6. Buy monthly with a Stripe test card. Writes the order, the access period and the renewal, creates a Stripe subscription, and sends the receipt and, when switched on, the owner notice.
7. Resend the same payment event from the Stripe dashboard. It should answer "duplicate-event" and add nothing.
8. Buy with a code that covers the full price. Writes a paid order and an access period, with no Stripe call for a payment page. Sends the receipt.
9. Buy with PayPal or Venmo. Writes an order that waits, and sends the payment instructions email. Confirming it in admin writes the access and sends the receipt.
10. In Stripe test mode, pay with a test bank account that fails after checkout, then try to pay again, cancel, and buy another plan. This checks WF01-WF-01. Sends the "payment did not go through" email. By the code, the order then cannot be closed from the site, so expect to clean it up in the database.

## Findings

### WF01-WF-01
- Category: Write flow
- Severity: High
- Title: A bank payment that fails leaves the order stuck, and the buyer cannot buy Beacon Plus again
- What is wrong: Checkout offers payment by bank, which can fail days after the buyer finishes Stripe's page. When it fails, we email the buyer to try again from the order. Every button there then answers that the bank is still confirming the payment. The buyer cannot pay again, switch to PayPal or Venmo, or cancel. The open order also blocks any new membership order. The admin cancel and confirm buttons refuse in the same way, and the hourly cleanup skips the order, so I found no way to clear it from the site.
- Location: lib/commerce/stripe.ts:65-70; app/api/orders/webhook/route.ts:333-347; app/actions/commerce.ts:534-540 and 764-772; app/admin/orders/actions.ts:286-288 and 474-476; lib/commerce/maintenance.ts:205; app/actions/membership.ts:149-151
- Evidence: The failure handler adds a timeline row and an email but leaves the order unpaid with the same session id. A finished Stripe session with no payment is always read as still settling: `return paid ? "paid" : "pending";`. The hourly run skips it with `if (session.data.status !== "expired") continue;`. The email says "You can try again from your order." (lib/email/order-emails.ts:550). Bank is named in the checkout at components/membership/checkout-payment-field.tsx:13.
- How checked: code trace only
- Proposed fix: In the async_payment_failed handler, when the order is still unpaid and its stored session id is the one that failed, expire the order with expireStripeOrder. Also make closeOpenSession tell a failed payment from one still settling by reading the payment intent's status, and return "proceed" for a failed one. Both are needed: closeOpenSession also asks Stripe about expired orders, so expiring alone would unblock a new purchase but not a retry on the same order.
- What the fix could break: Reading a payment as failed while it is still settling could let a buyer pay twice. Only a payment intent status that means failed or canceled should count. The same code serves team and trade review orders, so those need testing too.
- Needs database change: no for the fix. An order already stuck this way would need a one-time data change; I did not check whether any exist.
- Effort: small
- Confidence: high on our code, medium on Stripe's side, because that a failed bank payment leaves the session complete and unpaid is from Stripe's documented behavior and was not tested here

### WF01-WF-02
- Category: Write flow
- Severity: Low
- Title: A refund that arrives before its payment is recorded is dropped, and access is then given
- What is wrong: If the payment message from Stripe fails on our side and the owner refunds the buyer in Stripe before it is retried, the refund message finds no matching order and is marked finished. When the payment message is retried, the order is marked paid. The refunded buyer then gets access, and possibly a renewal that charges later. This needs a webhook failure and a quick refund together, so it should be rare.
- Location: app/api/orders/webhook/route.ts:383-384, 194-211 and 236; lib/commerce/maintenance.ts:201-203
- Evidence: Refunds are matched only by stripe_payment_intent_id, which is stored when the order is marked paid (supabase/migrations/0398_beacon_plus.sql:397). No match returns `{ handled: false, reason: "no-order" }`, which is answered 200 and never retried. The paid path checks the session's amount and never looks for a refund.
- How checked: code trace only
- Proposed fix: When a refund finds no order, read order_id from the payment's metadata, which our checkout already sets (lib/commerce/stripe.ts:141-143). If that order exists and is not paid yet, answer 500 so Stripe sends the refund again later.
- What the fix could break: A refund for an order that will never be paid, such as a canceled one, would be retried for three days. Limit the retry to unpaid or expired orders.
- Needs database change: no
- Effort: small
- Confidence: medium, because the code path is clear but I did not confirm that the charge in the event carries the payment's metadata

### WF01-WF-03
- Category: Write flow
- Severity: Low
- Title: Canceling in one tab while opening the payment page in another can leave a canceled order payable
- What is wrong: The cancel closes the Stripe page it knows about, then cancels the order without checking whether a newer page was opened meanwhile. A buyer with two tabs could then pay for a canceled order. The money is taken and no access is given. The owner is told, but as a second payment.
- Location: app/actions/commerce.ts:764-786; lib/commerce/stripe.ts:220-232; app/api/orders/webhook/route.ts:272-299. The admin cancel has the same gap at app/admin/orders/actions.ts:467-493.
- Evidence: The cancel update matches on id and payment status only, not on stripe_session_id or stripe_session_attempts. A paid event for a canceled order cannot be marked paid and falls to the "A second payment arrived for this order" branch.
- How checked: code trace only
- Proposed fix: Add a condition on stripe_session_attempts, as read at the start, to the cancel update in both actions. If no row matches, ask the person to refresh.
- What the fix could break: Very little. A cancel that races a new payment page would ask for a refresh.
- Needs database change: no
- Effort: small
- Confidence: high that the gap exists, though the timing needed makes it unlikely

### WF01-WF-04
- Category: States and resilience
- Severity: Low
- Title: A failed settings read can turn a switched-off payment method back on for a minute
- What is wrong: The store's settings say which payment methods and codes are on. If that read fails, the site uses built-in defaults, where card, PayPal, Venmo and codes are all on, and keeps them for up to a minute on that server. A method the owner had switched off could be offered and accepted in that time. The membership settings beside it refuse the order instead.
- Location: lib/commerce/settings.ts:131-144; lib/commerce/default-settings.ts:21-30; app/actions/membership.ts:122-132; app/plus/checkout/load.ts:54-57
- Evidence: `if (error || !data?.settings) return DEFAULT_COMMERCE_SETTINGS;` runs inside the 60 second memo, so the fallback is kept as if it were a real answer.
- How checked: code trace only
- Proposed fix: Add a strict loader that throws on a failed read, as loadMembershipSettingsStrict does, and use it where an order is created or its payment method changes.
- What the fix could break: A database failure would stop orders for that moment instead of allowing them on defaults. The webhook should keep the forgiving loader.
- Needs database change: no
- Effort: small
- Confidence: high, the fallback is explicit in the code

### WF01-WF-05
- Category: States and resilience
- Severity: Low
- Title: A database hiccup tells the buyer the plan is not on sale
- What is wrong: When the product list cannot be read, the code treats it as an empty list. The buyer is told "That plan is not on sale right now." and may leave, when the right message is to try again in a moment.
- Location: lib/commerce/products.ts:40-47 and 61-69; app/actions/membership.ts:145-146; lib/membership/checkout.ts:125-126
- Evidence: loadActiveProducts catches the error and does `return [];`, and a missing product returns PLAN_NOT_SOLD.
- How checked: code trace only
- Proposed fix: Have loadMembershipProducts call readActiveProducts, which throws, and make sure each caller answers with the existing "We could not check your membership" message. The checkout page already catches errors (load.ts:132); the direct calls at app/actions/membership.ts:145 and 391 need a catch.
- What the fix could break: Any other caller of loadMembershipProducts that relies on an empty answer would need a catch.
- Needs database change: no
- Effort: small
- Confidence: high, the error is caught and replaced in the code

### WF01-WF-06
- Category: General bugs
- Severity: Low
- Title: The membership checkout says a code does not apply to "this review"
- What is wrong: A buyer who enters a code meant for something else on the Beacon Plus checkout is told it does not apply to this review, but they are buying a membership. A member who types their included review code there would see it, which is confusing.
- Location: lib/commerce/coupons.ts:69-74; reached from app/actions/membership.ts:164-165 and 393-394
- Evidence: `return { ok: false, message: "That code does not apply to this review." };` is shared by review and membership orders.
- How checked: code trace only
- Proposed fix: Change the sentence to "That code does not apply to this order."
- What the fix could break: Only tests that check the exact words.
- Needs database change: no
- Effort: small
- Confidence: high, both paths return this message unchanged
