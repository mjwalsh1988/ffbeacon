Build report: M-Z03-3-1 (#269, #43, #268)

#268 Stripe server fault: built
- lib/membership/stripe.ts, isUnanswered: "stripe 500" to "stripe 599" now counts as unanswered, like no answer. It reaches end now, turn off, resume, change plan and keep plan.
- Chargeback hold (chargeback-hold.ts) throws on any result that is not ok, so it retries the same as before.
- Behavior to know: after a 5xx on an end, the new cancel reason stays on the row, as it already did for a timeout.
- Two existing tests used a 500 to mean "Stripe refuses". They now use 400 (stripe.test.ts, renewals.test.ts). 5xx tests added.

#269 alerts tried again: built
- New lib/membership/admin-alerts.ts: the event is written with adminEmailed false and set true once an email goes out. Only an explicit false is owed, so older events are never emailed again.
- grants.ts, both upgrade credit alerts: resent when the hourly run visits the order again (the reportSeasonHeld pattern). reportSeasonHeld is unchanged.
- maintenance.ts, waitingOnChargeback: a credit conflict whose email is still owed stays in the hourly check past the 30 day look-back. Without this, one that appeared after a long chargeback got a single run.
- renewals.ts (charge with no record) and renewal-start.ts (monthly still renewing): the event records the email. The webhook answer is unchanged; the send is still a follow up.
- maintenance.ts, new step "admin alerts" (cap 20 a run): resends owed alerts for code_not_issued, smaller_renewal_left and renewal_unrecognized. One for a refunded order, or a code that now exists, is closed without an email (adminEmailed null). New result field adminAlerts.
- test-db.ts: "->>" now answers text for a boolean or number, as Postgres does.
- analytics-load.ts not changed; the proposed fix did not need it.

#43 missed review code: built, except the order page warning
- perk-codes.ts: code_not_issued is written once per order (before, on every rerun) and the admin is emailed, retried until sent. A failure here never fails the code step.
- Older code_not_issued events are not emailed. An order that had one before this change gets no new alert.

SKIPPED: order page warning (app/admin/orders belongs to another builder). Change needed in app/admin/orders/membership-order-reads.ts, loadMembershipNotices:
1. Add "code_not_issued" to the .in("kind", [...]) warnings list.
2. If any warning has that kind, read coupons .select("code").eq("source_order_id", order.id).maybeSingle() (throw on error), and drop the kind from `recorded` when a code exists or order.payment_status is not "paid".
Without it, the email is the only notice.

NOT DONE, owner decision: the 30 day limit on making a missed code is unchanged. Lifting it needs a rule for the expiry, which counts from the payment date. Choices: keep 30 days and make late codes by hand (my pick, now that you are emailed), or keep trying with no limit and count expiry from the day the code is made.

New visitor-facing sentences: none. New admin email text:
- Subject: "A paid member is owed a review code"
- "Order {number} is paid and includes a free team review, but no code was made. The review product "{slug}" is missing or switched off."
- "Switch that product back on. The hourly check then makes the code and emails it to the member, if the payment was in the last 30 days."
- "After 30 days the code is not made automatically, so create one for the member in admin."
The other four alert emails keep their words.

DATABASE STEP: none.

Checks
- vitest lib/membership, lib/account-deletion, app/admin/orders: 51 files, 1182 passed.
- eslint lib/membership: clean.
- tsc: no errors in lib/membership or app/admin. Errors seen elsewhere during the run, in other builders' files: app/login/login-form.tsx, lib/faab/multi-league.test.ts.
- A wider run that included app/api had failures; the one file name matched was app/api/on-the-clock/leagues/route.test.ts, not part of this batch.

Noticed, not fixed
- renewals.ts strayRenewal (a second subscription charging) still emails once and never retries.
- The charge with no record still shows only in the latest 50 events in admin analytics.

## Review fixes

From review-M-Z03-3-1.md. Each has a test.

1. A failed event insert no longer loses the "monthly still renews" alert: alertOncePerOrder returns false and renewal-start.ts emails it directly.
2. The hourly step skips events under 10 minutes old (SETTLE_MS).
3. Before a retry: a code alert is closed when the access was revoked; the monthly alert is closed unless a monthly renewal is live and can still charge (off or set to stop counts as stopped, unless held for a chargeback).
4. Test mode: orders of the other mode are skipped; the unrecognized renewal event now stores livemode and is checked. They stay owed.
5. sendAlert writes the event before sending and sends nothing if that fails. A failed mark after a send throws; the hourly run records it.
6. The mark never restores a userId removed by an account deletion (matched update, else reread).
7. No change.

Order page warning and the 30 day limit: not changed, as directed.

Checks: vitest lib/membership, lib/account-deletion, app/admin/orders all pass; eslint lib/membership clean; tsc no errors in these folders.

## Second review fixes

From review-M-Z03-3-1-second.md. Each has a test.

1. A cancel with no answer or a 5xx now re-reads the subscription: canceled or gone counts as ended, so the draft invoice is stopped at once. The deleted webhook also stops the invoices of a cancel that had our reason, and on failure notes it for the hourly retry and emails the owner. When the re-read fails on a member or admin cancel, it is noted for the hourly retry and the owner is emailed.
2. A paid renewal clears a leftover "customer" or "payment_failed" cancel reason. Other reasons are kept.
3. Monthly still renews: when both the insert and the email fail, the renewal step fails and runs again. Charge with no record: a failed insert makes the webhook fail so Stripe resends.
4. The first write before sending matches only an owed event, so a second run sends nothing. Two runs in the same seconds can still send twice.
5. A deleted account closes any alert without an email.
6. No change.

New admin email text: "A renewal cancel could not be confirmed" and "A canceled renewal may still have an invoice to charge".
Checks: vitest lib/membership, lib/account-deletion, app/admin/orders 52 files, 1213 passed; eslint lib/membership clean; tsc no errors in these folders. No live Stripe calls.
