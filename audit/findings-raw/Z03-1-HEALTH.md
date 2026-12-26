Reviewed: 79 files, 14948 lines. Skipped: nothing.

### Z03-1-HEALTH-01
- Category: Code health
- Severity: Medium
- Title: A free review order that fails to complete is left stuck, and the customer cannot order again
- What is wrong: When a code covers the whole price of a review, the site creates the order and then marks it paid. If that second step fails, the review checkout ignores the failure and sends the customer to an order that is still unpaid. The page then offers a $0.00 payment button that is always refused, and every new try for the same team leads back to the same stuck order. The membership checkout has the same step and handles the failure by canceling the order, so the two copies have drifted apart.
- Location: app/actions/commerce.ts:278-290; correct sibling app/actions/membership.ts:298-319; duplicate guard app/actions/commerce.ts:205-213; refused button app/actions/commerce.ts:570-575; expiry rule lib/commerce/maintenance.ts:185-187
- Evidence: commerce.ts: "if (marked.won) after(marked.followUp);" then "return { ok: true, redirect: orderPath(order.id) };". The order is created with expiresAt null (commerce.ts:245-246), and the hourly job only expires unpaid orders whose method is stripe. membership.ts carries the comment "A zero total order left open would hold its code and block the next one."
- How checked: code trace only
- Proposed fix: In createOrderAction, when marked.won is false, cancel the order the way membership.ts does, record the event and return a refusal asking the customer to try again. Move the shared cancel step into one helper. Add a test for the case where the paid step is not won; commerce.free-order.test.ts covers only the case where it is.
- What the fix could break: If the paid step succeeded but its answer was lost, a cancel must not undo it. The membership version is safe because it only touches orders still unpaid or awaiting confirmation; keep that condition.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; how often the database call fails is unknown. The customer can cancel the order, and the admin can confirm it by hand, which limits the harm.

### Z03-1-HEALTH-02
- Category: Code health
- Severity: Medium
- Title: If publishing a review fails halfway, the customer never gets the "your review is ready" email
- What is wrong: Publishing marks the order delivered first and publishes the written sections second. If the second step fails, the customer sees a delivered order with its sections missing. When you press the button again, the site thinks this is an update to an old delivery, says "Changes saved.", and does not send the ready email or record the delivery.
- Location: app/admin/orders/actions.ts:815-836 and 838-867; lib/commerce/deliverables.ts:192-200
- Evidence: "const firstDelivery = !order.delivered_at;" is read before the order update sets delivered_at, and "await publishAll(admin, order.id, now);" comes after that update and throws on an error. On the retry firstDelivery is false, so the E5 email branch is skipped, and E12 goes out only if the notify box is ticked.
- How checked: code trace only
- Proposed fix: Decide on a first delivery by whether a "delivered" event exists for the order, not by delivered_at. Alternatively publish the sections before moving the order, or do both in one database function.
- What the fix could break: Publishing first could show sections for a moment before the order reads delivered. Reading the event instead adds one query and must keep the guard that stops two admins sending two emails.
- Needs database change: no (yes only if the single database function is chosen)
- Effort: small
- Confidence: high, the order of the steps is plain in the code; the failure itself should be rare. The resend delivery email button is a workaround if the problem is noticed.

### Z03-1-HEALTH-03
- Category: Code health
- Severity: Medium
- Title: The store settings page can show default settings as if they were yours, and saving then overwrites the real ones
- What is wrong: If the saved store settings cannot be read, the page quietly fills the form with the built-in defaults and says nothing. Pressing save writes the whole form back, so your real choices are replaced: store on or off, fully booked, payment methods, order limits and the alert email address. The membership settings page has a fix for this same risk (it reads fresh and shows a warning), but the store page never got it.
- Location: app/admin/orders/settings/page.tsx:14 and 22; app/admin/orders/actions.ts:1385-1390; silent fallback lib/commerce/settings.ts:139-142; the handled version app/admin/membership/settings/page.tsx:22-32 and 57-61
- Evidence: page.tsx: "const settings = await loadCommerceSettings(createAdminClient());". That loader does "if (error || !data?.settings) return DEFAULT_COMMERCE_SETTINGS;" with no log. The membership page says "The saved settings could not be read, so this page shows the defaults. Saving now replaces what is stored."
- How checked: code trace only
- Proposed fix: Add a strict loader for the store settings that throws, as membership has. On this page clear the one-minute memo, use the strict loader, and show the same warning when it fails. Log the failure in the normal loader.
- What the fix could break: Very little. The normal loader should keep falling back so the store stays up.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; it needs a failed or unreadable row followed by a save, which is uncommon. The page can also show another server's copy that is up to a minute old.

### Z03-1-HEALTH-04
- Category: Code health
- Severity: Medium
- Title: Donation receipts that fail to send are never retried automatically and nobody is told
- What is wrong: When a donation receipt cannot be sent because email is not set up, the site tells Stripe the job is done and leaves the receipt waiting. When sending fails repeatedly, Stripe gives up after a few days and the receipt also stays waiting. The only thing that sends these is a script a person must remember to run, and no page or alert shows that any are waiting. Order receipts are retried by the hourly job; donation receipts are not.
- Location: app/api/donate/webhook/route.ts:308-345; app/api/cron/order-maintenance/route.ts:40-50; scripts/send-pending-donation-receipts.ts:1-37; promise to the donor app/donate/thanks/page.tsx:118
- Evidence: "and `npm run donate:receipts` drains it once the key is in place." A search of app, components and lib finds donation_receipts used only by this webhook, and the script named only in package.json and its own file.
- How checked: code trace only
- Proposed fix: Have the hourly order maintenance job count donation receipts that are still unsent after an hour and email the owner, or run the script's own claim-and-send steps there for a small batch.
- What the fix could break: An automatic resend must use the same claim step (try_claim_donation_receipt) so no donor gets two receipts. A count and alert only is the lower-risk choice.
- Needs database change: no
- Effort: medium
- Confidence: high that no automatic path exists in the app; whether any receipt is stuck now was not checked.

### Z03-1-HEALTH-05
- Category: Code health
- Severity: Low
- Title: An internal order note can be lost while the page says it was saved
- What is wrong: When you add a private note to an order, the site does not check whether the note was written. If the write fails, it still says "Note saved." and empties the text box, so the typed note is gone.
- Location: app/admin/orders/actions.ts:644-654; components/admin/internal-notes-panel.tsx:40; lib/commerce/orders.ts:161-174
- Evidence: insertEvent returns false on failure, but the action ignores it: "await insertEvent(createAdminClient(), {" and then "return { ok: true, message: "Note saved." };".
- How checked: code trace only
- Proposed fix: Return an error when insertEvent returns false, so the panel keeps the text and shows the problem.
- What the fix could break: Nothing expected.
- Needs database change: no
- Effort: small
- Confidence: high, the return value is visibly unused.

### Z03-1-HEALTH-06
- Category: Code health
- Severity: Low
- Title: A refund or chargeback that matches no order is dropped without a trace you would see
- What is wrong: If Stripe reports a refund or a bank dispute and the site finds no matching order, it answers "done" and moves on with no log line and no alert. A dispute has a deadline, so one that never reaches you could be lost by default. This includes disputes on donations, which have no order.
- Location: app/api/orders/webhook/route.ts:383-384 and 440-441; compare the logged session case at 317-322
- Evidence: "if (!found) return { handled: false, reason: "no-order" };" appears in both handlers. The reason is stored in payment_webhook_events, but a search of app, components and lib finds no page that reads that table back for the owner.
- How checked: code trace only
- Proposed fix: Log a warning in both places, and for a dispute send the owner the same kind of alert a matched dispute sends, saying no order was found. Keep answering 200 so Stripe does not retry forever.
- What the fix could break: Refunds of donations would add log lines. Existing tests expect no database write on this path, so add only a log and an email.
- Needs database change: no
- Effort: small
- Confidence: medium, the silence is certain in the code, but Stripe may also email the owner about disputes, which code cannot show.

### Z03-1-HEALTH-07
- Category: Code health
- Severity: Medium
- Title: Several steps that deliver paid work or handle money have no tests for their main paths
- What is wrong: The step that publishes a finished review has no test at all, which is how the problem in Z03-1-HEALTH-02 can go unnoticed. The donation receipt handler is tested only for telling donations and orders apart. The PayPal or Venmo "I have paid" step and the customer's answers form are tested only for refusing a suspended account. A later change could break any of these with every test still passing.
- Location: app/admin/orders/actions.ts:782-868 (publishDeliveryAction); app/api/donate/webhook/route.ts:97-346; app/actions/commerce.ts (reportManualPaymentAction, updateIntakeAction); current tests app/api/donate/webhook/route.test.ts:52-70, app/suspended-actions.test.ts:105 and 164
- Evidence: A search of all test files finds no mention of publishDeliveryAction or publishAll. The donation webhook test file has three cases, all about the product tag. Not covered there: a bad signature, a claim held by another delivery (500), a receipt already sent (200), a failed send (500), email turned off (200) and no email address.
- How checked: code trace only
- Proposed fix: Add tests in this order. First, publishDeliveryAction: first delivery, update, publish failure then retry, open chargeback refusal. Second, the donation webhook's six untested answers. Third, reportManualPaymentAction and updateIntakeAction on a normal order.
- What the fix could break: Nothing, tests only.
- Needs database change: no
- Effort: medium
- Confidence: high, based on a search of every test file under app, components and lib.

### Z03-1-HEALTH-08
- Category: Code health
- Severity: Low
- Title: Free memberships have two different names in admin
- What is wrong: The membership analytics page keeps its own copy of the plan names, and it no longer matches the shared list. The same kind of membership is called "Admin grant" on analytics and "Free (granted by admin)" on the members list, the member page and the plan filter. It looks like two different things when you compare pages.
- Location: app/admin/membership/analytics/page.tsx:47-52; lib/membership/admin.ts:78-83; app/admin/membership/page.tsx:128
- Evidence: analytics/page.tsx: "comp: "Admin grant"," against lib/membership/admin.ts: "comp: "Free (granted by admin)",".
- How checked: code trace only
- Proposed fix: Delete the local list and import PLAN_LABELS from lib/membership/admin.ts, as the other admin membership pages do.
- What the fix could break: The longer label may wrap in a narrow analytics table column.
- Needs database change: no
- Effort: small
- Confidence: high, both lists were compared.

Outside my piece
- lib/commerce/settings.ts:139-142: any failed read makes the whole store run on defaults (store on, all payment methods on) for up to a minute, with no log. Z03-1-HEALTH-03 covers only the admin page.
- lib/commerce/orders.ts:317-332: loadDetail ignores read errors on events, messages and deliverables, so an order page can look empty instead of saying a read failed.
- lib/commerce/orders.ts: the figures loaders ignore count errors and show 0, which can hide items that need attention.
