Reviewed: 44 files, 14843 lines. Skipped: the test files; the shared page inventories in audit/recon; member-resume-button.tsx, member-announcer.tsx, order-emails.ts, membership-admin-change-emails.ts, perk-codes.ts, first-charge.ts, monthly-charges.ts, eligibility.ts, seasons.ts, checkout.ts and lib/commerce/disputes.ts (helpers seen only through the code that calls them); lib/membership/admin.ts and lib/membership/analytics.ts (read in part) and the admin pages (another flow). Stripe dashboard settings were not looked at. handoff.md was read in part for what earlier Stripe test runs proved.

## Flow map

1. Renewal is set up after the first payment. The first payment is an ordinary one-time Stripe Checkout. Once the order is paid, three steps run in order: grant the access period, issue the review code, set up the renewal (lib/membership/fulfill.ts:39-99, lib/membership/renewal-start.ts:25-43).
2. The renewal is a Stripe subscription whose trial ends on the renewal date, so nothing is charged before then. Our row is saved as "pending" first (lib/membership/stripe.ts:1786-1812), the order is read again to be sure it still stands (1816-1823), Stripe is asked (1826-1852), and the row becomes "active" only if it is still pending (1857-1894). An older renewal it replaces is ended (1358-1416).
3. Reminder before renewal. The hourly job emails a season or yearly member 21 days ahead with the amount (lib/membership/maintenance.ts:688-779). A membership that does not renew gets reminders at 14 and 3 days (549-666). Each reminder is claimed in the database before it is sent, so it does not go twice (492-511).
4. Stripe charges the card on the renewal date and calls the webhook. The signature is checked first (app/api/orders/webhook/route.ts:475-491), repeats are dropped by a ledger (125-152, 509), and renewal events are handed to lib/membership/renewals.ts (521-531). Emails run after the reply (528-535).
5. Paid renewal. A paid order is made for the invoice, one per invoice (renewals.ts:406-534, 648-742), the next period is granted (lib/membership/grants.ts:579-743, SQL in supabase/migrations/0405_membership_review_fixes.sql:74-149), and the receipt, review code email and admin notice go out (lib/commerce/orders.ts:873-931). Between the renewal date and the payment the member keeps access for up to 24 hours (lib/membership/renewing.ts:49-78).
6. Declined renewal. The row becomes "past_due" and the member is emailed (renewals.ts:744-801). Access runs on for the grace days, 7 by default (lib/membership/access.ts:42-52, lib/membership/default-settings.ts:58).
7. Grace runs out. The hourly job ends the renewal at Stripe and sends "membership ended" (maintenance.ts:1058-1112, renewals.ts:855-937).
8. Cancel. The member confirms in a dialog (components/membership/member-confirm-button.tsx:42-74). The server works out the account and the renewal by itself (app/actions/membership-manage.ts:293-385), then sets the renewal to stop at the period end, or ends it at once when the card is already declined (stripe.ts:422-479, 612-648, 705-756).
9. Resume, plan change and keeping the plan (membership-manage.ts:387-425, 427-475, 478-524; stripe.ts:866-882).
10. Card update. The button opens Stripe's own page (components/membership/member-card-button.tsx, membership-manage.ts:552-571, stripe.ts:1214-1230). Stripe returns to the membership page with ?card=updated (app/my-beacon/membership/page.tsx:260), which calls the server once (components/membership/member-card-return.tsx:19-34, membership-manage.ts:577-604) to move the renewal to the new card (stripe.ts:1270-1280). If the member closes the tab, the customer.updated webhook does the same (webhook route.ts:457-464, stripe.ts:1292-1320).
11. Hourly job, 40 minutes past the hour (vercel.json:177-178). It needs the cron secret, compared in constant time (lib/cron-auth.ts:20-37). It finishes missed grants, looks for renewals whose events never came (maintenance.ts:854-1048), ends grace (1058-1112), retries failed cancels (1120-1211), settles refunds and chargeback holds, and sends unsent emails. The order is at 1487-1514.
12. Chargeback. An open chargeback pauses the renewal; a won one turns it back on with an email, and a lost one keeps it off (lib/membership/chargeback-hold.ts, lib/membership/hold-emails.ts).

Checked and found sound: the browser names no account, price or renewal; customers can read only their own rows and write none; duplicate webhooks, periods and orders are blocked by unique indexes; events that arrive out of order are settled by reading Stripe again; a canceled renewal is never revived; a suspended member can still cancel; an account with a live renewal cannot be deleted; test and live Stripe rows are kept apart.

## Manual test steps

Use Stripe test mode with a test account, because the local site writes to the production database. Note every row made so it can be removed.

1. Buy monthly with a test card. Writes an order, an access period, a Stripe customer link and a renewal row. Sends a receipt, and an admin notice.
2. Press Cancel renewal and confirm. Changes the renewal at Stripe and in the renewal row, adds history rows. Sends "renewal canceled".
3. Press the resume button. Same places. Sends "renewal turned back on".
4. Switch the plan, then keep the current plan. Same places. Sends one email for each.
5. Press Update your card, save a new test card, and land back on the page. Changes the card on the Stripe subscription. Sends nothing.
6. Move a Stripe test clock past the renewal date. Writes a new order and period. Sends a receipt.
7. Change to a test card that is declined and move the clock past the next renewal. Marks the renewal declined. Sends "payment declined".
8. While declined, save a good card and look at the open invoice in Stripe. Check whether it is paid now or only at Stripe's next scheduled try. This is the test for WF02-WF-01.
9. Decline again, change nothing, and wait past the grace days for the hourly job. Ends the renewal at Stripe and voids the open invoice. Sends "membership ended".
10. Let a membership that does not renew come within 14 and then 3 days of its end. Sends one reminder each time.

## Findings

### WF02-WF-01
- Category: Write flow
- Severity: Medium
- Title: A member who fixes a declined card can still lose the membership
- What is wrong: When a renewal is declined, the site tells the member to update the card by a set date to keep Beacon Plus. Saving a new card only changes which card Stripe will use next time; it does not ask Stripe to charge it now. If Stripe's next scheduled try falls after the grace days, the hourly job ends the membership even though the member did what was asked in time. The later in the grace days the card is fixed, the more likely this is.
- Location: lib/membership/stripe.ts:1260-1279, lib/membership/stripe.ts:1318, lib/membership/maintenance.ts:1091-1100, app/actions/membership-manage.ts:181, app/actions/membership-manage.ts:595, components/membership/member-state.ts:434-439
- Evidence: setCard sends only "body: { default_payment_method: cardId }". A search of app, lib and components found no call to Stripe's pay-invoice address. endGrace checks only "if (!end || now < end) return;" and then cancels with reason "payment_failed".
- How checked: code trace only
- Proposed fix: After a new card is set on a declined renewal, find its open renewal invoice and ask Stripe to pay it, then tell the member whether it went through. Do the same in the customer.updated path.
- What the fix could break: The card could be tried twice close together if Stripe is retrying at that moment; Stripe should refuse to pay an invoice already paid, but test it. Some banks ask for a confirmation step, which needs its own message and link. A second decline would send another declined event, so check that the member does not get a duplicate email.
- Needs database change: no
- Effort: medium
- Confidence: medium, because handoff.md:1040-1041 records that the next retry does recover the payment, and whether one falls inside the grace days depends on a Stripe dashboard setting not visible in the code

### WF02-WF-02
- Category: Write flow
- Severity: Low
- Title: Canceling can be refused by the "too many tries" limit when that limit itself is broken
- What is wrong: Canceling a renewal first asks a rate limiter for permission. If the limiter cannot be read, it answers no, and the member sees "That is a lot of tries. Give it a minute." though they tried once. Canceling also shares its limit of 6 a minute with resuming, plan changes and card updates. The code notes the owner's decision that a person can always stop a charge.
- Location: app/actions/membership-manage.ts:308, app/actions/membership-manage.ts:344, app/actions/membership-manage.ts:124-130, app/actions/membership-manage.ts:283-284, lib/rate-limit-claim.ts:65-67
- Evidence: "if (!(await claimSlot())) return refused(TOO_MANY);" runs before cancelRenewal, and the claim helper returns false on an error.
- How checked: code trace only
- Proposed fix: Give canceling its own limit, and let a cancel through when the limiter cannot be read.
- What the fix could break: During a limiter outage a signed-in member could send repeated cancels. Each acts only on their own renewal, so the harm is extra Stripe calls.
- Needs database change: no
- Effort: small
- Confidence: high, the path is direct, though a limiter failure while the rest of the database works should be rare

### WF02-WF-03
- Category: Write flow
- Severity: Low
- Title: A "payment declined" or "membership ended" email can be lost for good
- What is wrong: The webhook replies to Stripe first and sends the email afterward. If the server stops, or the database fails, before the email's first record is written, nothing remembers that it was owed. The hourly job retries only emails that already have a record of an attempt. The member could miss the one message telling them to fix their card, though the membership page still shows the problem.
- Location: app/api/orders/webhook/route.ts:528-535, lib/membership/notify.ts:104-128, lib/membership/notify.ts:160-195
- Evidence: unsentMembershipEmails starts from rows where kind is "email_sent". claimEmail throws when the insert fails: "if (error || !data) throw new Error(...)". Stripe does not send the event again because it was marked done.
- How checked: code trace only
- Proposed fix: In the hourly job, also look for recent payment_failed and subscription_ended history rows with no email under the matching key, the way lib/membership/hold-emails.ts already does for its own email.
- What the fix could break: An ending that purposely sends no email (an upgrade or a refund) must be left out, and very old rows must not be emailed.
- Needs database change: no
- Effort: small
- Confidence: medium, the gap is clear in the code but needs a failure in a short window

### WF02-WF-04
- Category: Write flow
- Severity: Low
- Title: A cancel that gets no answer from Stripe is not followed up
- What is wrong: If Stripe does not answer a cancel in time, the member is told it could not be confirmed and to reload. Nothing is saved to check later. If the request never reached Stripe, the renewal stays on, and a member who leaves believing they canceled is charged at the next date. When the renewal was already declined, the row can also keep the reason "customer" while still live, so a later ending is put down to the member.
- Location: lib/membership/stripe.ts:442-446, lib/membership/stripe.ts:612-648, app/actions/membership-manage.ts:96-97, app/actions/membership-manage.ts:352
- Evidence: "if (!canceled.ok) return notDone(canceled);" returns without a history row. In endSubscription, "if (answer !== \"ended\") return answer;" leaves before any event is written, and only a "refused" answer restores the old reason.
- How checked: code trace only
- Proposed fix: Save a "cancel requested, not confirmed" history row, have the hourly job read Stripe and finish it, then email the member the result.
- What the fix could break: A member who then decides to stay must clear the saved request, or the hourly job would cancel against their wish.
- Needs database change: no
- Effort: medium
- Confidence: medium, the missing follow-up is certain, but how often Stripe gives no answer is not known

### WF02-WF-05
- Category: Write flow
- Severity: Low
- Title: An old failed cancel can end a renewal that was turned back on later
- What is wrong: When a cancel fails, the hourly job tries again until it works. It does not check whether the renewal was turned back on in the meantime. In a rare order of events (a lost chargeback whose cancel failed, then the admin allows cards again and the renewal is resumed before the retry succeeds), the job would end a renewal the member was told is on. With the reason "refund", no "membership ended" email goes out.
- Location: lib/membership/maintenance.ts:1198-1208, lib/membership/chargeback-hold.ts:206-213, lib/membership/renewals.ts:910-916
- Evidence: The only skip is "if (row.status === \"canceled\" && (doneAt.get(row.id) ?? -Infinity) >= at) continue;". Any live row with an older failure goes on to cancelSubscriptionNow.
- How checked: code trace only
- Proposed fix: Skip a failed cancel when the same renewal has a later history row saying it was turned back on.
- What the fix could break: If the renewal was resumed by mistake while a refund still needs it stopped, the retry would no longer stop it. Limit the skip to resumes by the member or the admin.
- Needs database change: no
- Effort: small
- Confidence: medium, the missing check is certain but the order of events is uncommon

### WF02-WF-06
- Category: Write flow
- Severity: Low
- Title: The job that ends a declined membership does not first check whether it was just paid
- What is wrong: When the grace days are over, the job ends the renewal using only our own record. If Stripe collected the payment but its message has not reached us, the renewal is ended anyway. An earlier step in the same run usually catches this, but it handles 20 renewals at most and can fail or run out of time. The member would keep the period they paid for but lose the automatic renewal without asking.
- Location: lib/membership/maintenance.ts:1091-1100, lib/membership/maintenance.ts:1038-1047
- Evidence: endGrace goes from "if (!end || now < end) return;" straight to cancelSubscriptionNow, with no read of the invoices. The earlier step stops at "slice(0, cap)" or when run.outOfTime() is true.
- How checked: code trace only
- Proposed fix: Before ending the renewal, read its recent invoices with the existing cycleInvoices and recordPaidInvoices helpers, and stop if one was paid.
- What the fix could break: One more Stripe read for each ending renewal. If that read fails, the renewal waits for the next hour, so access lasts slightly longer.
- Needs database change: no
- Effort: small
- Confidence: medium, the missing check is certain but needs a missed Stripe message as well

### WF02-WF-07
- Category: Write flow
- Severity: Low
- Title: Cancel, resume and plan change emails are tried only once
- What is wrong: These confirmation emails are sent once. If the email service is down at that moment, the failure is written to the history and nobody tries again. A member who canceled then has no written proof of it. The page itself does show the right state.
- Location: app/actions/membership-manage.ts:186-208, app/actions/membership-manage.ts:379, lib/membership/notify.ts:168
- Evidence: tellMember saves the status "failed" and stops. The hourly retry reads only .in("data->>template", ["payment_failed", "membership_ended"]).
- How checked: code trace only
- Proposed fix: Send these through sendMembershipEmail with a separate key for each change, and add their templates to the hourly retry.
- What the fix could break: A late retry could say "canceled" after the member has resumed, so the retry must check the current state first. The cancel email's key is now the same for every cancel of one renewal, so reusing it as it is would block the second one.
- Needs database change: no
- Effort: medium
- Confidence: high, the send and the retry list are both plain in the code
