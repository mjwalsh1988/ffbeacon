VERDICT: safe once finding 1 is fixed. No blocker, no high. 1 medium, 6 low. Issue #43 stays open until the order page warning (last section but two) is built.

Method: code trace of every caller, read-only database checks, targeted tests. Nothing was run against Stripe. lib/membership, lib/account-deletion, app/admin/orders and membership-manage: 52 files, 1277 passed. eslint lib/membership: clean. tsc: 9 errors, all in lib/manager-pulse tests (another builder), none in this batch. The live membership_events table has 0 rows, so no old alert can be sent again at release.


#268, 5xx reads as unconfirmed: correct, no money finding

What each path does after a 5xx, and who resolves it:
- Upgrade or replacement (replaceEarlierRenewal): the new renewal is not created, a failed cancel is noted, and the hourly run deletes the old one again. If Stripe had ended it, the repeat gets a 404, which counts as ended. The two renewals never run side by side.
- Refund and lost chargeback: a failed cancel is noted and retried hourly.
- End of grace days and an "unpaid" subscription: thrown, and tried again by the hourly run or the webhook.
- Chargeback hold: the stop is still owed (mark set, no request date) and is retried hourly. One change: held monthly with a season stop date used to be ended for good on a 5xx. It is now retried, which is better.
- Member or admin turns a renewal off or on, changes plan or keeps plan: the page says it could not confirm, and Stripe's event corrects the row if the change happened. Nothing retries it if it did not, which is right, because the person is told to look. Repeating it is safe: the next charge date is always sent as a trial end with no proration.
- First set up (POST /subscriptions) and paying a declined renewal were not changed. Both keep their idempotency keys, and set up looks for an existing subscription at Stripe first. So no second charge and no charge without a grant comes from this change.
- 4xx answers still read as refused, 429 and 409 included.
Accepted by the brief: if Stripe did nothing, the new cancel reason stays on a running row, as after a timeout.


Findings

1. MEDIUM. lib/membership/admin-alerts.ts:88-95, used by renewal-start.ts:46. An alert can now be lost where it was sent before.
Scenario: a season pass is paid for by PayPal while a newer monthly renewal runs. The event insert fails (insertMembershipEvent logs and swallows it). alertOncePerOrder then finds nothing and returns normally. The renewal step counts as done, and the order has its period and no renewal of its own, so missingFrom never returns it. The owner is never told, and monthly keeps charging beside the pass. The old code sent the email even when the insert failed. The comment "the next run starts again" is true for the credit alerts and the review code, but not for this one.
Fix: make alertOncePerOrder return Promise<boolean>, false when the event could not be found after the insert. In reportLeftRenewal, on false, send leftRenewalNotice directly with notifyMembershipAdmin(null, ...) (dynamic import, as sendAlert does), the way renewals.ts:327 does. Add a test: failNext insert, one email sent. Keep the existing "sends nothing" test for the helper.

2. LOW. lib/membership/maintenance.ts:1261-1270. The step can send a duplicate beside a webhook that is still working.
Scenario: the webhook writes the unrecognized renewal event at minute 40 and sends its email in after(). The hourly step reads the same row, still false, and sends too. There is no claim. The result is one extra email, not a loop.
Fix: add .lte("created_at", new Date(now.getTime() - SETTLE_MS).toISOString()) to the read. Two first writes at the same moment can also leave two rows, because no unique index covers these kinds. That costs one extra email, and is acceptable.

3. LOW. lib/membership/maintenance.ts:1289-1304. A retried alert can be out of date.
Scenario: the first email failed. Before the next run the owner removes the access, or an upgrade replaces it. The order is still "paid", so the email says a code is owed and that the hourly check will make it. The hourly check never does that for a revoked period. In the same way, the monthly alert is sent after monthly was already turned off.
Fix: for code_not_issued, read membership_periods.revoked_at by order_id and close the alert with null when it is set. For smaller_renewal_left, close it when the account has no live monthly renewal, or it is set to stop and not held. Throw on failed reads.

4. LOW. lib/membership/maintenance.ts:1259. The step ignores Stripe mode, against the rule in the file header (line 32).
Scenario: a test purchase leaves an owed alert in the shared database, and the live cron emails the owner about it as if it were real.
Fix: select livemode on the order and return when !ofThisMode(order). Store livemode (event.livemode) in the unrecognized event's data and check it too.

5. LOW. lib/membership/admin-alerts.ts:55-60. A sent email whose mark cannot be saved is sent again each hour until the write works.
It is at most one per alert per hour, and only while updates fail but reads work. The failure is logged and the cron run still reports success.
Fix: have markAlert throw on error. The hourly step then records the failure. The callers in grants.ts and perk-codes.ts already catch it, the webhook's follow up runs after the answer, and reportLeftRenewal needs its own catch so a saved email does not fail the renewal step.

6. LOW, privacy. lib/membership/admin-alerts.ts:58. The mark writes back the whole data object read before the email (up to 10 seconds earlier).
Scenario: an account deletion strips userId from an unrecognized renewal event in that window, and the mark puts it back. The deletion has already finished, so the id stays.
Fix: when event.data.userId is a string, add .eq("data->>userId", that id) to the update. When no row matches, read the row again and set only adminEmailed on the fresh data.

7. LOW. lib/membership/grants.ts:343 and 382, perk-codes.ts:102. These emails are sent inside the fulfillment step, which runs before missed renewals, grace end and cancel retries.
Scenario: the email provider hangs. Each owed credit alert costs up to 10 seconds, with up to 10 orders a run, and the 90 second budget can go before cancel retries start. It needs many conflicts at once; reportSeasonHeld already works this way.
Fix: none needed now. If it is ever seen, move the retries of the two credit alerts into the admin alerts step.


Checked and sound for #269
- Cron: /api/cron/order-maintenance, hourly at minute 40, behind verifyCronRequest (CRON_SECRET). It stops starting rows at 90 seconds of a 180 second limit. The step is capped at 20, rotates through a longer list, and comes after everything that decides access or charges.
- A day without email: the alert stays owed with no age limit and is sent later. A missing email key also leaves it owed.
- Only an explicit false is owed. Older events are never sent.
- An owed credit conflict is kept past 30 days, and one row marked sent is enough to drop the order, so duplicate rows do not hold a slot.
- Webhook answer unchanged. The email still goes in the follow up.
- Email content: order number, amount, Stripe subscription and invoice ids, account id. The same as before. No name, address or card data.
- "refunded" means a full refund (a partial one stays "paid"), so closing on "not paid" is right.


ORDER PAGE CHANGE for the builder who holds app/admin/orders
The report's proposal has the right idea but is not enough as written. Two gaps: it keeps warning after the access was removed or replaced, when no code is owed; and a code made by hand has no source_order_id, so the warning would never go away and must say so.
In membership-order-reads.ts, loadMembershipNotices:
1. Add CODE_NOT_ISSUED_KIND (import from @/lib/membership/admin-alerts) to the warnings .in("kind", [...]) list.
2. const codeMissing = all.some((n) => n.kind === CODE_NOT_ISSUED_KIND), and always filter that kind out of `recorded`, as is done for INSIDE_SEASON.
3. When codeMissing && paid && order.user_id !== null && period && !period.revoked_at: read coupons .select("id").eq("source_order_id", order.id).maybeSingle(), and throw on error. If there is no row, call state("code_missing", "This order includes a team review code that was not made", "The review product is missing or switched off. Switch it back on, and the hourly check makes the code if the payment was in the last 30 days. After that, create a code for this member under Orders, Coupons. If you have already done that, nothing more is needed.")
4. Tests: shown with no code; hidden with a code, after a refund, after the access was revoked; a failed coupon read throws. If the owner lifts the 30 day limit, change the two sentences about it, here and in codeNotIssuedNotice.


OWNER DECISION, in plain words
What happens now: some plans include a free team review code. If the review product is switched off when a member pays, no code is made and you now get an email. If you switch the product back on within 30 days of the payment, the site makes the code and emails the member. After 30 days it stops trying, and you would have to make the code by hand. A code's life is counted from the payment date (or the opening day, if later).
Choices:
- Keep the 30 days. Nothing more to build. A member can miss out if you overlook the email.
- Keep trying with no limit, and for a code made more than 30 days late, count its life from the day it is made. Members whose access was refunded or taken away still get nothing.
My pick: the second. The member paid for the review, and it should not depend on anyone remembering. Codes made on time keep your present rule. The builder picked the first, which is also safe.


The 18 failing tests
Not reproduced. npx vitest run app/api on the present tree: 42 files, 512 tests, all pass. This batch therefore causes no failure there. The builder named only app/api/on-the-clock/leagues/route.test.ts; that test and its route are both being changed by another builder, so a half-finished edit is the likely cause. The other four files were never named, so their cause cannot be known.


Stripe test mode cases before release
A real 5xx cannot be ordered from Stripe, so put a local stub in front of the one call for cases 1 to 4.
1. Turn a renewal off, Stripe does it but the stub answers 500: page says it could not confirm; after the event the row shows off.
2. The same with nothing done at Stripe: page says it could not confirm; the renewal still shows on after a reload; a second try works.
3. Upgrade monthly to yearly with a 500 on the old renewal's DELETE, once done and once not: one renewal left at Stripe after the hourly run, reason "upgrade", no membership ended email, one charge.
4. Move down a plan with a 500 that was done: the row follows the event, the old price is kept for undo, nothing is charged.
5. Test clock past a renewal date with the local row removed: one unrecognized email. Send the event again: no second email.
6. Case 5 with a wrong email key: event stays owed; restore the key and run the cron: one email, then none on the next run.
7. Buy a season pass by PayPal, start monthly, then confirm the PayPal payment: one alert, monthly left running.
8. Yearly purchase with the review product off: access and renewal are set up, one admin email. Switch it on and run the cron: one code, one member email, order page warning gone.
9. Upgrade credited from a payment with an open chargeback, then lose it: one waiting email, one no-access email, no access given.
10. End of grace days with a 500 on the DELETE: retried on the next run, and one membership ended email.


Noticed, not part of this batch
- renewals.ts strayRenewal (a renewal that should have stopped was charged) still sends its email once and ignores the result. It is the same fault as #269, on a path where a card is being charged. Worth a follow up.
