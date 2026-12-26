VERDICT: safe once findings 1 and 2 are fixed. No blocker, no high. 1 medium, 5 low. No path to a second charge was found.

Method: code trace of the whole batch, its callers, the webhook, the cron and the account deletion. npx vitest run lib/membership lib/account-deletion app/admin/orders: 52 files, 1200 passed. eslint lib/membership: clean. No type check was run. Nothing was run against Stripe or the database, and the scenarios below were traced, not reproduced.


THE SIX FIXES FROM THE FIRST REVIEW

1. Failed event insert still emails once: done for the "monthly still renews" alert. If that one email also fails, the alert is lost. See finding 3.
2. Events under 10 minutes old are skipped: done.
3. A retried alert is checked again: done for both kinds, except a code alert whose account is gone. See finding 5.
4. The other Stripe mode is skipped and left owed: done, for orders and for the unrecognized renewal event. An order with no stored mode, such as PayPal, is still sent, which is right.
5. The event is written before sending: done. While updates fail, nothing is sent. The hourly step records a failed mark. alertOncePerOrder logs it, so the fulfillment steps do not fail.
6. A removed account id is never restored: done. The write matches only while the id is there, then starts again from fresh data. The recursion ends, because the second pass has no id or has the id that matches.


FINDINGS

1. MEDIUM. lib/membership/stripe.ts:450-454, with lib/membership/renewals.ts:885-917. A member who canceled can still be charged, and nobody is told.
Scenario: a renewal date passes and Stripe drafts the invoice, which it charges about an hour later. The member cancels in that hour. The DELETE works at Stripe but answers 500 (or times out). endSubscription returns "unconfirmed" before stopInvoices, and cancelRenewal writes no failed cancel. The deleted event marks the row canceled, so the page shows it canceled and the member stops. handleDeleted does not look at invoices. The comment on stopInvoices says Stripe does not promise to leave a draft uncollected. If it is collected, the payment is recorded and access is given, but stillRuns is false, so strayRenewal sends no alert.
The gap was there before for timeouts, and a 500 also skipped stopInvoices. This batch makes it easier to miss: the page used to say "try again" and now says to reload. Upgrades and refunds are safe, because they note the failed cancel and the hourly run then stops the invoices.
Fix: export stopInvoices from stripe.ts. In handleDeleted, after the row is written, when the row read at the start was not canceled and had a cancel_reason, call stopInvoices(sub.id). When it returns false, call noteCancelFailed with the row's user id, id, origin order id and that reason. The hourly run then finishes it. A row with no cancel_reason is left alone, so monthly's last short month before a season is still collected.
Test: DELETE answers 500, a draft invoice exists, the deleted event arrives: auto_advance is set to false once. A second one: the invoice call fails, and one subscription_cancel_failed event is written.

2. LOW, but new with this batch for 5xx. lib/membership/stripe.ts:448-452, with lib/membership/chargeback-hold.ts (liftHold) and renewals.ts:579 (syncPaidRenewal). A leftover cancel reason can keep a renewal off after a chargeback is won.
Scenario: the hourly run ends a renewal after its grace days, Stripe answers 500 and did nothing, and the row keeps cancel_reason "payment_failed". The member's new card is then charged and the row is active again, but nothing clears the reason. Later a chargeback opens and holds the renewal, and the member wins. liftHold sees a reason other than "admin", takes it that another path is ending the renewal, removes the hold and returns. Stripe stays set to stop, with no event and no email, and the membership ends. The same happens with "customer" after a cancel at once that got a 500. Before this batch a 500 put the old reason back.
Fix: in syncPaidRenewal, when `fresh` is true and row.cancel_reason is "customer" or "payment_failed", add cancel_reason: null to both updateLive calls. Do not clear "upgrade", "refund", "plan_change" or "admin": those cancels can still be owed.
Test: an active row with "payment_failed" is paid, and the reason is null; one with "upgrade" keeps it.

3. LOW. lib/membership/renewal-start.ts:58-62 and renewals.ts:314-330. Two alerts are still lost when the event insert and the email both fail.
Scenario A: the insert fails and the email provider is down. reportLeftRenewal ignores the false answer, the renewal step counts as done, and monthly keeps charging with nobody told.
Fix A: `if (!(await notifyMembershipAdmin(null, notice))) throw new Error("The admin was not told about a monthly renewal that still runs.");` The step then fails, its event is written, and the hourly run repeats it.
Scenario B: the same for a charge with no record. The webhook answers 200 and the event is closed. If the insert failed and findAlert then throws, no email is even tried.
Fix B: use recordMembershipEvent in unrecognizedRenewal and throw when it returns false. The webhook then answers 500 and Stripe sends the event again. When the insert was in fact saved, the next delivery finds it and the hourly run sends the email.

4. LOW. lib/membership/admin-alerts.ts:87-99. Two maintenance runs at once can each send the same alert.
Scenario: the cron is started by hand while the scheduled run is on this step. Both read the event as owed. Run A sends and marks it true. Run B then writes false over that and sends too. If B's email fails, the event is owed again and a third goes out. `claimed` is not a claim, because the write matches whatever is stored. It ends after one good run, so it is not a loop.
Fix: in sendAlert, make the first write match only while the event is still owed (.eq("data->>adminEmailed", "false")), and return false when no row matches. Keep the userId rule. This does not stop two sends in the very same seconds. That is one extra email and is acceptable.

5. LOW. lib/membership/maintenance.ts:1300-1317. The admin can be asked to make a code for an account that is gone.
Scenario: a code alert is still owed when the account is deleted. The order stays "paid" with user_id null, and if its period went with the account there is no revoked_at to see. The email says a paid member is owed a code and to create one for them.
Fix: move `if (!order.data.user_id) return close();` above the kind check, so it covers both kinds.
Test: a code alert on a paid order with user_id null is closed and no email is sent.

6. LOW. lib/account-deletion/delete-account.ts:588-601, not part of this batch but now affected by it. The deletion writes back the whole data object it read.
Scenario: it reads the event while adminEmailed is false, the hourly run sends and marks it true, and the deletion then writes false back. One extra email follows.
Fix: none needed now. If that file is opened again, match the update on data->>adminEmailed as read, and read again when no row matches.


CHECKED AND SOUND

- Double charge: no new charge call. Set up looks for the subscription at Stripe first and keeps its idempotency key. Paying a declined renewal keeps one key per invoice and card. Plan changes send the next charge date with no proration.
- Access without a charge: a credit conflict kept past 30 days goes through the same paid check and the same database grant. A refunded order is left out by the read.
- Upgrade after a 5xx: the new renewal is not made until the old one is confirmed gone.
- Chargeback hold after a 5xx: the stop stays owed and is tried again.
- A webhook delivered twice: the second one finds the event and sends nothing.
- Cron: behind verifyCronRequest. No row starts after 90 seconds of 180, and each email is capped at 10 seconds. The new step runs after everything that decides charges or access.
- The 20 slots rotate, so test mode alerts that stay owed cannot hold them all.
- Personal data: order number, amount, Stripe ids and an account id. No name, address or card data.

STILL OPEN BY DIRECTION: the order page warning for #43 and the 30 day limit, as the first review says.
