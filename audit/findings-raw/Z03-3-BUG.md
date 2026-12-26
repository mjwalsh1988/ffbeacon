Reviewed: 57 files, 14737 lines. Skipped: nothing.

### Z03-3-BUG-01
- Category: General bugs
- Severity: Low
- Title: One stuck order adds a new "step failed" entry to a member's history every hour
- What is wrong: When a paid order cannot be finished, the hourly job tries it again and writes a fresh failure entry each time, even when nothing has changed. An order stuck on a credit conflict waits for the owner to settle it, so one order can add up to about 700 identical entries in 30 days. The useful entries in that member's history get buried under the repeats.
- Location: lib/membership/fulfill.ts:62-75; lib/membership/maintenance.ts:84, 278-286, 405-428; lib/membership/grants.ts:341
- Evidence: fulfill.ts:68 returns early only for `SeasonHeldError || err instanceof CreditDisputedError`. A plain CreditConflictError falls through to the insert of `fulfillment_failed` at line 69. maintenance.ts:282 keeps an order with `credit_conflict` or `fulfillment_failed` in the unfinished set, so the next run calls fulfillMembershipOrder again. The conflict event itself is deduplicated (grants.ts:341), but this one is not, although the comment at fulfill.ts:66 says each error "has its own event, written once". Any other lasting failure repeats the same way. The count is at most one per run; it is lower if many orders are stuck, because repeats take turns.
- How checked: code trace only
- Proposed fix: Before inserting, read the newest fulfillment_failed or fulfillment_completed event for the order, and skip the insert when it is a failure with the same title and note.
- What the fix could break: The hourly job and the admin order page read fulfillment_failed as state, so the first entry, and one after any fulfillment_completed, must still be written. lib/membership/disputed-credit.test.ts:245 expects one after a conflict.
- Needs database change: no
- Effort: small
- Confidence: high, because both the retry and the unconditional insert are visible in the code

### Z03-3-BUG-02
- Category: General bugs
- Severity: Low
- Title: Changing a yearly renewal to season pass and then to monthly starts monthly on the wrong date
- What is wrong: A yearly renewal moved to the season pass has its next charge set to a season start, which can be months after the paid year ends. If the owner then changes it again to monthly, monthly starts on that season date and not when the paid year ends. The member can be left without access for the months between, although monthly could have started right away.
- Location: lib/membership/stripe.ts:937, 969-972, 1019; lib/membership/admin.ts:211-216, 1003-1011; components/admin/membership-renewal-panel.tsx:171-200
- Evidence: The first move stores `current_period_end: nextCharge.toISOString()` (line 1019), the season start. The second move reads that value as `periodEnd` (line 937) and uses it unchanged for monthly (line 972). The admin list offers every smaller plan of the renewal's new plan and does not check for a move already scheduled. The member page hides the second move (components/membership/member-state.ts, the `!scheduled` condition before "switch-monthly"), but changeMembershipPlanAction (app/actions/membership-manage.ts:427-459) has no matching check, so a page left open in another tab could also reach it. Keeping the season date is correct for a member who is really on a season pass; this is only about the double move.
- How checked: code trace only
- Proposed fix: In changeRenewalPlan, when a move down is already pending, count from the end of the period the member has paid for (as restoreRenewalPlan does with paidThrough). A simpler choice is to refuse a second move until the first is undone.
- What the fix could break: The charge date must never fall before the end of paid access or in the past. Refusing would take away a direct admin change that works today, and the admin panel says a change cannot be undone there.
- Needs database change: no
- Effort: small
- Confidence: high on the date used, medium on how often it happens, because the normal member page does not offer it

### Z03-3-BUG-03
- Category: General bugs
- Severity: Low
- Title: Locked Game Plan page can say a membership ended when it never started
- What is wrong: If someone buys a season pass ahead of the season and is refunded before it starts, the locked page tells them "Your membership ended on" a date around the refund. They never had access, so the sentence is wrong. The button also says "Start Beacon Plus again". For someone with older real access, the refund date can replace the true last day.
- Location: lib/membership/locked-notice.ts:56-60; components/membership/locked-game-plan.tsx:65, 111-112
- Evidence: `ended` maps every period through effectiveEnd and keeps those at or before now, with no check that the period had begun. The admin summary guards against this exact case at lib/membership/admin.ts:239-241: "A coming period that was revoked ended before it started, so it gave nothing", with the filter `effectiveEnd(p) > new Date(p.startsAt)`.
- How checked: code trace only
- Proposed fix: Add the same filter before the map in locked-notice.ts.
- What the fix could break: Very little. A reader whose only period was refunded before it began would see the normal page for someone who has never been a member.
- Needs database change: no
- Effort: small
- Confidence: high, because the admin code already handles the same data case

### Z03-3-BUG-04
- Category: General bugs
- Severity: Low
- Title: The donation receipt script does not notice when it fails to record a sent receipt
- What is wrong: After emailing a receipt, the script marks it as sent but never checks that the mark was saved. If the save fails, the script still prints "sent" and counts it. The donation stays on the list, so a later run can email the donor a second receipt, with no warning to the owner.
- Location: scripts/send-pending-donation-receipts.ts:145-155; the same unchecked writes at 101-108 and 163-170
- Evidence: The update at line 145 is awaited and its result is discarded. Supabase returns an error in the result and does not throw. The row stays in "sending", and try_claim_donation_receipt (supabase/migrations/0270_donation_receipts.sql:170-176) allows a new claim after 300 seconds. The live webhook checks the same write and logs it (app/api/donate/webhook/route.ts:285-300).
- How checked: code trace only
- Proposed fix: Read `error` from each update. When a sent receipt cannot be marked, retry once, then print a clear line with the session id saying it was sent but not recorded, and exit with a failure code.
- What the fix could break: Nothing on the site. It is a script run by hand.
- Needs database change: no
- Effort: small
- Confidence: high on the missing check, though it needs a failed database write to matter

### Z03-3-BUG-05
- Category: General bugs
- Severity: Low
- Title: Receipts that failed eight times can never be sent by the replay script
- What is wrong: A receipt that has failed eight times stops being retried and is meant to be left for the replay script. The script uses the same eight-try limit, so it skips those receipts every time. They also stay at the front of the list, so enough of them would keep newer receipts from being reached in a normal run.
- Location: scripts/send-pending-donation-receipts.ts:62-68, 120-133
- Evidence: The script calls `try_claim_donation_receipt` with only `p_session_id`, so p_max_attempts keeps its default of 8 (supabase/migrations/0270_donation_receipts.sql:147, 168). The comment there says such a row "is left for the replay script to look at". The list is read oldest first with a limit and no filter on attempts, so the same rows return on every run. The script's own header disagrees with itself: lines 6-9 say a row that hit the ceiling is "still claimable" and that this script is what claims it, while lines 25-26 say such a row is "reported and left alone". Leaving them alone may therefore be a choice; the first statement is false either way, and the crowding at the front of the list remains.
- How checked: code trace only
- Proposed fix: Add an explicit option to the script that passes a higher p_max_attempts, and leave rows past the limit out of the normal list while printing how many there are.
- What the fix could break: A higher limit would send again to addresses that may be permanently bad, so it should stay an option chosen by hand.
- Needs database change: no
- Effort: small
- Confidence: medium, because the skip is certain but may be partly intended, and whether any such row exists was not checked

### Z03-3-BUG-06
- Category: General bugs
- Severity: Low
- Title: A renewal that could not be set up within 30 days is left half made for good
- What is wrong: If Stripe keeps failing to set up a renewal after a purchase, the hourly job stops trying 30 days after payment and leaves the renewal marked as starting. The rest of the site still counts it as a live renewal. A member with yearly access would then get no reminder that access is about to end, and would not be renewed either.
- Location: lib/membership/maintenance.ts:84, 99, 304-311, 405-416, 596-603
- Evidence: The repair list reads only orders with paid_at inside LOOK_BACK_DAYS (30). A pending row is what marks a renewal as unfinished (line 311), and LIVE includes "pending" (line 99). The expiry reminder is sent only when `!renewal || renewal.cancel_at_period_end` (line 602), which a pending row does not meet. I found no other step in the listed files that ends or finishes an old pending row by its age.
- How checked: code trace only
- Proposed fix: Also read orders behind pending renewal rows whatever their age, as waitingOnChargeback already does for disputed orders. As a smaller step, stop treating a pending row with no Stripe id as renewing when choosing expiry reminders.
- What the fix could break: Retrying without an age limit could set up a renewal long after purchase, so the existing checks for a passed date and a blocked card must still run first.
- Needs database change: no
- Effort: medium
- Confidence: medium, because it needs failures lasting 30 days, during which the hourly job does report errors

Outside my piece
- None.
