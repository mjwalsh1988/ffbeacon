Reviewed: 57 files, 14737 lines. Skipped: nothing.

### Z03-3-PERF-01
- Category: Performance
- Severity: Medium
- Title: Season passes waiting for a monthly plan to end are rechecked one at a time, every hour
- What is wrong: A season pass whose renewal has to wait for a monthly plan to finish is looked at again every hour until it can start, which can be months. Each one costs about seven database reads in a row, and there is no limit on how many are checked in one run. With many waiting passes this step could use up the time the hourly job has, and the steps after it (review code emails, member emails, hold emails, expiry reminders and renewal reminders) would not run that hour. How many passes are waiting today was not checked.
- Location: lib/membership/maintenance.ts:1387-1429 (the loop, with the order read at 1409); lib/membership/stripe.ts:1693, 1713, 1718, 1721, 1460 or 1428, and 1600 (reads made for each pass); app/api/cron/order-maintenance/route.ts:18 and 40 (the shared time limit)
- Evidence: The comment at maintenance.ts:1404 says "Ones still waiting are only a few database reads, so they use no slot." The loop goes oldest first each time and does not rotate, so if time runs out it is always the newest ones and the later steps that miss out. The membership steps share a 90 second start limit with the order cleanup, which may use 45 seconds of it.
- How checked: code trace only
- Proposed fix: Before the loop, read the orders, live renewals and periods for all waiting passes in batches of 100, and skip those whose monthly plan is clearly still running with its end date ahead. A smaller option is to cap the number checked per run and rotate through them.
- What the fix could break: A wrong skip would delay setting up someone's renewal. Skip only when the monthly plan is clearly live and its end date is in the future, and check everything else as today.
- Needs database change: no
- Effort: medium
- Confidence: medium, the reads per pass are clear in the code but the effect depends on how many passes are waiting, which was not checked

### Z03-3-PERF-02
- Category: Performance
- Severity: Low
- Title: The hourly membership job rereads its whole history each time
- What is wrong: Several hourly steps read every past record of a kind with no limit on age, then drop the ones already dealt with. This includes every failed renewal cancellation, every disputed credit and every waiting pass ever recorded. The work grows for as long as the site runs, even when nothing needs doing.
- Location: lib/membership/maintenance.ts:1120-1129 and 1167-1200 (failed cancellations), 334-343 (disputed credit), 1389-1397 (waiting passes), 1007-1026 (missed renewals)
- Evidence: failedCancels reads all subscription_cancel_failed events with no date bound, and retryCancels then loads each subscription in full before finished ones are skipped at line 1200. findMissedRenewals selects every column of every active or past due subscription.
- How checked: code trace only
- Proposed fix: Select only the columns each step uses, and leave finished items out of the first read, for example with a closing marker on the record.
- What the fix could break: A plain cutoff by age could drop a cancellation that never went through, so a member could keep being charged. Do not use a date cutoff alone.
- Needs database change: no
- Effort: medium
- Confidence: high, the reads have no bound in the code, though the row counts today are likely small and were not checked

### Z03-3-PERF-03
- Category: Performance
- Severity: Low
- Title: The hourly check on declined payments makes one database read per member
- What is wrong: For each member whose renewal payment was declined, the job reads that member's access periods separately. The limit of 20 per run counts only members whose extra time has ended, so everyone still inside it is read every hour with no limit. Season passes renew on the same day, so declined payments are likely to arrive together.
- Location: lib/membership/maintenance.ts:1076-1096; the batch helper that could be used is at 514-524
- Evidence: loadPeriods runs for each past due row, and the counter rises only after "if (!end || now < end) return;".
- How checked: code trace only
- Proposed fix: Load the periods for up to 100 accounts at a time with the existing standingPeriods helper, as the renewal reminder step already does.
- What the fix could break: The periods would be a few seconds older when a renewal is canceled. The grace calculation ignores revoked periods, so reading only standing ones gives the same answer.
- Needs database change: no
- Effort: small
- Confidence: high, the read is inside the loop and the counter position is clear

### Z03-3-PERF-04
- Category: Performance
- Severity: Low
- Title: Checking whether an email was already sent has no matching database index
- What is wrong: Before a membership email goes out, the site looks for an earlier record of the same email. No index in the migrations matches that lookup, so the database has to check every email record ever saved. The invoice lookups in the renewal code have the same gap. This gets slower as records build up.
- Location: lib/membership/notify.ts:64-71 (called at 105 and 125), lib/membership/admin.ts:783-790, lib/membership/hold-emails.ts:90-97, lib/membership/renewals.ts:284-289 and 759-764; indexes in supabase/migrations/0402_membership_hardening.sql:100-104 and supabase/migrations/0398_beacon_plus.sql:202
- Evidence: The one index on the email key covers only two templates and only sends that did not fail. The lookups do not state those conditions, so it cannot serve them. What remains is the index on kind and created_at.
- How checked: code trace only
- Proposed fix: Add a plain (not unique) index on membership_events ((data->>'key')) where kind = 'email_sent'. An index for data->>'invoiceId' is optional.
- What the fix could break: Very little. Each new email record costs slightly more to save.
- Needs database change: yes
- Effort: small
- Confidence: medium, the migrations were read but the live indexes and query plans were not checked

### Z03-3-PERF-05
- Category: Performance
- Severity: Low
- Title: The monthly price is read from the database on every Game Plan view once the paywall starts
- What is wrong: Once Game Plan needs a membership, each view reads the products table to get the monthly price, even for paying members who never see it. The same price already has a one minute memory elsewhere in the code, but this path does not use it. It can also be read twice for one page.
- Location: lib/membership/game-plan-gate.ts:33-36; used at app/leagues/[league_id]/game-plan/page.tsx:145-147, 167, 208 and 360; the remembered version is lib/commerce/products.ts:78, wrapped by lib/membership/ad-state.ts:99
- Evidence: loadMonthlyPrice calls loadMembershipProducts directly, which has no memo. On page.tsx:167 the price is loaded to build an argument, before the signed-in check decides whether it is needed.
- How checked: code trace only
- Proposed fix: Have loadMonthlyPrice use the remembered price read, and return null if that read fails.
- What the fix could break: After a price change, the locked page could show the old price for up to a minute. The remembered read throws on failure, so the error must be caught or the page could fail.
- Needs database change: no
- Effort: small
- Confidence: high, the call path is direct; it applies only from the paywall date (February 1 2027 by default)

### Z03-3-PERF-06
- Category: Performance
- Severity: Low
- Title: The same membership records are read more than once for one page
- What is wrong: The access check loads the reader's membership periods, returns only the answer, and discards the rows. The membership note on league pages, and the locked Game Plan page, then load the same rows again. This adds an extra database read to those page views for signed-in people who are not members.
- Location: lib/membership/ad-state.ts:69-70, lib/membership/locked-notice.ts:49; the first read is lib/membership/access.ts:96
- Evidence: Both files ask for the access answer and then call the periods loader for the same user in the same request.
- How checked: code trace only
- Proposed fix: Add one periods loader that remembers its answer for the length of a request (React cache), and use it in all three places.
- What the fix could break: Little, as long as the memory lasts only for the request and is kept per user. A failed read must still raise an error and not look like "no membership".
- Needs database change: no
- Effort: small
- Confidence: high, both reads are visible in the code

### Z03-3-PERF-07
- Category: Performance
- Severity: Low
- Title: The admin Members and Analytics pages load every membership record on each visit
- What is wrong: The Members page reads all membership periods and all live renewals to show 50 rows, and does it again for each page or filter click. Analytics reads all paid orders, subscriptions, periods, movements and codes, with nothing remembered between visits. Only the owner sees this, and it is not a problem at small numbers, but both pages get slower with every member added.
- Location: lib/membership/admin.ts:277-316, lib/membership/analytics-load.ts:30-85; the 50 row page is app/admin/membership/page.tsx:28 and 43-55
- Evidence: The comment at admin.ts:272-276 says filtering after the read is on purpose, so this is a growth concern and not a mistake. The reads are paged correctly, one page after another, and periods are read with every column.
- How checked: code trace only
- Proposed fix: Select only the columns used, and remember the loaded data for a short time, cleared when an admin changes a membership. A summary view in the database can wait until the member count calls for it.
- What the fix could break: The pages could show old figures right after an admin change if the memory is not cleared, or on another server that still holds the old copy.
- Needs database change: no
- Effort: medium
- Confidence: high on what is read, the slowdown itself was not measured

### Z03-3-PERF-08
- Category: Performance
- Severity: Suggestion
- Title: Upgrade checks read the same orders twice in a row
- What is wrong: When a member upgrades, the code works out which earlier payments give credit and which are under dispute. Each step reads the same orders from the database, one right after the other. It adds one avoidable read to checkout and to granting an upgrade.
- Location: lib/membership/store.ts:250-267; called together at lib/membership/grants.ts:619 and 626, and lib/membership/disputed-credit.ts:35 and 42
- Evidence: loadCreditedPeriods and loadDisputedCredit each call readPeriodOrders on the same periods.
- How checked: code trace only
- Proposed fix: Read the orders once and pass them to both steps.
- What the fix could break: A dispute that opens in the instant between the two reads would be noticed slightly later. Otherwise nothing.
- Needs database change: no
- Effort: small
- Confidence: high, both calls and their shared read are in the code

### Z03-3-PERF-09
- Category: Performance
- Severity: Suggestion
- Title: Every new renewal asks Stripe whether the plan's product exists
- What is wrong: Each time a renewal is set up, the site first asks Stripe whether the product for that plan is there. The answer almost never changes, yet the question adds an outside request each time. Some of these happen while a payment is being confirmed, where a slow Stripe answer means a longer wait.
- Location: lib/membership/stripe.ts:196-211, called at 987, 1159 and 1828; lib/stripe/client.ts:41 (10 second limit per call); lib/commerce/orders.ts:917 (fulfillment awaited during payment, seen by search only)
- Evidence: ensureStripeProduct sends a GET on every call and keeps nothing between calls.
- How checked: code trace only
- Proposed fix: Remember a confirmed product id in the server's memory, separately for test and live mode, and skip the question while it is remembered.
- What the fix could break: If a product is deleted in Stripe, renewal setup would fail until that memory clears. Forget the id when Stripe reports a missing product.
- Needs database change: no
- Effort: small
- Confidence: medium, the repeated call is certain but the time saved was not measured

## Outside my piece
- app/leagues/[league_id]/game-plan/page.tsx:167 builds the locked notice, price included, before checking whether the reader needs it.
