Reviewed: 57 files, 14737 lines. Skipped: nothing.

### Z03-3-RES-01
- Category: States and resilience
- Severity: Medium
- Title: A Stripe server fault is reported as "nothing changed" when the change may have gone through
- What is wrong: When Stripe does not answer at all, the site correctly says it could not confirm the change. When Stripe answers with one of its own server faults (codes 500 to 504), the site treats that as a firm no and tells the member or the owner that nothing was changed. Stripe says the result of such a fault is not known, so a renewal could be off, on or canceled while the page says the opposite. For an upgrade, the site also wipes the reason it had noted for ending the old renewal. If Stripe did end it, the member can then be emailed that their membership ended, and the admin figures count them as someone who left.
- Location: lib/membership/stripe.ts:106-107 (the test), with lines 339, 445, 536-541 and 628; lib/stripe/client.ts:182-184; lib/membership/renewals.ts:868-936; lib/membership/admin.ts:758-763; app/actions/membership-manage.ts:95 and 122
- Evidence: Only one failure text counts as unanswered:
  `!result.ok && result.reason === "error" && result.detail === "request failed";`
  A server fault comes back as "stripe 500" and so on, so deleteAtStripe returns "refused", and `if (answer === "refused") await updateRow(admin, row.id, { cancel_reason: before });` runs. handleDeleted later finds no reason and picks "customer".
- How checked: code trace only
- Proposed fix: In isUnanswered, also match details of the form "stripe 5xx". Every caller already handles the unconfirmed case.
- What the fix could break: A fault where Stripe really did nothing would now read "We could not confirm that change" and leave the cancel reason on a renewal that still runs. The same already happens for a timeout, so no new state is added.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; medium on how often it happens, because the meaning of a 5xx answer comes from Stripe's documentation and not from this repo

### Z03-3-RES-02
- Category: States and resilience
- Severity: Medium
- Title: Four "a customer paid and something is wrong" alerts are emailed once and never tried again
- What is wrong: The owner is emailed when a paid order gave no access, when one is waiting on a chargeback, when Stripe charges a renewal the site has no record of, and when monthly keeps charging beside a new season pass. Each one is noted as reported before the email is sent, and the result of the email is ignored. If the email service is down at that moment, the alert is never sent. The notes stay in the admin pages, but nothing prompts the owner to look, and the charge with no record is tied to no member and shows only in the list of the latest 50 events.
- Location: lib/membership/grants.ts:341-360 and 380-396; lib/membership/renewals.ts:284-316; lib/membership/renewal-start.ts:49-71; lib/membership/analytics-load.ts:18 and 118-124 (the 50-event list)
- Evidence: The next run stops at the note, whatever became of the email: `if (await eventExists(admin, "credit_conflict", { order_id: order.id })) return;`. notifyMembershipAdmin returns whether it was sent (notify.ts:198-216) and these callers drop it. The sister alert reportSeasonHeld (grants.ts:486-526) already does it right: it stores adminEmailed and the hourly run tries again until it is true.
- How checked: code trace only
- Proposed fix: Use the reportSeasonHeld pattern for the two credit alerts, whose orders the hourly run visits again. For the other two, store adminEmailed on the event and add a small hourly step that sends the ones still false.
- What the fix could break: Older events have no adminEmailed value, so the retry must skip events written before the change or the owner gets old alerts again.
- Needs database change: no
- Effort: medium
- Confidence: high on the code; the loss needs an email failure at that moment

### Z03-3-RES-03
- Category: States and resilience
- Severity: Low
- Title: One Stripe fault while creating a customer can block that account's card purchase for about a day
- What is wrong: The first time an account buys a renewing membership by card, the site asks Stripe to create a customer record, using a fixed request label so it is never created twice. Stripe remembers its answer to a label, a server fault included, and repeats it for at least 24 hours. So one fault at that moment can make every further try by that person fail for a day with no useful message.
- Location: lib/membership/stripe.ts:160-171; lib/commerce/stripe.ts:177-186 (the purchase stops when this throws). The same applies to creating the renewal at lib/membership/stripe.ts:1829-1851, where the hourly retry repeats the label until Stripe forgets it.
- Evidence: The label is the account id plus a hash of the email, with nothing that changes between tries:
  `idempotencyKey: \`customer:${userId}:${createHash("sha256")`
  The checkout session beside it avoids this with an attempt number (lib/commerce/stripe.ts:160-164).
- How checked: code trace only
- Proposed fix: Add the date and hour to the customer label. A duplicate empty customer at Stripe is harmless, and the site already keeps only the one it stored. For the renewal, add an attempt part only after a 5xx answer; findAtStripe already looks for an existing one before a retry.
- What the fix could break: Two tabs that cross an hour boundary could create two Stripe customers, one unused. For the renewal, a label that changes without the findAtStripe check could make two renewals, so that check has to stay.
- Needs database change: no
- Effort: small
- Confidence: medium, because the code is plain but the repeated answer is Stripe's documented behavior and was not tested here

### Z03-3-RES-04
- Category: States and resilience
- Severity: Low
- Title: The "card declined" and "membership ended" emails can be lost with no second try
- What is wrong: These two emails are tried again every hour for three days, but only once a first attempt has been written down. If the database does not answer, or the server stops, just before that first note is written, nothing knows the email was due. Stripe has already been told the event was handled, so it does not send it again. A member whose card was declined would then not hear from the site before losing access.
- Location: lib/membership/notify.ts:104-137 (claimEmail) and 160-195 (what the retry looks at); lib/membership/renewals.ts:789-800 and 925-936; app/api/orders/webhook/route.ts:528-535
- Evidence: unsentMembershipEmails reads only existing "email_sent" events, and the webhook runs the email with `if (followUp) after(followUp);` after which the event is finished. hold-emails.ts was written to close this same gap for the chargeback emails.
- How checked: code trace only
- Proposed fix: In the hourly retry, also look for "payment_failed" and "subscription_ended" events from the last three days that have no "email_sent" event with the matching key, and send those.
- What the fix could break: Ends that send no email on purpose (upgrade, plan change, refund) must be left out, and events from before the change must not trigger late emails.
- Needs database change: no
- Effort: medium
- Confidence: high on the gap; low likelihood, because it needs a failure in a short window

### Z03-3-RES-05
- Category: States and resilience
- Severity: Low
- Title: The email with a member's free review code is given up after five hourly failures, and nobody is told
- What is wrong: A season pass or yearly plan includes a free team review, and its code is emailed. If the email fails, it is tried again each hour but stops for good after five failures. An email outage of about five hours therefore ends the tries even though the code is good for months. The owner gets no notice. The member can still find the code on their membership page, but may not know to look.
- Location: lib/membership/perk-email.ts:22 and 45-50
- Evidence: `const MAX_FAILED = 5;` and `if (... status !== "failed" || count >= MAX_FAILED) settled.add(event.order_id);`. The first part also treats "skipped" (email not set up) as done. The step runs hourly and has no spacing between tries.
- How checked: code trace only
- Proposed fix: Space the tries out, for example one a day after the first three, over the 30 days the code already looks back. Count "skipped" as not sent. When it does give up, send the owner one notice.
- What the fix could break: An account with an address that never works would leave a few more failed lines on its order. Counting "skipped" as unsent while email is switched off would add a line on every try, so the spacing has to cover it too.
- Needs database change: no
- Effort: small
- Confidence: high, because the rule is all in one short function

### Z03-3-RES-06
- Category: States and resilience
- Severity: Low
- Title: The script that rescues donation receipts cannot send the ones that failed most
- What is wrong: The script's notes say it exists for receipts that failed so often the site stopped trying. It cannot send those: it asks for permission through the same step that refuses anything tried 8 times, so it prints "skip" and the donor never gets a receipt. Separately, after sending a receipt the script does not check that "sent" was saved. If that save fails, the next run can send the donor a second receipt.
- Location: scripts/send-pending-donation-receipts.ts:4-9, 25-26, 119-133 and 144-153; supabase/migrations/0270_donation_receipts.sql:147 and 165-168
- Evidence: The header says rows at the ceiling are "still claimable", while the database function requires `and attempts < p_max_attempts` with a default of 8, and the script passes only the session id. The update that marks a row sent does not read its error, and a row left as "sending" can be claimed again after 5 minutes.
- How checked: code trace only
- Proposed fix: Add a --retry-failed option that passes a higher p_max_attempts, which the function already accepts. Check the error on the "sent" update and print the session id with a clear warning if it failed.
- What the fix could break: A higher ceiling sends again to addresses that may never work, so it should stay an option the owner chooses and not the default.
- Needs database change: no
- Effort: small
- Confidence: high, because the script and the function are both plain on this

### Z03-3-RES-07
- Category: States and resilience
- Severity: Low
- Title: After a lost answer, "Try again" on a free membership can give the free time twice
- What is wrong: When the owner gives a member free access and the database's answer is lost on the way back, the page says "The access was not saved. Try again." It may in fact have been saved. Trying again with a month or a year then adds a second free month or year after the first, because new free time always starts where the current access ends.
- Location: lib/membership/admin.ts:436-440, with 470-501
- Evidence: Every failure gets the same words: `return { ok: false, error: "The access was not saved. Try again." };`. planGrant starts the new window at `coverageEnd(periods, from) ?? from`, so the overlap check does not stop a second one.
- How checked: code trace only
- Proposed fix: Change the message to "We could not confirm that. Reload this page and check the member's access before you try again." Or, after an error, read the periods again and report success when the planned window is there.
- What the fix could break: Nothing with the wording change. The read-back version must match the exact start and end times.
- Needs database change: no
- Effort: small
- Confidence: medium, because it needs an answer lost after the write, which the code cannot show happening

### Z03-3-RES-08
- Category: States and resilience
- Severity: Low
- Title: A donation by bank payment that failed still reads "Payment still settling"
- What is wrong: Some payment methods take days and can fail at the end. The thank-you page works out its message from the checkout alone, and a failed one looks the same there as one still on its way. A donor who comes back to the link is told that nothing more is needed and there is no reason to pay again, although the payment failed. The donation webhook has no handling for the failure either.
- Location: lib/stripe/outcome.ts:38; shown at app/donate/thanks/page.tsx:120-121 and 170-177; no match for async_payment_failed under app/api/donate
- Evidence: `if (session.status === "complete") return "pending";` is the whole test. The payment's own status, which would tell the two apart, is never read.
- How checked: code trace only
- Proposed fix: When the result is "pending" and the checkout has a payment id, read that payment with retrievePaymentIntent. If it is waiting for a new payment method or was canceled, return a fourth result, "failed", with words that say so and link to the donation page.
- What the fix could break: Every caller of checkoutOutcome needs the new result handled. If the extra read fails, the page must stay on "pending" and never guess "failed".
- Needs database change: no
- Effort: small
- Confidence: medium, because it only matters if a delayed payment method is switched on in Stripe, which the code cannot show

### Z03-3-RES-09
- Category: States and resilience
- Severity: Suggestion
- Title: Reads from Stripe are never tried a second time
- What is wrong: Every call to Stripe gets one try with a 10 second limit. Changing a plan or starting a renewal takes several calls in a row, so one brief fault in any of them stops the whole action and the member is asked to start again. Asking again for information is always safe, so a short second try would hide most brief faults.
- Location: lib/stripe/client.ts:150-192
- Evidence: stripeRequest makes a single fetch and returns a failure for any error, a "too many requests" answer included. There is no loop or delay.
- How checked: code trace only
- Proposed fix: For GET calls only, try once more after a short wait on a network error, a 429 or a 5xx answer. Leave POST and DELETE as they are.
- What the fix could break: When Stripe is truly slow, a page could wait up to about 20 seconds in place of 10. Give the second try a shorter limit, and keep the hourly job's time budget in mind.
- Needs database change: no
- Effort: small
- Confidence: high that there is no retry; the benefit depends on how often Stripe has brief faults

Outside my piece (root cause in files not on my list, one line each):
- app/api/donate/webhook/route.ts and package.json: nothing scheduled sends waiting donation receipts, so the script in Z03-3-RES-06 is the only path (already reported as Z03-1-RES-10).
