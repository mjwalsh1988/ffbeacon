Review of batch M-WF-commerce: #327, #328, #329, #330, #331, #332, #249

VERDICTS
- #327: not safe until findings 1 to 5 are fixed. No double charge was found. The faults are wrong or missing words about money, and webhook retries that cannot succeed.
- #328: safe to commit as built.
- #329: safe to commit as built.
- #330: safe to commit as built.
- #331: not safe until finding 6 is fixed. It is the verifier's safer version, and the server checks are right.
- #332: safe to commit as built.
- #249: safe to commit as built.

CHECKS RUN
- vitest on lib/membership/stripe.test.ts, app/actions, lib/commerce, app/admin/orders, app/api/orders, components/membership: 66 files, 1088 tests passed.
- eslint on the change's source files: clean.
- Production, read only: 2 orders (one canceled Venmo, one paid and delivered card) and no membership subscriptions. Nobody can be charged by #327 today, and no order newly appears under Needs attention.
- Stripe's documents were read for invoice pay and idempotency. No Stripe API call was made. node_modules has no stripe package; the site uses fetch.
- Nothing was run in a browser or in Stripe test mode.

ANSWERS ON #327
- Who can trigger it: the signed-in member for their own row (user id from the session, then the row and the stored customer), or a signed Stripe event whose customer id maps to a stored account. The browser sends no id and no amount. The page return is rate limited after the ownership checks.
- What is charged: the existing open subscription_cycle invoice, through POST /invoices/{id}/pay. No new charge is created, and the amount is Stripe's own invoice amount.
- Double charge: none found. Both paths send the key renewal-pay:{invoice}:{card} with the same body. A double click, an event retry or Stripe's own retry acts on that one invoice, and the code reads the invoice again after any refusal. Stripe keeps a key for at least 24 hours. After that, a paid invoice is still refused.
- The "added after the decline" rule is not in the brief or in the verifier's notes. It is correct and should stay. customer.updated also fires for an email change (this site makes one in customerStands). By my knowledge of Stripe, not tested here, it also fires when a decline marks the customer delinquent. Without the rule, a decline could at once cause a second try on the same card.
- How it compares: the card's created time (Stripe seconds) against past_due_since, which is normally the time of the first decline event and is kept through later declines. Two fallbacks set it to our own clock (renewals.ts:842, maintenance.ts:1084). It can then be later than the card, and the event path skips the charge. The page return still charges, so the failure is on the safe side.
- Bank confirmation: pay defaults to off session, so a card that needs 3D Secure should be refused with 402. The member hears that it did not go through and gets the Stripe link. Focus goes to the message and the link is next in order. That is correct in code and must be proven in test mode.
- Told beforehand: the verifier says the page must say so, and it does in the main case. Findings 3 and 4 are cases where it is wrong or missing. The email is finding 5.

STRIPE TEST MODE CASES TO RUN BEFORE RELEASE
Use a test clock to reach a declined monthly renewal, with the webhook endpoint connected.
1. Add a good card and return to the site. One charge, one renewal order, one receipt, access extended, correct words on the page.
2. Add a good card and close the tab before returning. The event alone pays it, once.
3. Case 1 with the event delivered before the page return, then with both at the same moment. One charge. Note the status Stripe gives the second caller, and the words shown.
4. Resend the same customer.updated event, and reload the ?card=updated address. No second charge.
5. Add a card that attaches and then declines (4000 0000 0000 0341). 402, words and link shown, no second declined email.
6. Add a card that always needs authentication (4000 0027 6000 3184). Confirm the status is 402, the link opens the hosted page, and confirming there records the renewal.
7. Add a US bank account, if bank payments are on. Note the pay answer and invoice status, what the page says, that the event is not retried, and that a later call does not start a second payment.
8. Let Stripe's own retry pay the invoice, then return with a new card. No second charge.
9. Decline with no new card. The customer.updated that follows must not cause a pay call.
10. After case 5, change the account email more than 24 hours later. No new try (finding 7).
11. Open dispute, lost dispute with cards off, and suspended account: card saved where allowed, no pay call.
12. Turn the renewal off while past due, then deliver a late customer.updated. No charge.
13. Let the grace days end during a pay call. The invoice is either paid and recorded, or void. Never paid with no order.
14. Season pass and the last part month: the invoice's own amount is charged.

OWNER DECISIONS
- Canceled work on an order that was partly refunded: should it stay under Needs attention? My pick: no, a partial refund shows it was dealt with. Finding 6 has the fix, and its free order part needs no decision.
- Reopening canceled paid work is already approved by the owner's note on #331.

FINDINGS

1. #327, should fix. lib/membership/stripe.ts:1292 and 1293, app/actions/membership-manage.ts:597.
   When the event pays first, the page return can still read the row as past due and find no open invoice, so the outcome is "none". The member then hears "We will try the payment again with it." just after being charged. The same happens when Stripe's own retry got there first.
   Fix: keep the cycleInvoices list. When none is open and the newest cycle invoice is paid, return { outcome: "paid" }. Add tests for a past due row with a paid newest invoice, through applyNewCard and through the action.

2. #327, should fix. lib/membership/stripe.ts:1301 to 1310 and 1393.
   Everything that is not paid or 402 becomes "unconfirmed", and the event path throws on it. Two cases can never succeed on retry: a bank payment, which I expect to answer 200 with the invoice still open while it settles (the site takes card and bank), and a lasting 400. The webhook then answers 500 each time Stripe resends the event, and Stripe replays the stored answer for that key. A 409 is different: it means the other path is paying right now, and the page tells the member we could not tell.
   Fix: add an outcome "processing" for an ok answer whose invoice is still open, with the words "Your new payment method is saved and the payment was sent. Your bank can take a few days to confirm it." On 409, wait about a second and send the same key once more before reading the invoice. Throw in followCustomerDefaultCard only for no answer, 409, 429 and 5xx. Log other 4xx answers and finish the event. Test each status.

3. #327, should fix. components/membership/member-state.ts:439 with 429.
   The new sentence is hidden for a suspended account and an open dispute, but not when a lost chargeback has turned cards off (cardBlocked). payDeclinedRenewal returns "held" there, so the page promises a charge that will not happen. It is also wrong for a renewal that was turned off, where the code charges nothing.
   Fix: show it only when !input.suspended && !noCardNow(input), and the renewal is not held and not turned off (cancelAtPeriodEnd without stopsAt). Add member-state tests for cardBlocked and for a turned off renewal.

4. #327, should fix. components/membership/member-state.ts:438 to 440, app/actions/membership-manage.ts:182 and 597 to 601.
   a. With no grace end (no unrevoked paid period) the alert is only "We could not charge your payment method for ...". Saving a card still charges it, and nothing on the page says so. Fix: add the sentence to that branch too, under the conditions in finding 3.
   b. After "the payment went through", the alert below still says the charge failed until invoice.paid is recorded. Fix: end the paid message with "This page can take a few minutes to show it."
   c. The default words "We will try the payment again with it." are also used when the renewal was turned off and nothing will be tried by us. Fix: for "none" on a turned off renewal say "Your new payment method is saved. Your renewal is off, so we did not charge it."

5. #327, should fix. lib/email/membership-emails.ts:48.
   This is inside #327: the change makes the email's advice incomplete. It tells the member to add another payment method and only says "We will try it again automatically." The page tells them before the press, so the email is not the only notice.
   Fix: end that paragraph with "A new payment method is charged for this payment as soon as you save it." Update its test.

6. #331, should fix. lib/commerce/figures.ts:71 and 95.
   Two kinds of order can never leave Needs attention except by reopening the work. A free order (amount 0) cannot be refunded, because the refund form needs at least one cent, and canceling the work is the only way to end it. A partly refunded order stays "paid". A permanent entry hides real ones.
   Fix: add amount_cents and refunded_cents to AttentionFields and ATTENTION_COLUMNS. Require amount_cents > 0 and refunded_cents = 0 for "stalled", in attentionReasons and in attentionFilter. Extend the shared row test with both kinds. In components/admin/order-workflow-panel.tsx:131, pass whether the order is free or partly refunded and leave out "is listed under Needs attention" for it. The free part needs no decision; the partial refund part is the owner decision above.

7. #327, minor. lib/membership/stripe.ts:1382 to 1385.
   A new card that was itself declined still counts as added after the decline. An unrelated customer.updated more than 24 hours later, such as an email change, is then a fresh charge try, because Stripe may have dropped the key. Stripe also advises against retrying an unresolved request after 24 hours.
   Fix: also require card.created * 1000 >= Date.now() - NEW_CARD_WINDOW_MS in addedSinceDecline. Add a test.

8. #328, minor. app/actions/commerce.ts:186 and 187.
   When the open order cannot be read, differs is false and the reader is sent on with no notice, which is the silent loss this issue is about.
   Fix: const differs = !order || openOrderDiffers(...).

9. #328, minor. app/my-beacon/orders/[order_id]/page.tsx:71 to 81.
   The notice has no test. Nothing pins the reported payment wording, or that an unknown value of existing shows nothing. The "confirming" notice also wins over it when the Stripe check is throttled (10 a minute), which is rare and acceptable.
   Fix: move the choice of notice into a small pure function and test it: unpaid, reported, existing=2, and pay=cancelled together with existing=1.

10. #331, #332, minor. components/admin/order-workflow-panel.tsx, components/admin/deliverable-editor.tsx.
   The dialogs read correctly and use the house dialog. Component tests to add:
   - Choosing Canceled and pressing Update status opens the dialog and calls no action. Any other status calls the action at once.
   - The dialog's name and description are its heading and its sentence. The paid and unpaid sentences differ.
   - Focus moves in on open. Escape, Close and the keep button call nothing and return focus to the opener.
   - Confirm calls the action once with the note and the email choice, and focus ends on the result line.
   - Remove names the right section or file, and mentions the customer's page only when it is published.
   - After a removal, focus is on the result line and not on the page body. After a failed one it is on the alert.
   - RefundForm clears the amount and the tick when refundedCents changes, and sends the total it was drawn with.

11. #332, minor. app/admin/orders/actions.ts:728 to 748.
   No test covers the removal event. Add one that expects kind "note", visible false and the removed title, and that no event is written when the delete fails.

12. #331, minor. app/admin/orders/membership-actions.test.ts:225 to 230 of the diff.
   The allowed case does not check the second guard. Assert that the update also filters on payment_status "paid", so removing that filter fails a test.

13. #327, minor, tests. lib/membership/stripe.test.ts.
   Missing: page return and event for one card in either order; the same event twice; a pay answer that times out and is then paid; statuses 409 and 429; an invoice already paid before the call. The present tests check the key and one path at a time.

14. #327, minor. app/actions/membership-manage.ts:623 to 627.
   The indentation of the ternary was left one level too deep. Format it.

SETTINGS PAGE THAT CAN STILL SAVE DEFAULTS
app/admin/membership/settings/page.tsx breaks the rule that defaults are never saved over a failed read. It belongs to #363, "Saving a settings page can quietly replace real settings with defaults or an older copy", whose Where line names this page. That line asks only for a two-tab check there, so add this to #363's work: when readFailed is true, do not draw MembershipSettingsForm. The page is in #249's file list, but #249's own words are about the store settings, and #332 has nothing to do with it. It is not a new issue. While fixing it, split a failed read from a saved row that is not valid, as the store page now does, or an invalid row could never be repaired from the page.
The store still opens on defaults after a failed read. That is #237, approved separately, and rightly left alone here.

LOOKED AT, NOTHING FOUND
- #327: ownership, amount source, Stripe mode checks, the hold read just before the charge, the https check on the link, the duplicate declined email (claimed under the invoice id), and endGrace, which voids the open invoice when it cancels.
- #328: the marker is matched and never printed. The comparison is made on the server, and expectedCents is only compared. A one-use code sends the reader only to their own open order for the same subject. The notice is drawn only while the order is payable.
- #329: the total is checked against the fresh read, and recordRefund also writes only if the total is unchanged. A stale tab, a double press and Stripe's report landing first are all refused. The check runs before the credit confirmation.
- #330: the status, cancel and not received notes do go on the customer's timeline. The refund note is stored in refund_note, which the signed-in role has no permission to read, so "Private note" is true.
- #331: a refunded, expired, canceled or unpaid order cannot be reopened, by the check and by the filter on the write. A membership order is refused earlier. A lost chargeback for the full amount makes the order refunded, so it cannot be reopened either. The payment chip and the dialog tell the admin the payment state. A code used on canceled work still counts as used, so reopening cannot give two reviews for one code.
- #332: the delete still needs admin. The event kind is allowed by the database, is hidden from the customer by the row policy, and its title is cut to 160 characters.
- #249: a failed read is not kept, callers still get settings, no row is the defaults, and an invalid row is flagged.
- Audit #32: the paid order path in commerce.ts, reconcile.ts, commerce/stripe.ts and payment-intent-id.ts is not touched by this change, and its tests pass. The webhook file's diff holds only the donation builder's hunks.
- Copy and punctuation: no banned words or characters in the new sentences.
