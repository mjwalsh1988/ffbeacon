VERDICT: ship after finding 1 is fixed. No blocker, no high. 1 medium, 4 low. No path makes two codes for one order. The first run after deploy makes 0 codes.

Method: code trace of the diff, its callers, the refund, dispute, admin removal and email paths, and read-only selects on the live database. npx vitest run lib/membership app/admin/orders lib/account-deletion: 52 files, 1233 tests passed. No type check or lint was run. The scenarios below were traced, not reproduced.


FINDINGS

1. MEDIUM. lib/membership/maintenance.ts:553-557 (makeOwedCodes). A failed swap of the earlier codes is never finished, so a member keeps two free reviews.
Scenario: a season member with an unused Basic code upgrades to yearly while the Premium review product is off. The product comes back 60 days later. The new step makes the Premium code, and replaceEarlierCodes fails on one database error. The step throws, so the cron run is marked failed once. No membership event is written. The next run finds a coupon for the order and drops it at line 538 (coded). repairFulfillment does not see it either, because the order is older than 30 days. The Basic and the Premium code both stay on. The comment on issuePerkCodeForOrder says a failed swap is finished by the next run, which is not true here. A run that dies between the insert and the swap has the same result, with no error at all. An order that already has a "The code step failed" event from a failed swap is dropped the same way once it passes 30 days.
Fix: do not drop a coded order whose swap may be unfinished. In makeOwedCodes, let an order through when it is coded, context.includedReview is "premium", context.replacesPeriodIds is not empty, and it has no event of a new kind "code_swap_done". For those, call issuePerkCodeForOrder again (it returns the existing code with created false and repeats the swap, which is safe). When swapError is empty, write one "code_swap_done" event for the order. When it is set, throw as now. Keep sendPerkCodeEmail and count() behind created. The off-sale check (sellable) must not apply to a coded order.
Test: a 60 day old upgrade order whose first swap fails: run 1 makes the code and reports the failure, run 2 switches the earlier code off, run 3 does nothing, and one email is sent in all.

2. LOW. lib/membership/maintenance.ts:548-553. The second read covers the order only, not its access.
Scenario: up to 20 codes are made in a run, each with an email of up to 10 seconds. The admin removes a member's access, or the member's upgrade replaces the period, after the page was read and before that order's turn. The order is still "paid", so a code is made and emailed. After an admin removal nothing switches it off, since finishRefunds looks only at refunded orders. After an upgrade the member holds the old plan's code and the new one.
Fix: beside the order read, read membership_periods (revoked_at) for the order and return unless a row exists with revoked_at null. A small gap between the read and the insert remains and is acceptable. A refund in that gap is already cleaned up, because finishRefunds switches off a live code on a refunded order.
Test: the period is revoked while an earlier order in the same run is being emailed: no code.

3. LOW. lib/membership/perk-codes.ts:101-102. An order skipped for a dispute leaves no record, so the code can be lost after a win.
Scenario: a renewal payment is recorded late by the missed renewals step, and its chargeback is already open. The code step returns null, with no event. The bank decides in the member's favor after 75 days. The order is past the 30 day look-back and has no code_not_issued event and no failed code step, so neither step finds it. The comment there says a won dispute leaves the code owed.
A side effect: while the dispute is open, missingFrom still reports the order as missing its code. Each hour it takes a repair slot, and count() reports it as fulfilled. Orders that never failed go ahead of repeats, so a few of these can delay real repairs.
Fix: before returning for an open dispute, write one event of a new kind such as "code_waiting_dispute" when the order has none, and add that kind to the .in("kind", ...) list and the filter in makeOwedCodes. Do not email the admin. In repairFulfillment, add dispute_status to PAID_ORDER_COLUMNS and make noCode false while it is open or lost.
Test: a code step under an open dispute, the dispute won 75 days later: one code is made.

4. LOW. lib/membership/maintenance.ts:504-516. "Whenever it is found to be owed" depends on an event having been saved.
Scenario: insertMembershipEvent only logs a failed write. If the process dies before the code step, or that write fails, and the hourly repair does not succeed within 30 days, the order has no event and is never found. The builder's report says this openly. It needs two failures, so it is rare, but it is a remaining 30 day limit that the owner said no to.
Fix: find the orders from the orders table in place of the events: page paid orders with context->>kind "membership" and context->>includedReview not null, by paid_at and id, then apply the same coupon, period and dispute checks. This also settles the lost-record half of finding 3. If the event approach is kept, tell the owner about this case.

5. LOW. lib/membership/admin-alerts.ts:146-147. The alert promises a code in a case where the new step refuses.
Scenario: the grant step failed on the same order, so the order has no period, and the review product was off. The admin gives access by hand, which has no order id. After 30 days the new step skips the order, because no period belongs to it. The email told the admin that the hourly check makes the code however long ago they paid, and not to create one by hand, so the member gets none.
Fix: add one line to the notice: "If the order page says this order gave no access, settle that first: the code is made only for an order that gave access."


CHECKED AND SOUND

- Two codes for one order: the live database has the unique index uniq_coupons_source_order on coupons.source_order_id (where not null). Overlapping runs, a run beside the webhook, and a retry after a timeout all end at that index. The loser reads the winner's code and gets created false, so it sends no email. A switched off code still counts as the order's code, and no code path deletes a coupon.
- Refunded, canceled or expired orders: only payment_status "paid" passes, checked twice. Partly refunded orders stay paid and get a code, which matches the terms.
- Disputes: open and lost are refused in the step and again in issuePerkCodeForOrder, on every path. A lost dispute also ends the access.
- Revoked access, including access ended by an upgrade: refused, apart from the timing gap in finding 2.
- Deleted account: user_id is null, so it is refused, and the coupon's locked_user_id goes with the account.
- An order that never included a review: refused by includedReview in the step and in the issue function.
- Other Stripe mode: refused.
- A membership that has simply run out still gets its code. That follows the owner's decision. The locked Game Plan page has a review row, so the email's directions still lead somewhere.
- Email: sent only by the call that made the code. The attempt is recorded, and the review code emails step tries again up to 5 times in the 30 days after the code was made (counted from coupons.created_at, so an old order is covered). A code under 10 minutes old is left alone, so the same run does not send twice. One known gap, older than this change: when the email goes out and its event is not saved, a second copy is sent.
- Expiry: written once to coupons.expires_at from the creation time, or the program start if that is later. The email, the member's page and the order page read that column. The terms, the settings help text and the Beacon Plus page do not say the time is counted from the payment.
- Cost: the events read is paged by 500 in a stable order, orders are read 100 at a time, 20 codes a run, and the step stops at the shared 90 second deadline of a 180 second limit. With no events it is one read. The step runs before the missed renewals and grace steps, and a full batch with slow emails could use much of the time, but the next hour carries on.
- Owner alert: no longer says 30 days. An unsent one closes itself when a code exists, the order is no longer paid, the account is gone or the access was ended. The order page warning goes away once a code exists.


FIRST-RUN COUNT

Orders the new step would act on: 0. The live database has 0 membership orders, 0 membership periods, 0 membership events (so 0 code_not_issued or fulfillment_failed) and 0 included review codes. There is nothing to list. This is right and not a surprise, because no membership has been sold yet. Both review products (team-review-basic and team-review-premium) are switched on.
