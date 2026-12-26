Build report: missed review codes have no 30 day limit (owner decision on #43)

What changed
- lib/membership/maintenance.ts: new hourly step "owed review codes" (cap 20 a run). It finds orders, of any age, with a code_not_issued event or a failed code step, and no code. It makes only the code and emails it; grant and renewal are not run again for an old order.
- Skipped: not paid (refunded, canceled), dispute open or lost, no account, other Stripe mode, access never given or ended, review product off.
- lib/membership/perk-codes.ts: the expiry counts from the day the code is made (or the day the program opens, if later). No code is made while a dispute is open or lost, on any path. Terms already say "after we issue it".
- One code per order still rests on the unique index on coupons.source_order_id.
- An order with no event at all is still only found within 30 days of payment.

Wording changed
- Owner alert: "Switch that product back on. The hourly check then makes the code and emails it to the member, however long ago they paid. The code's time is counted from the day it is made." and "Do not create one by hand, or the member would have two."
- Admin order page warning (app/admin/orders/membership-order-reads.ts): "The review product is missing or switched off. Switch it back on, and the hourly check makes the code, however long ago the payment was. Do not create one by hand, or the member would have two."

A code made by hand before this change is not linked to its order, so the site would still make one. The live event table had no rows at the first review.

DATABASE STEP: none. No live Stripe calls.
Checks: vitest lib/membership, lib/account-deletion, app/admin/orders, lib/legal; eslint and tsc clean for the files changed.

## Review fixes

From review-perk-code-no-limit.md. Each has a test.

1. An upgrade order is revisited until a "code_swap_done" event records that the replaced codes are off.
2. The access is read again just before a code is made.
3. An open dispute writes "code_waiting_dispute" once, with no email, and takes no repair slot.
4. The step now reads paid membership orders themselves, so no saved event is needed and no 30 day limit remains. This replaces the event search described above.
5. The owner alert adds: "If the order page says this order gave no access, settle that first: the code is made only for an order that gave access."

Checks: 53 files, 1253 tests passed; eslint lib/membership clean; tsc no errors in these folders.

## Second review fixes

From review-perk-code-no-limit-second.md. Each has a test.

1. A pass credited to a paid upgrade with a Premium review gets no code of its own (a bought add-on still does). Checked in the scan and in issuePerkCodeForOrder.
2. code_swap_done waits while an unpaid order holds a replaced code.
3. Codes are made page by page, starting on a different page each hour.
4. Under an open chargeback the order page says: "No code is made while this payment has an open chargeback. If the chargeback closes without a loss, the hourly check makes the code. Do not create one by hand, or the member would have two." A lost one shows no promise.

Checks: tests of lib/membership, lib/account-deletion, app/admin/orders, lib/legal pass; eslint and tsc clean for these.
