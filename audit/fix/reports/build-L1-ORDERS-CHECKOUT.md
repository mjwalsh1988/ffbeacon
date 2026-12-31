Build report: L1-ORDERS-CHECKOUT (batches L-WF01-1, L-WF03-1, L-DATA-08-1)

#510, built
- lib/commerce/coupons.ts: the sentence is now "That code does not apply to this order."
- lib/commerce/coupons.test.ts: the three expectations follow. No other code matches on it.

#1306, built (owner note: require the current price)
- app/actions/commerce.ts, reopenRefusal: after the existing checks, today's list price and
  the code's discount today are compared with order.list_price_cents and
  order.discount_cents. Either one moving refuses the reopen. Card and the PayPal or Venmo
  switch both pass through it.
- New sentence: "The price of this order has changed. Start a new order from the trade
  calculator." (or "from your Game Plan." for a team review).
- Checked: a 24 hour limit on review orders exists already (isPastCardDeadline), so this
  covers an order that expired inside its first day.
- Not covered on purpose: an "unpaid" order whose time has passed but which the hourly job
  has not expired yet keeps its price, for up to about an hour. It still holds its code, so
  the code cannot be resolved again there, and reopenRefusal already treats it as open.
- Tests: commerce.included-review.test.ts (list price up and down, discount moved, by card
  and by PayPal, and unchanged goes through).

#1307, built
- components/commerce/checkout-parts.tsx: useCheckoutSubmit takes a required onStale, called
  after the error is shown.
- checkout-form.tsx and trade-review-checkout-form.tsx: onStale drops the code and shows the
  existing note, "SAVE was removed. Apply it again for this review." The trade form has a
  new role="status" region for it, outside the closed "Have a code?" disclosure.
- coupon-field.tsx: "SAVE applied: ..." is now read from the applied code, so it goes when
  the form drops the code. This also fixes the same contradiction after changing the review.
- Tests: new components/commerce/stale-coupon.test.tsx, both forms, including that the next
  try posts the full price with no code. dropped-connection.test.tsx passes the new argument.

#1308, built, needs a DATABASE STEP
- Already fixed earlier: findOpenDuplicate throws on a failed lookup, so no order is placed.
- supabase/migrations/0439_one_open_review_order_per_subject.sql (UNAPPLIED): two partial
  unique indexes, team (league and roster) and trade (share id), origin = 'customer' only.
- app/actions/commerce.ts: when the insert fails, the open order is looked for again and the
  customer is sent to it. A reopen or a method switch refused by the index goes to the open
  order too (openMembershipInstead is now openOrderInstead and covers both kinds).
- lib/commerce/stripe.ts: startStripeCheckout answers "already-open" on a 23505 when storing
  the session. The new session is closed first, as before.
- lib/commerce/orders.ts was not edited.
- Tests: commerce.existing-order.test.ts, commerce.membership.test.ts, stripe.test.ts.

#1309, part already fixed, rest built
- Already in the code: the session attempt check on both the cancel and the switch.
- Added: the cancel update also requires customer_reported_paid_at to be null.
- Test: commerce.membership.test.ts.

#1383, built (owner note: approved)
- lib/commerce/maintenance.ts: a seventh step, "due date alerts". Work that is queued or in
  progress gets one email to the owner within a day of its due date and one when it passes.
  Work first seen late gets only the second. Same rule for "overdue" as the admin page.
- The record is an order_events row of kind "note", hidden from the customer, written before
  the send. If it cannot be written, nothing is sent and the run reports the failure; the
  steps after it still run. An email that fails is noted on the order by the existing
  "An urgent email to you was not sent" note, and is not tried again.
- lib/commerce/notify.ts (notifyOrderDue) and lib/email/order-emails.ts (buildAdminOrderDue),
  called A8. No on/off switch. The route's header comment names the step.
- Owner-only text. Subjects: "[Orders] FFB-100001: due in less than a day" and
  "[Orders] FFB-100001: past its due date". Lines: the review and its subject, then "Due by
  ..." or "It was due by ...", then "The review has not been started." or "The review is in
  progress and has not been delivered." Admin timeline notes: "Due date alert for you: less
  than a day left" and "Due date alert for you: past due".
- Tests: maintenance.test.ts and notify.test.ts. Two existing expectations in
  maintenance.test.ts (the list of limits and of orderings) gained the new query's values.
- Read-only check: no unfinished order has a due date now, so no email goes out on deploy.

DATABASE STEP
- Apply 0439. Before or after the deploy: the new code works without the indexes. After the
  code is safer, because the old code would show a plain failure on a clash. First run the
  duplicate query in the file's header and expect no rows (0 on 2026-12-30, with 0 open
  orders in total). 0440 was not used. No type changes.

Checks
- eslint on every changed file: clean.
- vitest on app/actions/commerce*, lib/commerce, lib/email, components/commerce, the cron
  route, membership.test.ts and suspended-actions.test.ts: 60 files. 737 of 739 passed in
  that run; the 2 failures were the new stale-coupon test's own setup (next/link needs a
  browser global). That was fixed and the file passes when run alone.
- tsc: no errors in these files. The only two are in lib/commerce/deliverables.test.ts
  (upload_state type), another builder's file.

Noticed, not fixed
- None.

Review fixes (findings 1 and 2)

1, fixed
- app/actions/commerce.ts: closeIfTooOld now also closes a review order (not a membership)
  that is unpaid with expires_at in the past, through closeUnpaid. reopenRefusal then treats
  it as expired, so every check runs, and its "lapsed" branch is gone. This replaces the
  "Not covered on purpose" note under #1306 above. No new visitor-facing sentence.
- Tests: commerce.included-review.test.ts (moved price on an unpaid order past its time, by
  card and by PayPal). commerce.existing-order.test.ts mocks lib/commerce/reconcile, since
  that order is now closed before the limit check; its expectations are unchanged.

2, fixed
- lib/commerce/maintenance.ts, alertDueOrders: "near" is the smaller of 24 hours and half
  the time from paid_at to due_at (24 hours when paid_at is empty). Query and wording
  unchanged.
- Test: maintenance.test.ts, a 1 day order.

Checks: vitest app/actions/commerce* and lib/commerce/maintenance.test.ts, 109 of 109.
eslint clean on the 5 files. tsc has 2 errors in other builders' files:
lib/league-power-pulse.test.ts and lib/relays/load.ts.
