Reviewed: 105 files, 15101 lines. Skipped: nothing.

### Z03-2-BUG-01
- Category: General bugs
- Severity: Medium
- Title: One failed settings read can reopen a closed store for a minute
- What is wrong: The store settings say whether reviews are on sale, whether the owner is fully booked, and which payment methods are on. When the database read fails, the code answers with the built-in defaults (store open, not fully booked, every payment method on) and keeps that answer for 60 seconds. A visitor could place an order the owner had switched off. The admin settings page uses the same loader, so if it opens during such a failure it shows the defaults, and pressing Save would replace the real settings with them.
- Location: lib/commerce/settings.ts:131-144; app/actions/commerce.ts:130-137; app/actions/commerce.ts:413-417; app/admin/orders/settings/page.tsx:14; lib/commerce/default-settings.ts:15-30
- Evidence: `if (error || !data?.settings) return DEFAULT_COMMERCE_SETTINGS;` inside `memoTtl(COMMERCE_SETTINGS_MEMO_KEY, 60_000, ...)`. memoTtl drops only a rejected read, so this failure is kept. The membership settings loader next door throws on a failed read for this very reason (lib/membership/settings.ts:29-52).
- How checked: code trace only
- Proposed fix: Copy the membership pattern. Add a strict loader that throws on a read error and is used by order creation, reopening an order and the admin settings page. Keep the last good value for display. Use defaults only when there is no row.
- What the fix could break: Placing an order and opening the admin settings page would show an error during a database failure, where today they go on with wrong values. The callers need a plain message for that case.
- Needs database change: no
- Effort: small
- Confidence: high, the fallback and the one minute memo are both explicit in the code

### Z03-2-BUG-02
- Category: General bugs
- Severity: Medium
- Title: A failed database read shows a paying customer "page not found" or an empty delivered review
- What is wrong: The order page loader logs a failed read and then treats it as "no such order", so a customer returning from payment can get a 404 for a real order. If the order loads but its review sections, messages or history fail to load, those come back as empty lists and the page gives no sign that anything is missing. A customer could think a paid review was lost or never written.
- Location: lib/commerce/orders.ts:313-332; app/my-beacon/orders/[order_id]/page.tsx:47-48
- Evidence: `if (error) console.error(...)` followed by `if (!data) return null;`, and `deliverables: (deliverables.data ?? [])` with the three `.error` values never read. The page calls `notFound()` on null.
- How checked: code trace only
- Proposed fix: Throw in loadDetail when any of the four reads returns an error, and keep null only for a row that is not there. The route's error page then offers a retry.
- What the fix could break: A failure of a minor read, such as the timeline, would take the whole page to the error screen. Returning a "could not load" flag per list avoids that at slightly more work.
- Needs database change: no
- Effort: small
- Confidence: high, the errors are visibly dropped; how often a read fails is not known

### Z03-2-BUG-03
- Category: General bugs
- Severity: Low
- Title: The orders list says "No orders yet" and "Spent $0" when the read failed
- What is wrong: When the customer's order list cannot be read, the total becomes zero and the page tells a customer with past orders that there are none. The Open, Delivered and Spent figures also fall back to zero, or to a partial sum, when their reads fail. The admin list and the Needs attention and Queued counts do the same, so the owner could be told there is nothing to do when a chargeback or a waiting payment is there.
- Location: lib/commerce/orders.ts:362-373; lib/commerce/orders.ts:386-417; lib/commerce/orders.ts:468-474; lib/commerce/orders.ts:544-554; app/my-beacon/orders/page.tsx:49-63
- Evidence: `total: count ?? 0`, `open: open.count ?? 0`, `queued: queued.count ?? 0`; none of the figure counts checks `.error`. The Membership page already handles this case with "Your payments could not be loaded" (app/my-beacon/membership/page.tsx:305-310).
- How checked: code trace only
- Proposed fix: Return a `failed` flag from the two list readers and null for a figure that could not be read, and have the pages say it could not be loaded.
- What the fix could break: The figure types gain a null case, so each tile that shows one needs wording for it.
- Needs database change: no
- Effort: medium
- Confidence: high, the pages read `total === 0` directly

### Z03-2-BUG-04
- Category: General bugs
- Severity: Low
- Title: A page number past the end of the orders list says there are no orders
- What is wrong: Opening the orders list at a page that does not exist, for example from an old link, makes the database refuse the request. The code treats that as zero orders, so a customer with orders reads "No orders yet" and gets no page links to go back. The membership payments list handles the same case properly.
- Location: lib/commerce/orders.ts:360-374; app/my-beacon/orders/page.tsx:29-49; components/membership/member-data.ts:178-214
- Evidence: The page passes any positive number through. listOrdersForOwner has no branch for the "range not satisfiable" error (PGRST103) that member-data.ts handles, and returns `count ?? 0`.
- How checked: code trace only
- Proposed fix: On that error, read the total and return the last real page, as readMembershipPayments does. Apply the same to listOrdersForAdmin.
- What the fix could break: Little. The page number shown would differ from the one in the address.
- Needs database change: no
- Effort: small
- Confidence: medium, the sibling code documents this database answer but it was not reproduced here

### Z03-2-BUG-05
- Category: General bugs
- Severity: Low
- Title: A code that leaves 1 to 49 cents to pay on a review cannot be paid by card
- What is wrong: Stripe refuses a card charge under 50 cents. Membership pricing knows this and waives a remainder that small, but review orders do not. If the owner makes a code that leaves, say, 25 cents, the customer's order is created, the payment page cannot open, and every retry fails the same way. The unpaid order also holds the customer's use of the code until it expires or is canceled.
- Location: lib/commerce/coupons.ts:36-44; lib/commerce/orders.ts:131-142; app/actions/commerce.ts:190-296; lib/membership/pricing.ts:32; lib/membership/pricing.ts:120-125
- Evidence: checkPrice calls an order free only when `amountCents === 0`. MIN_CHARGE_CENTS exists only in lib/membership. "unpaid" is in REDEEMING_STATUSES (lib/commerce/coupons.ts:25).
- How checked: code trace only
- Proposed fix: In evaluateCoupon (lib/commerce/coupons.ts:81), when the remainder is above zero and under the minimum charge, return the full price as the discount. Leave discountFor alone, because membership pricing calls it (lib/membership/pricing.ts:91, 116, 157) and has its own waiver. The review preview and the order both go through evaluateCoupon, so they then agree.
- What the fix could break: A review with such a code becomes free, for PayPal and Venmo as well as cards.
- Needs database change: no
- Effort: small
- Confidence: high on the code path, but it needs an unusual code to happen

### Z03-2-BUG-06
- Category: General bugs
- Severity: Low
- Title: A brief lookup failure loses the payment reminder and the "order closed" email
- What is wrong: To send an order email, the code looks up the customer's address with the version that hides failures, so a failed lookup is recorded as "No email address on the account". Receipts are retried later. The payment reminder is not, because the order is marked as reminded before the email is tried, and the closure email is not retried either. The customer hears nothing, and the order's history gives the owner a wrong reason.
- Location: lib/commerce/orders.ts:669-676; lib/commerce/orders.ts:706-715; lib/commerce/maintenance.ts:68-90; lib/commerce/maintenance.ts:125; lib/commerce/customers.ts:32-41
- Evidence: customerEmailFor calls `lookupCustomers`, while customers.ts says the strict version is "For a sender that would otherwise take the failure for an account with no email address and never try again." In sendReminders, `sent += 1` runs whatever the result was.
- How checked: code trace only
- Proposed fix: Use lookupCustomersStrict in customerEmailFor and turn a throw into a failed result with its own message. In sendReminders, clear reminder_sent_at when the lookup failed, and count only emails that went out.
- What the fix could break: If the reminder claim is cleared after a send that timed out, a customer could be reminded twice, so clear it only when nothing was handed to the email service.
- Needs database change: no
- Effort: small
- Confidence: high, the module's own comment describes the problem; the admin does get a Resend button on the failed row

### Z03-2-BUG-07
- Category: General bugs
- Severity: Low
- Title: After an outage, a customer can get "we are waiting for your payment" and "your order closed" together
- What is wrong: The hourly job sends payment reminders first and closes expired orders second. The reminder step also picks up orders whose deadline has already passed. If the job was down past an order's deadline, the next run emails a reminder with a date in the past and then, moments later, an email saying the order closed.
- Location: lib/commerce/maintenance.ts:55-62; lib/commerce/maintenance.ts:285-286
- Evidence: The reminder query has `.lt("expires_at", threshold)` and no lower limit, and "reminders" runs before "manual expiry".
- How checked: code trace only
- Proposed fix: Add `.gt("expires_at", now.toISOString())` to the reminder query.
- What the fix could break: Nothing expected. An order past its deadline gets only the closure email.
- Needs database change: no
- Effort: small
- Confidence: high, though it needs the job to have missed an order's whole reminder window

### Z03-2-BUG-08
- Category: General bugs
- Severity: Low
- Title: Card orders that can never be settled stay at the front of the hourly queue
- What is wrong: Each hour the job takes the 100 oldest unpaid card orders. An order whose Stripe page cannot be read, or whose payment amount does not match, is skipped and stays unpaid, so it is first in line again next hour. If 100 such orders ever built up, newer missed payments would never be recovered by this job.
- Location: lib/commerce/maintenance.ts:182-208
- Evidence: `if (!session.ok) continue;` and the mismatch path return without changing the row, and the query is `.order("expires_at")` with `.limit(100)` and no cursor.
- How checked: code trace only
- Proposed fix: Page past skipped rows within the time budget, using expires_at and id as the cursor.
- What the fix could break: A run could make more Stripe requests; the existing time limit still bounds it.
- Needs database change: no
- Effort: small
- Confidence: high on the logic, low on it happening soon, since it takes 100 stuck orders

### Z03-2-BUG-09
- Category: General bugs
- Severity: Low
- Title: An email that times out can be sent twice
- What is wrong: If the email service takes longer than 10 seconds to answer, the site records the email as failed even though the service may have accepted it. A failed receipt is retried by the hourly job, so the customer can receive the same receipt more than once. The request carries nothing that lets the email service recognize a repeat.
- Location: lib/email/send.ts:84-118; lib/commerce/maintenance.ts:213-239
- Evidence: `signal: AbortSignal.timeout(10000)` ends in `error: "send failed"`, retryReceipts picks up "failed", and the request headers are only Authorization and Content-Type.
- How checked: code trace only
- Proposed fix: Accept an optional idempotency key in sendEmail and pass it as Resend's Idempotency-Key header, built from the order id and template for a receipt.
- What the fix could break: A deliberate resend by the owner must use a fresh key, or the service would treat it as a repeat and send nothing.
- Needs database change: no
- Effort: small
- Confidence: medium, the code path is clear but whether the service had accepted the email depends on the timeout

### Z03-2-BUG-10
- Category: General bugs
- Severity: Low
- Title: Membership buttons say "Nothing changed" when the change may have gone through
- What is wrong: If the connection drops after a member confirms canceling, changing plan or turning renewal back on, the page says "That did not go through. Nothing changed. Try again." The server may have finished the change before the connection dropped. The page is not refreshed either, so a member can be left believing the wrong thing about future charges.
- Location: components/membership/member-confirm-button.tsx:70-72; components/membership/member-resume-button.tsx:34-36
- Evidence: Both `catch` blocks run for any thrown error, including a lost response, and call only `setError("That did not go through. Nothing changed. Try again.")`.
- How checked: code trace only
- Proposed fix: Say "We could not confirm that change. Check your plan below before you try again." and call router.refresh().
- What the fix could break: The refresh can remove the button and its dialog, so the message should go through the page announcer, as the other refusals already do.
- Needs database change: no
- Effort: small
- Confidence: high, a lost response cannot be told apart from a failure at this point

### Z03-2-BUG-11
- Category: General bugs
- Severity: Low
- Title: Checkout can crash if the chosen plan stops being available while the page is open
- What is wrong: The checkout page remembers the plan a shopper picked. When the server says the price is out of date, the page reloads its prices. If the picked plan is no longer in the new list, the page tries to read a price that is not there and fails with an error screen where a message should be.
- Location: components/membership/checkout-form.tsx:77; components/membership/checkout-form.tsx:110-111; components/membership/checkout-form.tsx:308-310; app/plus/checkout/load.ts:86-106
- Evidence: `const quote = override ?? (quotes[plan] as MembershipPreview);` then `quote.amountCents`. The cast hides that quotes is partial. load.ts leaves out plans that cannot be bought and guarantees only the plan in the address, and the page does not key the form by plan.
- How checked: code trace only
- Proposed fix: Fall back to `quotes[initialPlan]` when the held plan is missing, reset the plan state to it, and say that the plan is no longer available.
- What the fix could break: Little. The selected plan would change, so the message and the renewal agreement must follow it.
- Needs database change: no
- Effort: small
- Confidence: medium, the picked plan is also written to the address with replaceState, which may make the refresh ask for that plan and show the refusal page instead; not run to confirm

### Z03-2-BUG-12
- Category: General bugs
- Severity: Low
- Title: Quick changes at checkout can leave the review choice and the total out of step
- What is wrong: If a shopper picks one review add-on and then another before the first price arrives, and the second fails, the form goes back to showing the first add-on, but its price was thrown away. The total on screen is then for something else. Picking an add-on while a code is being checked also drops the code's answer with no message, and if the price fails after removing a code the add-on is unticked silently. The server refuses a wrong total, so nobody is overcharged.
- Location: components/membership/checkout-form.tsx:192-209; components/membership/checkout-form.tsx:154-169; components/membership/checkout-form.tsx:242-253
- Evidence: `const before = addOn;` may be a pick that was never priced; `if (mine === request.current) done(result);` discards the overtaken answer; `else setAddOn(null);` shows no message.
- How checked: code trace only
- Proposed fix: Keep the last add-on that has a confirmed price and revert to that. Show a message when a code check is overtaken and when removing a code also removes the add-on.
- What the fix could break: The live announcements would change, so check them with a screen reader.
- Needs database change: no
- Effort: small
- Confidence: high on the sequence, low on how often shoppers do it

### Z03-2-BUG-13
- Category: General bugs
- Severity: Low
- Title: The "your review is ready" email can end with a broken link or half a word
- What is wrong: The email shows the opening 1,200 characters of the review, cut at exactly that point. If the cut falls inside a web address on its own line, the email shows a shortened address as a working link, which leads to the wrong page. Otherwise it can stop in the middle of a word.
- Location: lib/email/order-emails.ts:103; lib/email/order-emails.ts:488-490; lib/commerce/rich-text.ts:63-65
- Evidence: `parseRichText(clipped ? raw.slice(0, DELIVERY_CLIP) : raw)`, and any line that starts like a web address becomes a link.
- How checked: code trace only
- Proposed fix: Cut at the last line break before the limit, or at the last space when the text is one long line, before parsing.
- What the fix could break: The excerpt is slightly shorter. A test that expects an exact clip may need its expected text changed.
- Needs database change: no
- Effort: small
- Confidence: high, the cut is a plain character count

### Z03-2-BUG-14
- Category: General bugs
- Severity: Low
- Title: Numbered lists in a review restart at 1 when there is a blank line between items
- What is wrong: If the owner types a numbered list with a blank line between the points, each point becomes its own list. The plain text email shows "1." for every item, and the lists on the page are separate, so a screen reader announces several one-item lists.
- Location: lib/commerce/rich-text.ts:54-62; lib/commerce/rich-text.ts:89-90
- Evidence: The list loop ends at the first line that is not numbered, the typed number is discarded, and blocksToText numbers from `i + 1` in each block.
- How checked: code trace only
- Proposed fix: Let a numbered or bulleted run continue across blank lines when the next non-blank line is the same kind of item.
- What the fix could break: Two separate lists of the same kind with only a blank line between them would merge into one.
- Needs database change: no
- Effort: small
- Confidence: high, it follows directly from the parser

### Z03-2-BUG-15
- Category: General bugs
- Severity: Low
- Title: A deleted review attachment can stay in storage with nothing pointing to it
- What is wrong: Deleting an attachment removes the file first and then its database record, but a failed file delete is ignored. The record goes anyway, so the private file stays in storage and the site has no way to find it again. The same code clears unfinished uploads each hour.
- Location: lib/commerce/deliverables.ts:91-102; lib/commerce/deliverables.ts:203-219
- Evidence: `await admin.storage.from(ORDER_FILES_BUCKET).remove([row.storage_path]);` with its result unread, then the row delete.
- How checked: code trace only
- Proposed fix: Read the returned error, and return a failure without deleting the row unless the error means the file is not there.
- What the fix could break: If a missing file is reported as an error, the row could not be deleted, so that case must be let through.
- Needs database change: no
- Effort: small
- Confidence: high, the result is not assigned

### Z03-2-BUG-16
- Category: General bugs
- Severity: Suggestion
- Title: The scheduled job alert email contradicts itself about a run that died
- What is wrong: When a scheduled job never finished, the opening line says its record "is still marked running". Further down, the same email says each run "has now been recorded as failed". The owner cannot tell which is true when deciding whether to act.
- Location: lib/email/cron-health-emails.ts:94-97; lib/email/cron-health-emails.ts:119
- Evidence: `The row is still marked running.` against `so each run has now been recorded as failed.`
- How checked: code trace only
- Proposed fix: Change the opening line to say the run has now been recorded as failed.
- What the fix could break: Nothing beyond a test that checks the old sentence.
- Needs database change: no
- Effort: small
- Confidence: high that the two sentences conflict; which one is right was not traced into the job itself

Outside my piece
- app/api/orders/webhook/route.ts:406-408: a card refund is recorded as Stripe's refunded total minus the order's refunded total, but that order total also includes money lost to a partial chargeback (lib/commerce/orders.ts:958-977 and 1014-1016). A refund after a partial lost chargeback would be under-recorded or ignored. This is rare, and Stripe's exact figures in that case were not checked.
