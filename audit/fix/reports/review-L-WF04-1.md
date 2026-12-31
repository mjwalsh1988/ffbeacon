Review L-WF04-1: orders webhook (refunds, chargebacks, double payments, cut-off deliveries)

VERDICT: pass with one low finding. Money ends in the right state in every event order traced.
The finding is a rare double timeline row and double email. It is not a money error.

FINDINGS

1. Low. lib/commerce/cut-off-delivery.ts:25-29, 54-75, 81-141; app/api/orders/webhook/route.ts:182-183.
"dead" is worked out from this event's own ledger row only. The work that looks missing can
belong to another caller that is still running: a different event, the order page check or the
hourly job.

Failure case A, refund:
- T0: charge.refunded arrives before the payment and is answered 500. Its ledger row stays open.
- T0 + 1 hour: Stripe retries checkout.session.completed and charge.refunded at about the same
  time (the outage #1310 describes).
- The payment delivery wins markPaidIfWon, asks Stripe, and recordRefund saves refunded_cents.
  Its "refunded" row comes just after, and its E8 email runs later in after(). For a partial
  refund the receipt and the owner's notice go out before E8.
- In that gap the refund delivery reads the order. The step is 0, its own row is an hour old, so
  it is "dead". It finds no E8 (or no row) and sends or writes it. The payment delivery then does
  the same. The customer gets two refund emails, and can see two refund rows.

Failure case B, payment:
- checkout.session.completed fails at T0 for any reason. An hour later its retry overlaps the
  order page check, which has just won the paid transition.
- The retry is "dead", sees no "paid" row or receipt_email_attempts 0, and writes a second
  "Payment received" row or sends the owner a second paid notice. The gap now includes the
  refund read at Stripe (up to 10 seconds) and the membership steps.

The build report and the file comment admit only two late deliveries of the same event.

Fix: also require the order itself to have been quiet for the same 300 seconds. orders.updated_at
is kept by the orders_set_updated_at trigger (0345), so every money write moves it. Where the
state is "dead" and order.updated_at is under 300 seconds old, treat it as "recent": answer 500
and Stripe comes back. Take updated_at from the row read before this delivery's own writes. The
Order type does not declare the column, so add it there. Do the same for the duplicate_payment
row. Add a test for case A: a refund event with an old open ledger row, on an order saved seconds
ago, with no E8 yet, gets 500 and queues nothing.

#1312: THE OWNER'S DECISION
- The question: when a customer has paid twice and disputes the SECOND payment with their bank,
  should the site email the owner and keep the "paid twice" flag up until they settle it, or
  clear the flag by itself and say nothing, as before?
- Built: it emails when the chargeback opens and when it closes, keeps the flag up even when the
  chargeback is lost, and changes nothing about the order, its money or the member's access. The
  flag clears on a full refund of that payment or when the owner presses Mark duplicate refunded.
- It is the safe default. The worst result is one extra button press. The old behavior could hide
  a chargeback until its evidence deadline had passed. The owner marked the issue APPROVE with no
  note, so it does not block the wave. Tell the owner in the wave report.

CONFIRMED FROM THE CODE
- The signature is checked on the raw body before the parse, the ledger or any read. It fails
  closed with no secret.
- Order of events:
  - Refund then payment: 500, then the payment records the refund, then the refund retry adds 0.
  - Chargeback then payment: 500 until the payment is on the order, then opened normally.
  - The same event twice: stopped by the ledger once finished.
  - Two deliveries at once: one wins the paid RPC. recordRefund is conditional on refunded_cents,
    so the loser gets an error and retries, then finds nothing to add.
- #1310:
  - The 500 needs our product tag, a real order id, an existing order that is unpaid or expired,
    and no recorded wrong amount. A canceled, wrong-amount, unknown or foreign payment answers 200.
    Once the payment is recorded the retry finds it. If it never is, Stripe stops after three days.
  - The refund check lists refunds by the PaymentIntent id, which is the right object. It leaves
    out failed and canceled refunds. A failed read throws and is never read as "no refunds". The
    payment stays recorded, its emails go out once, and the retry asks again.
  - A full refund found this way gives no membership access: fulfillMembershipOrder needs "paid".
  - Renewals keep the same check through the shared file, and are not asked twice.
- #1313:
  - chargeback_cents is the applied amount after the cap, in the same conditional update as
    refunded_cents and counted_disputes. Traced on 44.99: chargeback 5.00 then refund 39.99, the
    reverse, a repeat of each, a capped chargeback, and an admin refund typed first. All total
    44.99 at most and none is counted twice.
  - It adds one number to metadata, no Stripe object. orders.metadata is not granted to
    customers (0353).
- #1311: a first delivery never runs the repair. A slow first attempt of the same event gets 500
  for 300 seconds, so it cannot be doubled. received_at exists (0351, default now()).
  maxDuration = 300 is already used by other routes and pages here.
- #1609: one internal note per refund id, one owner email, the order unchanged. Only the refund
  id, payment id, amount and reason are stored.
- Every new note and dispute row is internal. The two repaired rows, "Payment received" and
  "Refunded", are the ones customers already see.
- Fit with the other builders' edits in orders.ts, notify.ts, order-emails.ts and renewals.ts: no
  conflict found.
- Changed tests follow the changed behavior and none was weakened. No guard test was touched.

KNOWN LIMITS, NO FIX ASKED
- The 500 covers an unpaid or expired order, as the brief says. A chargeback that arrives before
  its payment is still dropped when the order is already paid: a second payment not yet recorded,
  or a card order the admin confirmed by hand. Refunds of a hand-confirmed order are caught later.
- markPaidIfWon writes the whole metadata column just after the paid RPC. A lost chargeback
  recorded between those two writes would lose its counted id and cents. That gap is milliseconds
  and was there before for the id.

CHECKS RUN
- vitest on app/api/orders/webhook, lib/commerce, lib/membership/renewals.test.ts and
  lib/email/order-emails.test.ts: 34 files, 593 tests pass.
- tsc --noEmit: clean.

NOT CHECKED
- Nothing was run against real Stripe. The refund.failed event name was not looked up again.
- The live endpoint needs refund.failed switched on (the DASHBOARD STEP in the build report).
