Review: L1-ORDERS-CHECKOUT (#510, #1306, #1307, #1308, #1309, #1383)

Verdict: sound, with two low findings to fix. No high or medium findings. 0439 is safe to
apply before or after the deploy.

Findings

1. Low. app/actions/commerce.ts, reopenRefusal (the line "if (lapsed) return null;") and
   closeIfTooOld. #1306 is not met for an unpaid card order whose time has passed but which
   is not marked expired yet. It returns before the store, room, product, code and price
   checks.
   Failure case: a customer places a $10 card order and leaves the page. The payment page
   times out, the price goes to $15, and Stripe's expired event is late or lost (or no
   session was ever stored, because the first create failed). Until the job at minute 40
   closes the order, "Open the payment page" or the PayPal switch still takes $10, and the
   press gives the order a fresh page or a new PayPal window. The same order is also what
   createOrderAction sends a new purchase to, so the customer is led back to the old price.
   In normal running Stripe's event closes the order within moments, so this is rare. It is
   limited to the order's first 24 hours.
   Fix: in closeIfTooOld, also close a review order (not a membership) that is unpaid with
   expires_at in the past, through the existing closeUnpaid. It then reaches reopenRefusal
   as "expired", its code is released, and every check runs with no special case. The
   "lapsed" branch can go. Session handling is already safe: closeUnpaid records a paid
   session and stops on one still settling. Add a test for card and for PayPal with an
   unpaid order past its time and a moved price. The existing test "refuses to reopen an
   unpaid one past its time at three" must still pass.

2. Low. lib/commerce/maintenance.ts, alertDueOrders. The near alert is a fixed 24 hours, and
   the live trade review product has a 1 day turnaround (products.turnaround_days = 1,
   read-only query 2026-12-30). due_at is paid_at plus one day, so every trade review is
   "near" as soon as it is paid.
   Failure case: a trade review paid at 1:35 PM gets "due in less than a day" at 1:40 PM,
   minutes after the paid notice, and then nothing until it is late. The owner gets no
   useful warning on that product.
   Fix: near means the smaller of 24 hours and half the time between paid_at and due_at (12
   hours for a 1 day order, 24 hours for the 2 and 3 day ones). Keep the query as it is and
   skip in the loop an order that is neither late nor inside its own window. Both columns
   are already read by select("*"). Change the subject and the DUE_SOON_NOTE wording only if
   the window makes them untrue; "less than a day" stays true. Add a test with a 1 day order.

Confirmed from the code
- #510: one shared sentence, true for reviews and memberships. No other code matches on it.
- #1306, expired orders: today's product price and the re-resolved discount are compared
  with the stored figures, for card and for PayPal or Venmo. A move up or down is refused.
  The message names the place to start a new order. Nothing comes from the form.
  createOrderAction still compares expectedCents and never uses it.
- #1307: the code is dropped after the alert is shown, the note is in a live region outside
  the disclosure on both forms, "applied" text goes with the code, the next try posts the
  full price.
- #1308, index: only customer orders that are unpaid or awaiting confirmation. Expired,
  canceled, paid, delivered and refunded orders are outside it, so a later order for the
  same thing is allowed. A different product for the same team is allowed. Admin orders are
  outside it. Team keys are absent from trade contexts and the other way round, and
  membership contexts have neither. A deleted account's null user_id never clashes.
- #1308, code: findOpenDuplicate uses the same status, product and subject keys as the index
  and does not filter on expires_at, so a refused insert always finds the order that blocked
  it. A refused reopen closes its new Stripe session before the redirect. The pay panel
  follows the redirect. The membership path is unchanged.
- 0439 release order: code first works with no index; index first makes the old code show
  "We could not place the order" on a clash and nothing worse. Live rows today: 2 orders,
  neither open, so the build cannot fail. No table or policy change.
- #1309: the cancel requires the same attempt number and no reported payment. The refusal
  message already existed.
- #1383: the marker is an internal note written before the send, and each title is sent at
  most once for an order. A failed marker sends nothing and later steps still run. A failed
  email leaves an internal note. "note" is allowed by the live kind check. Full refunds set
  the work to canceled, so they get no alert. Memberships have no due date. Times go through
  formatEastern.

Checks
- vitest on the commerce actions, lib/commerce, components/commerce, lib/email and the
  order-maintenance route: 58 files, 647 tests, all passed.
- tsc: no errors.

Not checked
- The index itself was not built and no real clash was run: SQL that writes is not allowed
  here. No browser pass.
