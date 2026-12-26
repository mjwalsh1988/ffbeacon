Reviewed: 57 files, 14737 lines. Skipped: nothing.

### Z03-3-WIR-01
- Category: Wiring
- Severity: Medium
- Title: Nothing automatic sends a donation receipt that was missed
- What is wrong: When a donation receipt cannot be sent because email is not set up, the site tells Stripe it is finished, so Stripe never tries again. The only thing that can send that receipt later is a script the owner has to remember to run by hand. No scheduled job runs it, and no admin page or alert in the code says a receipt is waiting. A donor could pay and never get the promised receipt, with nobody aware of it.
- Location: scripts/send-pending-donation-receipts.ts:4-13, package.json:68, app/api/donate/webhook/route.ts:309-341, app/api/cron/order-maintenance/route.ts:46-52
- Evidence: The script header says such rows have "nothing left to claim it. This is that something." A search of app, lib, components, scripts, package.json, vercel.json and .github finds the donation_receipts table used only by the donation webhook and this script, and the script started only by the donate:receipts entry in package.json. The hourly order job retries order receipts but its two steps cover orders and memberships, not donations.
- How checked: code trace only
- Proposed fix: Move the body of the script into a shared function and call it with a small limit from the hourly order-maintenance job, keeping the script as a manual way in. A smaller step is to show the count of unsent donation receipts in admin.
- What the fix could break: The job would make Stripe and email calls inside its time budget, so it needs a small limit and its own deadline. The existing claim step already prevents double sends in normal running, but a receipt that was sent and then failed to be marked as sent would be sent a second time once its claim goes stale.
- Needs database change: no
- Effort: small
- Confidence: high on the missing schedule and missing alert, because every reference was searched; whether any receipt is waiting today was not checked, since that needs a database read

### Z03-3-WIR-02
- Category: Wiring
- Severity: Low
- Title: The receipt recovery script cannot send receipts that failed 8 times
- What is wrong: The top of the recovery script says it exists partly for receipts that failed so often they reached the attempt limit. It uses the same limit as the live site, so it skips exactly those receipts every time. The only way to send one is to edit the database by hand. After an email outage long enough to use up 8 tries, those donors would stay without a receipt even when the owner runs the script.
- Location: scripts/send-pending-donation-receipts.ts:6-9, scripts/send-pending-donation-receipts.ts:120-133, supabase/migrations/0270_donation_receipts.sql:144-168
- Evidence: The script calls try_claim_donation_receipt with only p_session_id, so p_max_attempts keeps its default of 8, and the function requires "attempts < p_max_attempts". The header calls these rows "still claimable", while lines 25-26 of the same header say they are reported and left alone. The dry run also lists them as "would send" (line 115), because it never checks the limit. The header's claim that the webhook answers 200 at the limit is wrong too: route.ts:259-263 answers 500.
- How checked: code trace only
- Proposed fix: Add a --retry-failed option that passes a higher p_max_attempts to the existing function, make the dry run say when a row is past the limit, and correct the header.
- What the fix could break: An address that can never receive mail would get one more try each time the owner uses the option. The default run would behave as it does now.
- Needs database change: no
- Effort: small
- Confidence: high, because the script and the database function were both read

### Z03-3-WIR-03
- Category: Wiring
- Severity: Suggestion
- Title: Six membership helpers are used only by their own tests
- What is wrong: Six pieces of membership code are no longer used by the site and are kept alive only by test files. Visitors see no effect. The cost is that some tests check code the site does not run, and a later change could pick up an old helper by mistake, such as the older ways to cancel or resume a renewal.
- Location: lib/membership/stripe.ts:858 (cancelSubscriptionAtPeriodEnd), lib/membership/stripe.ts:885 (resumeSubscription), lib/membership/credit.ts:22 (isUpgrade), lib/membership/credit.ts:26 (isDowngrade), lib/membership/store.ts:365 (readBasicReviewPriceCents), lib/membership/grants.ts:53 (RenewalContext)
- Evidence: A whole-word search of every ts and tsx file finds these names only where they are defined and in stripe.test.ts, credit.test.ts, access.test.ts and fulfillment.test.ts. The live code uses cancelRenewal, resumeRenewal, readReviewPrices and MembershipContext.
- How checked: code trace only
- Proposed fix: Point the renewal tests at cancelRenewal and resumeRenewal, switch the type name in fulfillment.test.ts to MembershipContext, then delete the six exports and the tests that cover only them.
- What the fix could break: Nothing on the site. Some test coverage could be lost if the renewal tests are deleted and not moved to the live functions.
- Needs database change: no
- Effort: small
- Confidence: high, because the search covered every tracked ts and tsx file

Outside my piece
- app/api/donate/webhook/route.ts: donation refunds and disputes are not recorded, as already noted in audit/recon/jobs-integrations-money.md section 4.6.
