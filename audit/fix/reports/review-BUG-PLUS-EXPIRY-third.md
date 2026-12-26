# Third review: BUG-PLUS-EXPIRY, second review fixes only

Date: 2026-12-26. Review only: no source file, database row or Stripe object was changed.

Verdict: approve. 0 high, 0 medium, 1 low, plus 1 comment nit. No money problem found.

## Findings

### 1 (low, from this fix). The order page still tells the buyer to reopen an order that can no longer be paid
components/commerce/pay-panel.tsx:163-166, and the timeline line written at lib/commerce/reconcile.ts:193.

An expired card review order says "The last payment page expired. Nothing was charged. You can open a
new one." and the timeline says "The payment page expired. You can open a new one from this page." Past
24 hours neither is true. The pay button and the PayPal and Venmo buttons are still drawn, and each one
only gives the refusal. The builder noted the button but not the two sentences.

Failure case: a buyer places a review on Monday, does not pay, and comes back on Wednesday. The page
says a new payment page can be opened. Pressing any of the three buttons says it cannot.

No money is at risk, and the refusal does say where to start again.

Fix: work out isPastCardDeadline on the server for a card review order and pass it to PayPanel. Past it,
show "This order is more than 24 hours old, so it can no longer be paid. Start a new order from ..." in
place of the sentence and the pay and switch buttons, and keep Cancel. End the timeline title at "The
payment page expired." A membership can still be reopened, so its wording stays.

### 2 (nit). Stale comment
lib/commerce/stripe.ts:219 says "A membership order holds its price for a day at most". It is now every
card order.

## 1. The 24 hour cap

- One rule: cardDeadline in lib/membership/order-age.ts. The membership-only early return was removed.
  There is no second copy.
- Not dodged by time: the clock is the server's. A review's age is created_at, which no code updates.
  Customers have only a select policy on orders, and the action takes only an order id.
- Reopening does not reset it: startStripeCheckout writes the session, status and expires_at, never
  created_at. A review has no quotedAt, and context is not taken from the request.
- Stripe session past the cap: the session's end is clamped to the deadline, but Stripe needs at least
  30 minutes, so a page opened just before 24 hours can be paid until about 24 hours 31 minutes. This is
  the same allowance memberships have. It does not repeat.
- A payment that lands past the cap is honored: the webhook, the read back and the hourly job check the
  amount, and try_mark_order_paid accepts unpaid, awaiting_confirmation and expired. The buyer gets the
  review at the price on the order. Right, since the buyer has been charged.
- Closing an old order asks Stripe first. A paid session is recorded and not refused, a delayed payment
  still settling answers "wait", and an unreadable answer stops everything. So the buyer cannot lose a
  paid order or be charged without the review by this path. The refusal path asks Stripe again for an
  order that was already expired.
- Switching to PayPal or Venmo inside 24 hours still gives the manual window (7 days by default). That is
  the existing rule for those methods. It cannot repeat, because a switched order cannot go back to card.
- A new order made while the old one is still marked unpaid is sent to the old order. Pressing pay there
  closes it, and the hourly job closes it too, so it is not a dead end.
- Inside 24 hours, an unpaid order past its end still reopens with no code check. The cap now bounds it.
- Memberships: same deadline, same quotedAt, same reopen check. No change in behavior.
- Orders with no code: unpaid card review orders are capped too, on purpose and stated in the build
  report. Free, admin-made and manual orders never reach this check.

## 2. The coupon start date

- Unreadable start: refused in the form (bad text, badInput, years out of range) and by the server
  schema, including "" posted by hand. Nothing is saved.
- Empty: null, which starts now.
- End before start: refused in the form on the end field and by the server, with the same sentence.
- Existing coupon: a stored valid start and end go back through the same conversion and save. The live
  table held 0 coupons at the last review.
- Screen reader: each message has role="alert", is tied by aria-describedby with aria-invalid, and focus
  moves to its field. The end field keeps its hint as well. Changing the start clears the end's message.

## 3. Earlier confirmed behavior

End of the Eastern day, the shared expiry check and the untouched date are unchanged, and their tests
pass, including the save twice test.

## Checks run

- npm run typecheck: passes.
- eslint on the nine changed files of this fix: clean.
- vitest on lib/commerce, lib/membership, app/actions, components/admin: 115 files, 1949 tests pass.

## Not checked

- No browser, screen reader or live Stripe check, no full suite and no build.
- The badInput branch has no test for either date. I read it and it is right.
- try_mark_order_paid was read in migration 0345, not in the live database.
