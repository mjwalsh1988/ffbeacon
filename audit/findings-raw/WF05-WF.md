Reviewed: 55 files, 10559 lines. Skipped: read only in part (the sections this flow uses) app/api/orders/webhook/route.ts, app/actions/commerce.ts, lib/email/order-emails.ts, lib/membership/grants.ts, lib/stripe/client.ts, migrations 0398 and 0405, app/admin/orders/membership-actions.test.ts and the commerce plan document; not opened: the other tests, loading.tsx files, order-snapshot's Game Plan choice loaders, lib/email/send.ts, notify.ts and the settings form kit.

## Flow map

1. Door. Every admin page and every admin action calls requireAdmin first. It reads the signed-in user from the session and is_admin from the database (lib/admin-auth.ts:47). is_admin cannot be set by a customer (supabase/migrations/0133_user_preferences_is_admin_write_hardening.sql:43). No action in app/admin/orders/actions.ts is missing the check.
2. Create a free order, form. The owner searches a customer by email, loads a league's teams and submits (components/admin/new-order-form.tsx:41, :57, :72).
3. Create a free order, server. Input is validated, the customer, product, league and team are read again on the server, and the price is taken from the product row and fully discounted (app/admin/orders/actions.ts:1289 to 1340).
4. Free order rows. The order row and its first event are inserted (lib/commerce/orders.ts:230), then the Game Plan copy and the customer's choices are saved for the admin only (lib/commerce/order-snapshot.ts:31, :80), then the internal note (actions.ts:1346).
5. Free order paid and emailed. The shared paid function moves it to paid and queued (actions.ts:1359, supabase/migrations/0398_beacon_plus.sql:365), then the customer is emailed after the response (actions.ts:1379).
6. Status changes. Queue, in progress and canceled, with a conditional write on the status that was read (actions.ts:111 to 175; allowed moves in lib/commerce/transitions.ts:26).
7. Confirm, not received, cancel. actions.ts:247, :387, :441. Card orders first close the open Stripe page (lib/commerce/stripe.ts:50).
8. Record a refund. No money moves. The amount is checked against what is left, then added to the total with a conditional write (actions.ts:514, lib/commerce/orders.ts:1018). A full refund ends membership access (orders.ts:1081). Stripe's own refund event uses the same function (app/api/orders/webhook/route.ts:405).
9. Write the review. Sections are inserted or updated (lib/commerce/deliverables.ts:64), moved (actions.ts:678) and removed (deliverables.ts:92).
10. Attach a file. A pending row is written and an upload token is made for one exact path (deliverables.ts:109, :148), the browser uploads straight to private storage (components/admin/attachment-uploader.tsx:27), then the server checks the file is there (deliverables.ts:173). Unfinished uploads are cleared after 24 hours (deliverables.ts:203).
11. Deliver. Payment, chargeback and pending uploads are checked, the order moves to delivered, drafts are published, the event is written and the email is sent after the response (actions.ts:782 to 868).
12. Emails. Every customer email reads the address at send time and is recorded on the timeline (lib/commerce/orders.ts:694). Resend buttons are at actions.ts:620, :870 and :891. A free-form email is at actions.ts:920.
13. Products. Price text becomes cents on the server (actions.ts:1056), and the row is saved by its slug (lib/commerce/products.ts:135). Orders keep a frozen copy, so old orders do not change.
14. Coupons. Validated and saved at actions.ts:1149 and lib/commerce/coupons.ts:177. Limits are held under a database lock (supabase/migrations/0399_coupon_limits_never_block_a_payment.sql:13).
15. Store settings. Loaded at app/admin/orders/settings/page.tsx:14, validated and saved at actions.ts:1385 and lib/commerce/settings.ts:148.
16. Customer list and order page. Read with the customer's own session, so the database only returns their rows and only published sections and visible events (app/my-beacon/orders/page.tsx:34, app/my-beacon/orders/[order_id]/page.tsx:47; policies in migrations 0345 to 0348, 0353 and 0354).
17. File download. The route needs a signed-in user, ties the file to the order, and lets through an admin, or the order's owner when the file is published and ready. It then redirects to a link that lasts 60 seconds (app/api/orders/[order_id]/files/[deliverable_id]/route.ts:24 to 60). I found no way for one customer to reach another customer's file or an unpublished file.

## Manual test steps

Use an account you own as the customer. Every step writes to the live database unless noted.

1. Create a free order at /admin/orders/new. Writes an order, events and a Game Plan copy, and sends the customer one email.
2. Open the order as the customer and answer the questions. Writes the answers and one event, and emails you a notice.
3. Add a section, attach a small PDF, and, before publishing, open the file's address while signed in as the customer. It should say Not found. Writes two rows and one stored file, sends nothing.
4. Publish. Moves the order to delivered and sends the "Your review is ready" email. The customer can now open the file. Try the same address signed out and from a second account: both should be refused. Reading sends nothing.
5. Edit a published section and press Save section. The customer sees the new text at once. Press Save changes to write the update event, with an email only if ticked.
6. On another free order, change the status with a note and leave the email box clear. Look at the order as the customer to see that the note shows (finding WF05-WF-04). Writes one event, sends nothing.
7. On a test-mode card order, record a small refund by hand. Writes the refunded total and one event, and emails the customer if ticked. No money moves.
8. Add a coupon and an inactive product, then edit them. Writes one row each, sends nothing. Neither can be deleted from the site, so switch them off afterward.
9. Open store settings and check the values match what you last saved before pressing Save. Saving writes one row and sends nothing.

## Findings

### WF05-WF-01
- Category: Write flow
- Severity: Medium
- Title: The Cancel order button does not work on an order where Stripe reported the wrong amount
- What is wrong: When Stripe reports a different amount than the order, the page offers two buttons, "Confirm payment anyway" and "Cancel order". Cancel always fails, because the code sees that Stripe took a payment, tries to record it, declines because the amount is wrong, and then tells you the order "has just been paid". The order stays in Needs attention, and the only button that clears it is the one that accepts the wrong payment.
- Location: app/admin/orders/actions.ts:467; components/admin/order-banners.tsx:107; lib/commerce/stripe.ts:65; lib/commerce/reconcile.ts:142
- Evidence: Confirm skips the Stripe check for a mismatch (actions.ts:271, "order.mismatch_amount_cents == null") but cancel does not (actions.ts:467, "if (order.payment_method === \"stripe\")"). closeOpenSession returns "paid" for a completed session, the reconcile returns "unchanged" on an amount mismatch, and cancel ignores that result and returns the "just been paid" error. The hourly job cannot clear it either (lib/commerce/maintenance.ts:145).
- How checked: code trace only
- Proposed fix: In cancelOrderAction, when mismatch_amount_cents is set and the session is "paid", skip the reconcile and let the cancel go on, with a sentence telling the owner to refund the payment in Stripe.
- What the fix could break: Little. A canceled order whose payment was not refunded would leave money held with no order, so the reminder to refund matters.
- Needs database change: no
- Effort: small
- Confidence: high, because each branch was followed; a mismatch itself should be rare

### WF05-WF-02
- Category: Write flow
- Severity: Medium
- Title: If publishing fails halfway, the customer is told the review is delivered but gets no email and sees no review
- What is wrong: Publishing first marks the order delivered and only then makes the sections visible. If the second write fails, the order says Delivered with nothing in it. Pressing the button again publishes the sections, but the site now treats it as an update, so the "Your review is ready" email is never sent on its own and the timeline says "We updated your review".
- Location: app/admin/orders/actions.ts:822 to 868; lib/commerce/deliverables.ts:192
- Evidence: The order update runs at line 832, then "await publishAll(admin, order.id, now);" at line 836, which throws on an error. On the next press "const firstDelivery = !order.delivered_at;" (line 815) is false, so the email branch at line 847 is skipped.
- How checked: code trace only
- Proposed fix: Publish the sections first and mark the order delivered second. The customer page only draws the review for a delivered or in progress order, so for a queued order nothing shows early. A single database function doing both would close the gap fully.
- What the fix could break: With the order swapped, an in progress order whose status write fails would show the review before the email. That is a milder failure, and a second press would still send the email.
- Needs database change: no
- Effort: small
- Confidence: high, because the order of the writes is plain; it needs a database failure at that moment

### WF05-WF-03
- Category: Write flow
- Severity: Medium
- Title: A partial refund can be counted twice when Stripe reports it before you record it
- What is wrong: The page tells you to refund in Stripe first and then record it. Stripe normally reports the refund by itself within seconds. If you then record the same partial amount from a page you loaded earlier, it is added again, the customer gets a second refund email, and revenue is understated. If the doubled amount reaches the full price, the order is marked fully refunded, unfinished work is canceled and a membership loses its access.
- Location: app/admin/orders/actions.ts:529 and :557; lib/commerce/orders.ts:958; components/admin/order-payment-panel.tsx:200
- Evidence: The action reads the order fresh and adds the typed amount to whatever is stored ("totalCents = order.refunded_cents + deltaCents"). The form never sends the total it was showing, so the server cannot tell a repeat. The Stripe event is safe the other way round because it sends a running total (app/api/orders/webhook/route.ts:408).
- How checked: code trace only
- Proposed fix: Send the refunded total the form was drawn with, and refuse with "A refund was recorded since you opened this page. Refresh and check." when it no longer matches.
- What the fix could break: A stale page would need a refresh before recording a real second refund. Tests that call the action would need the new argument.
- Needs database change: no
- Effort: small
- Confidence: high, because the arithmetic is direct; a full refund is already refused, so only partial ones are affected

### WF05-WF-04
- Category: Write flow
- Severity: Medium
- Title: Notes typed when changing a status or canceling an order are shown to the customer, and the form does not say so
- What is wrong: The status form and the cancel form each have a box labeled "Note" and a separate "Email the customer" box. With the email box clear it reads like a private note, but the text is still put on the customer's own timeline. The refund form has a box with the same label that really is private, which makes the mix-up easy.
- Location: components/admin/order-workflow-panel.tsx:69; components/admin/order-payment-panel.tsx:154; app/admin/orders/actions.ts:155 and :497; components/commerce/order-timeline.tsx:32
- Evidence: Both insertEvent calls pass "body: text || null" with no visible flag, and the default is visible ("visible_to_customer: event.visible ?? true", lib/commerce/orders.ts:167). The customer timeline prints event.body.
- How checked: code trace only
- Proposed fix: Label both boxes "Note to the customer, shown on their order", and label the refund box "Private note".
- What the fix could break: Nothing. It is a wording change.
- Needs database change: no
- Effort: small
- Confidence: high, because the event default and the customer page were both read

### WF05-WF-05
- Category: Write flow
- Severity: Medium
- Title: One press can permanently cancel the work on a paid order, with no refund and no way back
- What is wrong: The status list on a paid order includes Canceled. Choosing it closes the work for good, since no move leads out of Canceled, while the payment stays marked Paid. Nothing asks for confirmation or mentions the money. The order then leaves the queue, is not in Canceled and refunded, and is not in Needs attention, so a customer who paid can be forgotten.
- Location: lib/commerce/transitions.ts:28 to 31; components/admin/order-workflow-panel.tsx:28; app/admin/orders/actions.ts:131 to 151; lib/commerce/orders.ts:459
- Evidence: "cancelled: []," is the full list of moves out of Canceled. The closed view filters only on payment_status in cancelled, refunded, expired, and the attention rules have no case for paid plus canceled (lib/commerce/figures.ts:45).
- How checked: code trace only
- Proposed fix: Allow Canceled back to In the queue while the order is paid, and add a confirmation that says no refund is made. Optionally list paid orders with canceled work under Needs attention.
- What the fix could break: The transition tests pin the table and would need the new move. A reopened order keeps its old due date and may show as overdue.
- Needs database change: no
- Effort: small
- Confidence: high, because the move table and the list filters were read

### WF05-WF-06
- Category: States and resilience
- Severity: Medium
- Title: If store settings cannot be read, the settings page shows factory defaults that a save would make real
- What is wrong: When the settings read fails, the site silently uses built-in defaults and keeps them for a minute. The settings page does the same and gives no warning. Pressing Save then replaces your real settings with the defaults. During such a failure a store you had switched off, or marked fully booked, also shows as open.
- Location: lib/commerce/settings.ts:131 to 144; app/admin/orders/settings/page.tsx:14; lib/commerce/default-settings.ts:15
- Evidence: "if (error || !data?.settings) return DEFAULT_COMMERCE_SETTINGS;" treats a failed read the same as no saved row, and the defaults have the storefront enabled with every payment method on. The whole document is written back on save (settings.ts:153).
- How checked: code trace only
- Proposed fix: Give the settings page a strict read that throws on an error and shows "Settings could not be read, reload". In the shared loader, do not keep a result that came from a failed read.
- What the fix could break: The settings page would show an error during an outage. Leave the storefront fallback itself alone unless you want it to fail closed.
- Needs database change: no
- Effort: small
- Confidence: high, because the fallback is explicit; how often the read fails is unknown

### WF05-WF-07
- Category: Write flow
- Severity: Medium
- Title: Removing a review section or file deletes it at once, with no confirmation and no undo
- What is wrong: The Remove button sits right after Edit in the same row and deletes on the first press. A section can hold up to 20,000 characters of writing, and it is removed from the customer's page too if it was published. The text is not kept anywhere else, and no event records the removal.
- Location: components/admin/deliverable-editor.tsx:230 to 237 and :281; app/admin/orders/actions.ts:714; lib/commerce/deliverables.ts:92
- Evidence: "onClick={() => run(() => deleteDeliverableAction(section.id))}" calls the server directly, which runs a hard delete of the row and the stored file.
- How checked: code trace only
- Proposed fix: Ask for confirmation in an accessible dialog that names the section, and write an internal event with the removed title.
- What the fix could break: Nothing beyond one extra press.
- Needs database change: no
- Effort: small
- Confidence: high, because the button and the delete were both read

### WF05-WF-08
- Category: States and resilience
- Severity: Medium
- Title: A failed database read tells a customer their order does not exist, or that they have no orders
- What is wrong: When an order cannot be read because of a brief failure, the customer gets the Not found page. The order list says "No orders yet" in the same case. If only the review sections fail to load, a delivered order shows with no review, and the admin's editor says "No sections yet". Someone who has paid may think the order is gone.
- Location: lib/commerce/orders.ts:313 to 332 and :368 to 373; app/my-beacon/orders/[order_id]/page.tsx:48; app/my-beacon/orders/page.tsx:49
- Evidence: loadDetail logs the error and then runs "if (!data) return null;", and the page calls notFound() on null. The three child reads use "?? []" and never look at their errors. The list returns "total: count ?? 0".
- How checked: code trace only
- Proposed fix: Throw on a failed order read and on failed child reads, so the error page appears, and return a failed marker from the list so it can say the orders could not be read.
- What the fix could break: A small failure in one child read would now fail the whole page. A short "could not be read" line per section avoids that.
- Needs database change: no
- Effort: medium
- Confidence: high, because the error paths are explicit

### WF05-WF-09
- Category: Write flow
- Severity: Low
- Title: A lost connection while creating a free order can lead to two orders and two emails
- What is wrong: If the order is created but the answer never arrives, the form throws instead of explaining, and what was typed is lost. Nothing warns that the order may already exist, and the server does not check for one, so trying again makes a second free order and sends the customer a second email. Uploading a file has the same missing error handling.
- Location: components/admin/new-order-form.tsx:75 to 86; app/admin/orders/actions.ts:1322; components/admin/attachment-uploader.tsx:60
- Evidence: The submit handler awaits createComplimentaryOrderAction inside startTransition with no try or catch, while the shared useOrderAction hook handles this exact case with an "answer did not arrive" message (components/admin/order-action.tsx:60). createOrder has no idempotency key or duplicate check for this path.
- How checked: code trace only
- Proposed fix: Catch the failure in both components and show the same "may or may not have been made" message. On the server, refuse a second free order for the same customer, product, league and team created in the last few minutes unless confirmed.
- What the fix could break: A deliberate second free order for the same team would need the extra confirmation.
- Needs database change: no
- Effort: small
- Confidence: high on the missing handling, medium on how the page looks after the error since it was not run

### WF05-WF-10
- Category: Write flow
- Severity: Low
- Title: An internal note says "Note saved" even when it was not
- What is wrong: The note action ignores whether the write worked. If it fails, the page says "Note saved." and empties the box, so the text is lost.
- Location: app/admin/orders/actions.ts:644 to 654; components/admin/internal-notes-panel.tsx:40
- Evidence: insertEvent returns false on failure ("return !error;", lib/commerce/orders.ts:173), and addInternalNoteAction does not read that value before returning ok.
- How checked: code trace only
- Proposed fix: Return an error when insertEvent returns false, so the text stays in the box.
- What the fix could break: Nothing.
- Needs database change: no
- Effort: small
- Confidence: high, because the return value is plainly unused

### WF05-WF-11
- Category: Write flow
- Severity: Low
- Title: An old failed email can be resent after it stopped being true
- What is wrong: Any failed email keeps a Resend button. Only receipts are checked against the order's current state. A failed "we could not find your payment" or payment reminder can be resent after the customer has paid. The button also stays after a successful resend, so it is easy to send twice.
- Location: app/admin/orders/actions.ts:907 to 913; components/admin/order-timeline-admin.tsx:43 and :58
- Evidence: The state check is "if (receipt && !receiptable(order))", which covers E1, E3 and E13 only. Every other template goes straight to emailCustomer. The button depends only on the old event's own status, which is never updated.
- How checked: code trace only
- Proposed fix: Refuse the payment reminder and the not-found email unless the order is still awaiting confirmation, and mark the old event as resent once a resend works.
- What the fix could break: Little. Status update emails would still be resendable.
- Needs database change: no
- Effort: small
- Confidence: high, because the check and the button condition were both read

### WF05-WF-12
- Category: Write flow
- Severity: Low
- Title: A message that failed to send still appears to the customer under "Messages from FF Beacon"
- What is wrong: When a free-form email fails, the message is still saved and the customer's order page lists it like any other. If you send it again, the customer sees it twice.
- Location: app/admin/orders/actions.ts:948; components/commerce/order-timeline.tsx:45; supabase/migrations/0354_commerce_rls_initplan_and_fk_indexes.sql:39
- Evidence: The row is inserted with "status: sent.status" whatever the outcome. The customer policy checks only ownership, and the customer timeline draws every message with no status check.
- How checked: code trace only
- Proposed fix: Show the customer only messages with status sent.
- What the fix could break: If you rely on the page as a backup when email fails, that would stop. Decide which you want.
- Needs database change: no
- Effort: small
- Confidence: high on the behavior, medium on whether it is unwanted

### WF05-WF-13
- Category: Write flow
- Severity: Low
- Title: Retrying an upload with a different file keeps the first file's name and type
- What is wrong: Retry lets you choose any file but stores it under the original name. A picture chosen in place of a PDF would reach the customer named as a PDF. After you press Retry and close the file window, the next file you attach also goes to that retry; the label changes, but it is easy to miss.
- Location: components/admin/attachment-uploader.tsx:61 and :124; lib/commerce/deliverables.ts:138 and :183
- Evidence: retryAttachment signs the old row's storage_path, and finalizeAttachment writes only file_size and upload_state, never the name or type.
- How checked: code trace only
- Proposed fix: Refuse a retry when the chosen file's name or type differs from the row, and tell the owner to remove it and attach the new file.
- What the fix could break: A renamed copy of the same file would need Remove and attach.
- Needs database change: no
- Effort: small
- Confidence: high, because the fields written are explicit

### WF05-WF-14
- Category: States and resilience
- Severity: Low
- Title: A customer whose session has ended sees raw code when opening a file
- What is wrong: The file link opens a bare technical response, {"error":"Not found"}, when the customer is signed out, when a read fails, or when storage gives no link. A signed-out owner is not offered a way to sign in, and a brief failure looks like a missing file.
- Location: app/api/orders/[order_id]/files/[deliverable_id]/route.ts:20, :35, :48 and :57; components/commerce/order-sheet.tsx:147
- Evidence: Every refusal calls notFound(), which returns JSON, and the page uses a plain link to this address. The errors from the two table reads are not looked at.
- How checked: code trace only
- Proposed fix: Send a signed-out visitor to the login page with a return address to the order, and answer a failed read with a short readable page and a 503 status. Keep the plain 404 for a file that is not theirs.
- What the fix could break: The redirect must not depend on whether the file exists, or it would reveal that.
- Needs database change: no
- Effort: small
- Confidence: high, because every return path in the route was read

### WF05-WF-15
- Category: Write flow
- Severity: Low
- Title: Your note to the customer on a free order can be lost if the first email attempt does not finish
- What is wrong: The note is held only in memory until the email has been tried. If the server stops before that, or marking the order paid fails and you confirm it by hand, the email goes out later without your note and nothing says it is missing.
- Location: app/admin/orders/actions.ts:1370 to 1381; lib/commerce/orders.ts:773 to 786
- Evidence: The note is passed only to sendReceipt inside after(). A retry looks for it on an earlier email_sent event, which does not exist when the first attempt never completed.
- How checked: code trace only
- Proposed fix: Save the note with the order's first event data, and have sendReceipt fall back to it.
- What the fix could break: Event data is readable by the customer, which is fine for a note written to them.
- Needs database change: no
- Effort: small
- Confidence: high on the path, and the failure should be rare

### WF05-WF-16
- Category: Database
- Severity: Suggestion
- Title: Two order tables were left out when unused write permissions were removed
- What is wrong: A later clean-up took away customers' unused write permission on orders, products and order events. The tables holding reviews and messages were not in that list. Customers still cannot write to them, because the row rules allow reading only, so this is a second layer of protection and not an open hole.
- Location: supabase/migrations/0405_membership_review_fixes.sql:357 to 359; supabase/migrations/0348_order_deliverables.sql:42; supabase/migrations/0347_order_messages.sql:29
- Evidence: 0405 revokes insert, update, delete and truncate on orders, products and order_events only. No migration mentions such a revoke for order_deliverables or order_messages. The live permissions were not queried.
- How checked: code trace only
- Proposed fix: Revoke insert, update, delete and truncate on both tables from anon and authenticated.
- What the fix could break: Nothing found. Every write in the code goes through the service role.
- Needs database change: yes
- Effort: small
- Confidence: medium, because the live permissions were not checked
