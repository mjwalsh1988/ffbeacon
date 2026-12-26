Reviewed: 57 files, 14737 lines. Skipped: nothing.

### Z03-3-HEALTH-01
- Category: Code health
- Severity: Medium
- Title: When Stripe stops telling the site about renewals, the site notices but does not tell you
- What is wrong: The hourly job looks for renewals that Stripe charged or declined without the site hearing about it, and repairs them. Each repair means a message from Stripe went missing, and the note it writes says to check the Stripe connection. That note goes only into the history of the one member concerned, and the job still counts as a success. If the connection breaks, renewals would keep being repaired hours late and you would learn of it only by opening the right member's page. The same is true when a renewal charged a different amount or plan than expected.
- Location: lib/membership/maintenance.ts:890-898 and 956-963; lib/membership/renewals.ts:513-532 and 574-583; the unused alert is lib/membership/notify.ts:198
- Evidence: note: "Check that the Stripe webhook is delivering renewal events." is passed only to insertMembershipEvent. Searching lib, app and components for renewal_found, renewal_amount_mismatch, renewal_plan_mismatch and renewal_date_off finds only the places that write them and tests; renewal_corrected also has a wording helper in app/admin/membership/event-words.ts:44. None sends an email.
- How checked: code trace only
- Proposed fix: At the end of the hourly run, if any renewal was found or corrected, send one notifyMembershipAdmin email with the counts, at most once a day. Send the same email when a renewal's amount or plan does not match.
- What the fix could break: A single delayed Stripe message would also send an email, so it needs the once a day limit. No member would see a difference.
- Needs database change: no
- Effort: small
- Confidence: high, because every reader of these event kinds was searched for

### Z03-3-HEALTH-02
- Category: Code health
- Severity: Medium
- Title: A paid member can miss their included review code without you being told
- What is wrong: Season and yearly plans come with a team review code. If that review product is switched off or renamed when the payment arrives, no code is made. This is written as one line in the member's history, does not count as a failure, and is not among the warnings on the order page. The hourly job makes the code if the product comes back within 30 days of the payment. After that nothing makes it, so a member who paid may never get part of what they bought. Yearly renewals can hit this too, since they are charged automatically.
- Location: lib/membership/perk-codes.ts:98-107; lib/membership/fulfill.ts:87-93; lib/membership/maintenance.ts:84, 299-303 and 411; order page warnings app/admin/orders/membership-order-reads.ts:126-135 and 104-107
- Evidence: if (!product) { await insertMembershipEvent(admin, { kind: "code_not_issued" ... }); return null; } The code step treats null as success, so nothing is added to "failed". The kind code_not_issued is not in the order page's list of warnings.
- How checked: code trace only
- Proposed fix: Email the admin the first time code_not_issued is written for an order, and add that kind to the order page's warnings, hidden once a code exists. Keep orders that are owed a code in the hourly check with no 30 day limit, the way orders waiting on a chargeback already are.
- What the fix could break: Little. Without the age limit, an old order would get its code when the product is switched back on. The code's expiry is counted from the payment date, so a very late one could already be expired, and the expiry would need to count from the day it is made.
- Needs database change: no
- Effort: small
- Confidence: high on the code path, medium on how often it can happen, since it needs the review product to be off

### Z03-3-HEALTH-03
- Category: Code health
- Severity: Medium
- Title: Important membership emails stop being retried and nobody is told
- What is wrong: The email that carries a review code is given up on after 5 failed tries. The retry runs hourly, so an email outage of about five hours can use them all. The "your card was declined" and "your membership ended" emails are given up on after three days. In both cases the job still reports success. A member who never hears that their card was declined can lose access without a chance to fix it. A third retry, for the email that renewal is back on, does tell you when it gives up, so the three have drifted apart.
- Location: lib/membership/perk-email.ts:22 and 45-51; lib/membership/notify.ts:46 and 192-194; lib/membership/maintenance.ts:788-831; the version that does it right is lib/membership/hold-emails.ts:128-145
- Evidence: perk-email.ts treats an order as settled when "count >= MAX_FAILED" (5). notify.ts drops an email once "email.firstAt > ago(RETRY_DAYS * DAY_MS)" is false. Neither calls notifyMembershipAdmin. sendMembershipEmail records a failed send and does not throw (notify.ts:137-150), so the run is not marked as failed.
- How checked: code trace only
- Proposed fix: When either retry gives up, send one notifyMembershipAdmin email linking to the member and record that it was sent, as hold-emails.ts does. Limit the review code retry by days, not by 5 tries.
- What the fix could break: A longer email outage could produce several notices at once, so group them into one. More retries for the code email mean a few more send attempts to addresses that do not work.
- Needs database change: no
- Effort: small
- Confidence: high, because all three retry paths were read in full

### Z03-3-HEALTH-04
- Category: Code health
- Severity: Low
- Title: The reminder to retry a failed renewal cancellation can itself be lost
- What is wrong: When Stripe does not cancel a renewal, the site writes a note, and the hourly job uses that note as its to-do list. If saving the note also fails, only a server log line is left and the code carries on. The risky case is a renewal already marked canceled whose last Stripe invoice could not be stopped: nothing else looks at it again, so a member could still be charged. It takes two failures at the same moment, so it should be rare.
- Location: lib/membership/stripe.ts:387-403, 470-477 and 568-575; lib/membership/chargeback-hold.ts:206-219; lib/membership/events.ts:51-56; the list is read at lib/membership/maintenance.ts:1120-1129
- Evidence: noteCancelFailed calls insertMembershipEvent, which drops the true or false answer of recordMembershipEvent. The database rule that protects such a row reads the same note (supabase/migrations/0405_membership_review_fixes.sql:163-165). For live renewals on refunded orders there is a second check in refundsLeft (maintenance.ts:1252), which does not cover a renewal already marked canceled.
- How checked: code trace only
- Proposed fix: Have noteCancelFailed use recordMembershipEvent, try once more on failure, and then email the admin through notifyMembershipAdmin with the renewal's id. Add a test where the event write fails; none was found in stripe.test.ts or chargeback-hold.test.ts.
- What the fix could break: Very little. Throwing in place of emailing would be riskier, because some callers promise never to throw.
- Needs database change: no
- Effort: small
- Confidence: high on the code path, low on it happening often

### Z03-3-HEALTH-05
- Category: Code health
- Severity: Low
- Title: The donation receipt recovery script can say "sent" when its record was not saved
- What is wrong: This is the script you run by hand to send donation receipts that never went out. After sending, it does not check whether the donation was marked as done. If that save fails, the script prints "sent", the donation stays on the list, and the next run emails the donor again. The two other saves in the script are unchecked as well. The live donation page code does check its save. The script has no test.
- Location: scripts/send-pending-donation-receipts.ts:145-155, 101-108 and 163-170; checked version app/api/donate/webhook/route.ts:285-304
- Evidence: await supabase.from("donation_receipts").update({ status: "sent", ... }) has no error check and is followed by console.log("  sent ..."). The claim rule lets a row left at "sending" be taken again after 300 seconds (supabase/migrations/0270_donation_receipts.sql, try_claim_donation_receipt).
- How checked: code trace only
- Proposed fix: Read the error of all three updates. For the "sent" one, print a clear warning with the session id and end with a failure code so you know to fix that row before running it again.
- What the fix could break: Nothing for visitors. It only changes what the script prints and its exit code.
- Needs database change: no
- Effort: small
- Confidence: high, because the whole script is 185 lines and was read in full

### Z03-3-HEALTH-06
- Category: Code health
- Severity: Low
- Title: The list of reasons an order gets no renewal is kept by hand in three places
- What is wrong: The code has five reasons an order will never get an automatic renewal. The hourly job has its own two typed copies of that list, plus typed copies of two other labels. They match today. If someone adds a sixth reason and forgets the copies, the job would treat those orders as unfinished every hour for 30 days, and they would compete with real repairs for the ten places in each run.
- Location: lib/membership/stripe.ts:1616-1637; copies at lib/membership/maintenance.ts:254-267 and 312-316; typed labels at lib/membership/maintenance.ts:94-96 and app/admin/orders/membership-order-reads.ts:23, though lib/membership/grants.ts already exports CREDIT_DISPUTED_KIND
- Evidence: SKIPS in stripe.ts holds renewal_no_card, renewal_date_passed, renewal_superseded, renewal_too_far and renewal_card_blocked. The same five strings are written out again twice in missingFrom.
- How checked: code trace only
- Proposed fix: Export the keys of SKIPS and use them for both the query and the check in maintenance.ts. Export the season pass label from grants.ts and import both labels where they are retyped.
- What the fix could break: Nothing if the values stay the same. The existing maintenance test "skips what a rerun cannot or must not finish" covers this.
- Needs database change: no
- Effort: small
- Confidence: high that the copies exist and match today; the harm is only a future risk

### Z03-3-HEALTH-07
- Category: Code health
- Severity: Low
- Title: The database step that gives paid access is tested only against a hand-written imitation
- What is wrong: One database function gives a buyer their access and ends the plan they upgraded from. The tests never run it. They run a copy of its rules rewritten by hand in a test helper. The copy matches the current version, by reading. If the function is changed later, the tests would still pass while the real one was wrong, and this is the step every membership payment depends on.
- Location: lib/membership/test-db.ts:145-203; the real function supabase/migrations/0405_membership_review_fixes.sql:74-149
- Evidence: The helper says "rpc imitates grant_membership_period (migration 0405)". A search of scripts, supabase, lib and app for the function name found only migrations, generated types, the calling code and tests that use the imitation. The per-account lock and the order row lock cannot be tested by the imitation at all.
- How checked: code trace only
- Proposed fix: Add a small SQL check, run on demand inside a transaction that is rolled back, covering: granted, existing, not paid, out of date, and already replaced. Or add a guard test that fails when a newer migration redefines the function and the helper's stated migration number was not updated.
- What the fix could break: Nothing on the site. A SQL check has to roll back, because the local copy points at the live database.
- Needs database change: no
- Effort: medium
- Confidence: high that no test runs the real function; no fault in it was found

### Z03-3-HEALTH-08
- Category: Code health
- Severity: Low
- Title: If the hourly membership job runs out of time, the skipped steps are not reported
- What is wrong: The hourly job has twelve steps and a time limit. When time runs out it skips the rest, marks its result "partial" and counts as a success. The last steps are the emails that warn members before access ends or a renewal is charged, so they are the first to be skipped. The order of the steps never changes, so a job that is slow every hour would keep skipping the same ones and nothing would say so.
- Location: lib/membership/maintenance.ts:1456-1463 and 1486-1517; app/api/cron/order-maintenance/route.ts:18 and 40-58; lib/cron-health.ts:238-265
- Evidence: step() begins with "if (outOfTime()) return;" and outOfTime sets result.partial = true. findFailingJobs reads only runs whose status is "error". No code in lib/cron-health.ts reads this "partial" value.
- How checked: code trace only
- Proposed fix: Record the names of the skipped steps in the result, and log an error when the reminder steps were skipped. Email the admin if it happens several hours in a row.
- What the fix could break: Very little. Marking a partial run as an error every time would be too noisy, so only repeated ones should alert.
- Needs database change: no
- Effort: small
- Confidence: high on the code path, low that it happens at today's size, which was not measured

Outside my piece
- app/admin/orders/membership-order-reads.ts:23 retypes a label that belongs in lib/membership/grants.ts (covered in Z03-3-HEALTH-06).
- Helpers used only by their own tests (cancelSubscriptionAtPeriodEnd, resumeSubscription, isUpgrade, isDowngrade, readBasicReviewPriceCents) are in this piece but already reported as Z03-3-WIR-03, so they are not repeated here.
- That nothing runs the donation receipt script automatically is already reported as Z03-1-HEALTH-04 and Z03-3-WIR-01.
