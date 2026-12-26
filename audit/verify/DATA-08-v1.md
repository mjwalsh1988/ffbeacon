### DATA-08-01
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes. listOrdersForOwner is lib/commerce/orders.ts:360 to 374 (fallbacks at 370 and 371), loadOwnerFigures is 386 to 417, and the empty message is app/my-beacon/orders/page.tsx:49 to 63.
- Reason: listOrdersForOwner logs the error and returns total 0, and the page prints "No orders yet" whenever total is 0. The open and delivered counts never look at their error, and the spent loop breaks and returns a partial sum. Nothing upstream catches this. The membership payments list in components/membership/member-data.ts:181 to 220 already solves the same problem with a failed flag, so this page is the odd one out. By that file's handling, a page number past the end also comes back as an error (code PGRST103), so /my-beacon/orders?page=99 would very likely show "No orders yet" to someone who has orders, with no database fault. That case was read from code, not reproduced.
- Fix check: safe with this change: follow the member-data.ts pattern, so PGRST103 falls back to the last page and is not reported as a failed load. Return a failed flag beside rows and total (keep both fields), because lib/account-tracking/suspended-pages.test.tsx:15 and 71 to 72 mocks both functions; a missing flag must read as "not failed" or that mock must be updated. The active-account test there needs the /tools/league-pulse link to stay in the true empty state. The glossary (audit/recon/microcopy-glossary.md:311) says to start with "We could not", so use "We could not load your orders. Reload the page to try again." There is no button on the page, so a bare "Try again." gives the reader nothing to press. "Not available" for a figure matches the glossary; drop the srSuffix "orders" when it is shown, or a screen reader hears "Not available orders".
- Duplicate of: none

### DATA-08-02
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. loadAdminFigures is lib/commerce/orders.ts:516, fallbacks at 544 to 553; the opening tab choice is app/admin/orders/page.tsx:69.
- Reason: The attention, queued, in progress, awaiting and turnaround reads have no error check, so a failed one shows 0 or "No deliveries yet". Severity is lowered because it needs a partial failure: readRevenueRows reads the same table in the same Promise.all and throws, so a general database fault stops the page and shows no false zeros. The owner is also emailed separately for a paid order, a reported payment, a mismatch and a chargeback (lib/commerce/notify.ts), so this page is not the only signal, except for overdue work.
- Fix check: safe with this change: use null plus words, not a throw. Also cover listOrdersForAdmin (lib/commerce/orders.ts:469 to 474), which the finding missed. It has the same fault and makes the page say "Nothing needs attention." or "The queue is empty." after a failed list read, so fixing only the tiles leaves the false statement in place. When attention is null, app/admin/orders/page.tsx:69 and 112 must handle it (null > 0 is false, so the tab would still open on the queue). Only app/admin/orders/page.tsx calls loadAdminFigures, and no test pins its shape.
- Duplicate of: none

### DATA-08-03
- Verdict: NEEDS OWNER INPUT
- Severity after review: Suggestion
- Location correct: yes. The overdue rule is lib/commerce/figures.ts:51 to 57, and lib/commerce/maintenance.ts has no overdue step.
- Reason: The dates are right by my own query: 1 paid live card order, 3 day turnaround, due 2026-12-14 00:26 UTC, delivered 2026-12-16 00:33 UTC, so 2 days and 6 minutes late. No code emails about an overdue order. But this is a recorded owner decision and not an oversight: docs/completed/commerce/commerce-and-team-review-plan.md:2864 to 2866 (Q16, 2026-10-30) says alerts for overdue work are "not built", that the Needs attention figure and tab are the only surface, and that a daily digest can be added later. The paid notice to the owner does state the due date (lib/email/order-emails.ts:870) when that notice is switched on. The buyer's account is not an admin account; whether it is a real customer is still unknown.
- Question for the owner: On 2026-10-30 you chose not to have the site email you about overdue reviews. The first paid review was then delivered two days late. Do you want a reminder email now, and if so, one the day before a review is due, one when it passes its due date, or both?
- Fix check: safe with this change if the owner says yes: add it as another step() in runOrderMaintenance, which already isolates a failing step, though a step that throws still marks the whole hourly run as failed. Record the marker as an order_events row of kind "note" with visible_to_customer false (the kind check constraint allows "note" but not a new kind, so a new kind would need a migration), because customer timelines show visible events. Claim before sending, as sendReminders does. Give it a budget check like the other loops. The fake database in lib/commerce/maintenance.test.ts supports only select, update, delete, eq, is, in, lt, order, limit and maybeSingle, so it needs extending if other filters are used.
- Duplicate of: none

### DATA-08-04
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. The deferred case is app/api/donate/webhook/route.ts:318 and 335 to 340, the script is scripts/send-pending-donation-receipts.ts:62, and the promise is app/donate/thanks/page.tsx:118.
- Reason: A search of the whole repo finds donation_receipts used only by the webhook, the hand-run script, the generated types and migration 0270. The cron health route, data freshness checks and order maintenance never mention donations. The table has 0 rows by my own count, so nobody is affected today. The impact is softened by the thanks page, which tells the donor to email if the receipt has not arrived (lines 157 to 161). One detail makes it slightly worse than stated: the claim function refuses a row after 8 attempts (migration 0270, line 168) and the script uses the same default, so the script cannot send those either, even though the migration comment says they are left for it.
- Fix check: safe with this change: the daily health email goes out only when its "anything" test is true (app/api/cron/cron-health/route.ts:109), so the new count must be added to that test and wrapped in its own try, like the freshness check. Count only rows with receipt_sent_at null and status pending, sending, failed or deferred, so a "skipped" row (no address) does not raise an alert every day. Say separately how many are past 8 attempts, since the command will not send those. Automatic sending is riskier: it must use try_claim_donation_receipt and a time budget, and it adds Stripe calls to the job that handles renewals.
- Duplicate of: none

Not checked
- The PostgREST out-of-range answer on /my-beacon/orders was not reproduced, because that needs a signed-in session. It is inferred from the site's own handling of the same error in components/membership/member-data.ts.
- Whether the late order came from a real customer, and whether the owner's paid notice for it was switched on and delivered.
- Whether the donation webhook is reaching the site (needs the Stripe Dashboard).
