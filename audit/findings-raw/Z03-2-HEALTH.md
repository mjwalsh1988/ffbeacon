Reviewed: 105 files, about 15100 lines. Skipped: nothing.

### Z03-2-HEALTH-01
- Category: Code health
- Severity: Medium
- Title: An urgent money email to the owner is tried once, and a failure is never shown
- What is wrong: When a customer opens a chargeback, pays twice, or pays the wrong amount, the site emails the owner. If the email service refuses or times out, the only trace is a line in the server log. It is not tried again, and nothing on the order says the email failed. A chargeback has a deadline for sending evidence, so a missed email can cost the money.
- Location: lib/commerce/notify.ts:44-65 (sendNotice); lib/commerce/notify.ts:122-175 (duplicate, wrong amount, chargeback opened and closed); compare the receipt, which keeps a status and is retried, lib/commerce/orders.ts:764-800 and lib/commerce/maintenance.ts:213-239
- Evidence: `if (!result.ok && !result.skipped) { console.error("[orders] admin notice failed", ...` is the last thing the function does, and it returns nothing. Partly covered already: an open chargeback, a second payment and a wrong amount also show under Needs attention in admin (lib/commerce/figures.ts:45-70). A chargeback that closed as lost is not one of those reasons.
- How checked: code trace only
- Proposed fix: Have sendNotice return the result. For the four always-sent notices, write an internal order event when the send fails or is skipped, and let the hourly job try again a small number of times.
- What the fix could break: A retry after a timeout could send the owner the same notice twice. The new event must stay hidden from the customer.
- Needs database change: no
- Effort: medium
- Confidence: high, sendNotice is the only sender of these notices and its result is dropped

### Z03-2-HEALTH-02
- Category: Code health
- Severity: Medium
- Title: The job health alert is recorded as emailed even when the email failed
- What is wrong: A daily check emails the owner when a scheduled job did not run, a job is failing, or data has stopped updating. If that email cannot be sent, the check still finishes as a success and its record says "emailed: true". The Beacon Value drift alert does the same. The owner would see a green check and no email, and believe all is well.
- Location: lib/email/cron-health-emails.ts:68-73 and 165; lib/email/beacon-reference-emails.ts:53-55 and 128; callers app/api/cron/cron-health/route.ts:126 and 160, app/api/cron/beacon-reference-drift/route.ts:86 and 114
- Evidence: Both senders are typed `Promise<void>` and call `await sendEmail({` without using its result. sendEmail never throws (lib/email/send.ts:66-68). The routes then record `emailed: anything` and `emailed: alerting.length > 0`. The sibling sendCronFailureEmail does return the result (lib/email/cron-failure-emails.ts:46 and 92). The health route also writes the problem to the server log, and a problem that is still there the next day is emailed again.
- How checked: code trace only
- Proposed fix: Return the SendEmailResult from both senders, record the real answer in `emailed` plus a short error, and show a failed alert email on the admin job health page.
- What the fix could break: Very little. If a failed email were made to fail the whole job, the failure alert would use the same email service, so recording it is the safer choice.
- Needs database change: no
- Effort: small
- Confidence: high, both the dropped result and the recorded value are explicit

### Z03-2-HEALTH-03
- Category: Code health
- Severity: Medium
- Title: The backup check that finds a card payment when a customer opens their order has no test
- What is wrong: If Stripe's message to the site is late or lost, opening the order page asks Stripe directly and marks the order paid. That step has no test of its own; every test that touches it replaces it with a stand-in. A mistake here could leave a customer who paid looking at an unpaid order, or accept a wrong amount, and no test would fail.
- Location: lib/commerce/reconcile.ts:120-175 (reconcileStripeOrder); lib/commerce/reconcile.test.ts:15-63; stand-ins at app/actions/commerce.eligibility.test.ts:81, app/my-beacon/orders/[order_id]/page.test.tsx:18, app/admin/orders/membership-actions.test.ts:63, components/membership/member-reconcile.test.ts:16
- Evidence: reconcile.test.ts covers only canReconcile, amountMatches and paymentIntentIdOf. Untested branches: paid with the right amount, paid with a wrong amount (first time and already recorded), Stripe not answering, rate limited, and a session that expired. The hourly job's own copy of the paid path is tested in lib/commerce/maintenance.test.ts:178-249, and the webhook's in app/api/orders/webhook/route.test.ts.
- How checked: code trace only
- Proposed fix: Add tests for those branches to reconcile.test.ts, with the Stripe read and markPaidIfWon replaced by stand-ins.
- What the fix could break: Nothing on the site; tests only.
- Needs database change: no
- Effort: small
- Confidence: high, a search of all test files found no test that calls the real function

### Z03-2-HEALTH-04
- Category: Code health
- Severity: Low
- Title: The steps for recording a card payment exist in three copies that no longer match
- What is wrong: The webhook, the order page and the hourly job each have their own copy of "check the amount, then mark the order paid". They now differ. The webhook copy does not check whether a wrong amount was already reported, so the owner can get the same alert twice. The order page copy ignores a failed save and answers "unchanged", while the other two raise an error. The next change to payment rules can easily reach only one or two of them.
- Location: lib/commerce/reconcile.ts:138-169; lib/commerce/maintenance.ts:135-172; app/api/orders/webhook/route.ts:222-248; outdated note at lib/commerce/reconcile.ts:7
- Evidence: The reconcile and maintenance copies test `mismatch_amount_cents == null` before recordMismatch; the webhook calls it with no such test. The header of reconcile.ts says it "Shares `applySessionPaid` with the webhook", and no function of that name exists in the app code.
- How checked: code trace only
- Proposed fix: Write the shared function the header describes (amount check, already-reported check, mark paid, return the error) and call it from all three places. Each caller keeps its own handling of the error and the follow-up.
- What the fix could break: This is the live payment path. The webhook must still raise an error on a failed save so Stripe tries again, and must keep its second-payment check.
- Needs database change: no
- Effort: medium
- Confidence: high on the differences; medium on how often a double alert happens, since it needs a wrong amount, which the code says should not occur through its own checkout

### Z03-2-HEALTH-05
- Category: Code health
- Severity: Low
- Title: The warning that a customer has another open chargeback can vanish without a trace
- What is wrong: The admin order page and the "order paid" email warn the owner when the same customer has an open chargeback on another order. If that lookup fails, the code treats the answer as zero and logs nothing. The owner could start work for a customer who is disputing an earlier payment, with no hint that the check did not run.
- Location: lib/commerce/orders.ts:1103-1122 (loadCustomerHistory); used at lib/commerce/notify.ts:88-99 and app/admin/orders/[order_id]/page.tsx:262-265
- Evidence: `openChargebacksElsewhere: disputes.count ?? 0`, with no look at `disputes.error`.
- How checked: code trace only
- Proposed fix: Log the error and return null for a figure that could not be read. Show "Other chargebacks could not be checked" on the page and in the email.
- What the fix could break: The type gains a null case, so both users of the figure and the stand-in in notify.test.ts need updating.
- Needs database change: no
- Effort: small
- Confidence: high, the error is never read in the function

### Z03-2-HEALTH-06
- Category: Code health
- Severity: Low
- Title: Publishing review files, deleting old uploads, coupon limits and email sending have no direct tests
- What is wrong: Four small steps with real consequences are untested. One publishes the finished review to the customer. One permanently deletes unfinished uploads every hour. One counts how often a discount code was used. One is the function that sends all email, and it also hides addresses from the server log. A slip in any of them would pass every test.
- Location: lib/commerce/deliverables.ts:192-200 (publishAll); lib/commerce/deliverables.ts:203-219 (clearAbandonedUploads); lib/commerce/coupons.ts:84-99 (countCouponRedemptions); lib/email/send.ts:29-121
- Evidence: publishAll appears in no test file. clearAbandonedUploads appears only as a stand-in (lib/commerce/maintenance.test.ts:7 and 24). coupons.test.ts passes the counts in by hand, and the one test found that runs the real count (app/actions/commerce.included-review.test.ts) has no order using the code, so the "used up" result from real rows is not covered. Every test file that names lib/email/send replaces sendEmail, except that lib/membership/stripe.test.ts imports its own stand-in.
- How checked: code trace only
- Proposed fix: Add tests that a pending upload is never published, that only pending uploads older than 24 hours are deleted, that paid and unpaid orders use up a code while canceled and expired ones do not, and that sendEmail returns the right result for a missing key, a refusal and a timeout with no address in the log.
- What the fix could break: Nothing on the site; tests only.
- Needs database change: no
- Effort: medium
- Confidence: medium, based on name searches across test files, so indirect coverage could have been missed

### Z03-2-HEALTH-07
- Category: Code health
- Severity: Low
- Title: A receipt can be sent again every hour if saving its "sent" status fails
- What is wrong: The receipt is emailed first, and the "sent" mark and the try count are saved afterwards in one step. If that save fails, the order still looks as if no receipt went out, so the hourly job sends it again. The limit on tries does not help, because the count is part of the save that failed. A customer could get repeated receipts until the save works.
- Location: lib/commerce/orders.ts:764-800 (sendReceipt); lib/commerce/maintenance.ts:213-239 (retryReceipts)
- Evidence: `if (error) console.error("[orders] receipt status write failed", ...)` is the only handling. The retry selects on `receipt_email_status` and `receipt_email_attempts`, which are both unchanged after a failed save.
- How checked: code trace only
- Proposed fix: Raise the try count before sending, and skip the send if that save fails. Write the final status afterwards as today.
- What the fix could break: A crash between the count and the send would use up one try with no email sent. The retry limit and the admin's resend button cover that.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; it needs a database save to fail right after a good send, so it should be rare

Outside my piece
- Nothing new. The unread settings fallback, the failed admin counts and the attachment left in storage are already in Z03-2-BUG-01, Z03-2-BUG-03 and Z03-2-BUG-15, so they are not repeated here.
