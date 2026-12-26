VERDICT: ship. No blocker, high or medium. 4 low. Fixes 1 to 5 of the first review are in and work, apart from the rare cases below. The scan would act on 0 orders today.

Method: read the diff, the changed functions in full, and the grant, refund, admin removal, coupon, checkout and email paths they touch, plus read-only selects on the live database. npx vitest run lib/membership app/admin/orders: 51 files, 1187 tests passed. No type check, lint or build was run. The scenarios were traced in code, not reproduced.


FINDINGS

1. LOW. lib/membership/maintenance.ts:574-579 (makeOwedCodes). An earlier order whose pass was credited to an upgrade, but kept running, can still get its own code after the upgrade is marked done.
Scenario: a season pass is running and its Basic code was never made, because the Basic product is off. The member orders a year and pays by PayPal some days later. Before the payment is confirmed the admin gives free access, which moves the year's start later, so the grant keeps the season pass (grants.ts:669). The Premium code is made. The swap finds no Basic code to switch off, and code_swap_done is written. The Basic product is switched back on later. The season order is paid, its access stands and it has no code, so a Basic code is made. The upgrade is done and is never looked at again, so the member has two usable free reviews. In the usual upgrade the pass is ended, so its order is refused and this cannot happen.
Fix: add "id" to the membership_periods select at line 556. Before the page loop, build a set of every context.replacesPeriodIds entry from the orders where swapsCodes(order) is true (all of them are already in memory). An order with no code is not due when its period id is in that set, unless its own context.reviewAddOnCents is above 0, which is the same exception replaceEarlierCodes makes. repairFulfillment can make the same code within 30 days of payment, so the better place for the check is issuePerkCodeForOrder, just before the insert, if one more read there is acceptable.
Test: a paid season order with standing access and no code, whose period is in the replacesPeriodIds of a paid yearly order that is coded and done: no code is made.

2. LOW. lib/membership/maintenance.ts:604-612. The swap is marked done while a replaced code is only held by an unpaid order.
Scenario: a Basic code covers the whole price, so its review order is normally paid at once. If that paid write fails (app/actions/commerce.ts:335-345 goes on to the order page either way), the order stays unpaid and holds the code. The member then upgrades. switchUnusedPerkCodes (perk-codes.ts:259) skips the Basic code because an order holds it, no error is set, and code_swap_done is written. When the unpaid order is canceled, the Basic code is free again and still on, beside the Premium code. It needs a failed write and an upgrade before the cancel, so it is rare.
Fix: have replaceEarlierCodes report the codes it skipped that are held only by "unpaid" or "awaiting_confirmation" orders, return that on IssuedPerkCode (for example swapWaiting: true), and do not write code_swap_done while it is set. It is not a failure, so do not throw.
Test: the earlier code is on an unpaid order in run 1 (no done event), the order is canceled, run 2 switches the code off and writes the event.

3. LOW. lib/membership/maintenance.ts:551. A scan that runs out of time makes no codes at all, and the next run starts from the same place.
Scenario: the scan reads every paid membership order that includes a review, for good, oldest first, 100 at a time. If the shared 90 second deadline arrives during the scan, "return" drops the orders already found to be owed. The next hour scans the same oldest orders first, so orders at the end may never be reached. This needs a very large order count or slow earlier steps: 10,000 orders is about 120 rounds of reads, which should take seconds to tens of seconds (an estimate, not measured). repairFulfillment uses "break" in the same place.
Fix: change "return" to "break" at line 551, so what was found is handled as far as time allows, and start the page loop from a page that changes each hour, for example by building the list of pages and passing it through rotated(pages, 1, now).
Test: a deadline that passes after the first page: the next run starts on another page.

4. LOW. app/admin/orders/membership-order-reads.ts:211-223. The order page promises a code while a chargeback is open.
Scenario: an order has a code_not_issued event, then its payment is charged back. The page still says to switch the product on and that the hourly check makes the code. With the dispute open the check does not make one, and nothing on the page says why. The new code_waiting_dispute record is not read by this page, so the admin does not see it there either.
Fix: in the code_missing note, when order.dispute_status is "open", use: "No code is made while this payment has an open chargeback. If the chargeback closes without a loss, the hourly check makes the code. Do not create one by hand, or the member would have two." Also show it when the order has only a code_waiting_dispute event and no code.
Test: an open dispute with a code_not_issued event shows the new words.


THE FIX PASS, POINT BY POINT

1. Swap retry: sound, apart from findings 1 and 2. A coded upgrade order is revisited until code_swap_done exists, and the off-sale check does not apply to it. A run that dies after the insert is picked up. If the done event fails to save, the swap is repeated, which changes nothing. A code any redeeming order holds is skipped. The new code cannot be switched off, because only the orders behind the replaced periods are looked at. A bought add-on review stays. Restoring codes happens only after a full refund or a lost dispute, and neither order passes mayHaveCode, so the retry does not normally undo it. Ordinary upgrades get one visit and one event.

2. Access is read again after the order and just before the code is made. The small gap that remains was accepted in the first review.

3. Dispute: an open one is recorded once, through issuePerkCodeForOrder, and noCode is false for it, so it alone takes no repair slot. A won dispute passes the scan at any age. A lost one is refused in the scan, in the second read and in the issue function.

4. Scan:
- Paging: orders are read 500 at a time by paid_at then id, which is a stable unique order. A row that moves during the read is found the next hour. The coupon and period reads are for 100 orders each, and each has a unique index on its order column, so they cannot pass 1,000 rows. The events read is paged by id.
- Never included a review: refused in the query and again in issuePerkCodeForOrder.
- Refunded, canceled or expired: refused, since only "paid" passes, checked twice. A partly refunded order stays paid and gets its code, as the terms say.
- Revoked or never granted: refused. Deleted account: refused, user_id is null. Other Stripe mode: refused.
- Second code: uniq_coupons_source_order is a unique index on coupons.source_order_id in the live database. A run that loses the race reads the winner's code and gets created false.
- Time: 20 orders a run, inside the 90 second deadline of a 180 second limit. See finding 3 for growth.

5. Alert wording: true, including the new line about an order that gave no access. The one exception is an open chargeback (finding 4 has the page version). The unsent alert still closes itself once a code exists or the access is ended.

Told once: only the call that made the code sends the email. The email retry step leaves a code under 10 minutes old alone and skips an order with a sent record. The first review's known gap remains: an email that went out but whose record was not saved is sent a second time.

Expiry: written once from the day the code is made, or the program start if later. The email, the member's page and the order page read the stored date. The terms and the settings help text say "after we issue it" and "after it is issued". The Beacon Plus page gives the number of months and does not say they run from the payment.


WHAT THE SCAN WOULD ACT ON TODAY

0 orders. The live database has 2 orders in all, and neither is a membership: FFB-100001 (trade review, canceled) and FFB-100002 (team review, paid). There are 0 membership orders, 0 periods, 0 membership events and 0 included review codes, so there are no test orders to list. Both review products are on.
