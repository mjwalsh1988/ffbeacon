Batch M-WF-commerce: #327, #328, #329, #330, #331, #332, #249. All built. No database step, no schema change.

#327 declined card fixed in time
- lib/membership/stripe.ts: new payDeclinedRenewal asks Stripe to pay the open subscription_cycle invoice with the new card. Only when the row is past_due, the invoice is "open", no chargeback hold or card block stands (renewal_held_at, readCardHold), and the renewal was not turned off. Idempotency key renewal-pay:{invoice}:{card}. A paid invoice counts as paid. 402 is a decline or a bank confirmation; the reply carries Stripe's hosted invoice page. No answer is "unconfirmed".
- applyNewCard (page return) now takes the admin client and returns the card and payment results. Suspension is already refused by the action.
- followCustomerDefaultCard (customer.updated): also pays when the card is already set on the subscription, but only for a card added after past_due_since and never for a suspended account. "unconfirmed" throws so the event is resent. This "added after the decline" rule is my addition: it stops an email change from retrying the declined card.
- app/actions/membership-manage.ts, components/membership/member-announcer.tsx, member-card-return.tsx: result words and a "Confirm or pay on Stripe" link.
- lib/stripe/client.ts: hosted_invoice_url on the invoice type.
- maintenance.ts unchanged. Duplicate declined email: already claimed under the invoice id.
- Not run against Stripe test mode; fakes only. Stripe replays a cached decline for the same invoice and card for 24 hours, so a retry with a newly added card is what charges again.
New or changed sentences:
- "Your new payment method is saved and the payment went through."
- "Your new payment method is saved, but the payment did not go through. Your bank may have declined it, or it may want you to confirm it."
- "Your new payment method is saved. We did not charge it, because card payments are on hold for your account."
- "Your new payment method is saved. We could not tell whether the payment went through. Check this page again in a few minutes."
- "Your new payment method is saved. We will try the payment again with it." (kept, now only when nothing was open or Stripe could not be asked)
- "Your payment was declined. Update your payment method by {date} to keep Beacon Plus. Saving a new one charges it for this payment right away."
- Membership page alert: "{failed} A new payment method is charged for it as soon as you save it. We will try again before {date}. If it still fails, {ending}" (the new sentence is left off for a suspended account)
- Link: "Confirm or pay on Stripe"

#328 second try silently returned the old order
- New lib/commerce/open-order-match.ts compares method, code, total and answers on the server. app/actions/commerce.ts and app/actions/membership.ts (also plan) add the fixed marker ?existing=1 only when something differs.
- A one-use code already on the open order now sends the reader to that order instead of "used" refusal.
- app/my-beacon/orders/[order_id]/page.tsx shows the notice only while the order is payable:
  - "You already had this order open, so what you just sent was not added to it. To use your new choices, cancel this order and order again."
  - Payment reported sent: "You already had this order open, so what you just sent was not added to it. You told us the payment was sent, so this order waits for us to check. Write to {SELLER_EMAIL} if you want it changed."

#329 partial refund counted twice
- recordRefundAction takes a required sixth argument (refunded total the form was drawn with), checked against the fresh read. recordRefund already compare-and-swaps on refunded_cents.
- order-payment-panel.tsx sends it and clears the amount and the tick when the total changes.
- "A refund was recorded since you opened this page. Refresh and check."

#330 note visibility (wording only)
- "Note to the customer, shown on their order" on the status, cancel and not-received boxes. "Private note" on the refund box.

#331 canceled work on a paid order (verifier's safer version)
- cancelled -> queued added to the move table. setFulfillmentStatusAction requires payment_status paid for it, and the update also filters on paid. "Only a paid order can go back in the queue."
- New attention reason in attentionReasons and attentionFilter (lib/commerce/figures.ts): "paid order with canceled work" / "paid orders with canceled work". The figures and transitions tests were changed on purpose.
- Confirmation dialog: "Cancel the work on this order?"; "No refund is made. The order stays marked paid and is listed under Needs attention. You can put it back in the queue later." (unpaid: "No refund is made by this."); buttons "Cancel the work", "Keep the work".
- A reopened order keeps its old due date and may show overdue.

#332 remove without confirmation
- deliverable-editor.tsx: dialog for sections and finished files. "Remove {name}?"; "The section and its text are deleted." or "The file is deleted."; "It also leaves the customer's page." when published; "This cannot be undone."; buttons "Remove section" / "Remove file", "Keep it". Focus goes to the result line.
- deleteDeliverableAction writes an internal note event "Removed section: {title}" or "Removed file: {name}" and answers "Removed {name}." Pending upload Remove unchanged.

#249 settings defaults
- lib/commerce/settings.ts: new readCommerceSettingsStrict (throws on read error, no row is defaults, flags an invalid row). loadCommerceSettings still never throws and no longer keeps a failed read.
- app/admin/orders/settings/page.tsx: "The settings could not be read. Reload the page to try again." (no form) and "The saved settings are not valid, so the store is using the defaults shown here. Saving replaces what is stored."

Tests
- New: lib/commerce/open-order-match.test.ts, lib/commerce/settings-load.test.ts, app/actions/commerce.existing-order.test.ts. Added cases in stripe.test.ts, membership-manage.test.ts, membership.test.ts, membership-actions.test.ts, figures.test.ts. Existing fixtures and pinned strings updated for the new behavior.
- The dialogs have no component test.
- npx vitest run lib/membership app/actions lib/commerce app/admin/orders app/api/orders components/membership: 1943 passed.
- eslint on changed files: clean. No browser check.
- tsc: the only errors left are in lib/would-you-rather/discord-post.test.ts (not mine).
- A wider earlier run had one failure, app/my-beacon/account-error-actions.test.ts createBoard (rankings actions, not mine).

Noticed, not fixed
- app/admin/membership/settings/page.tsx still offers a save of defaults after a failed read (it warns first).
- The payment declined email does not say a new card is charged when saved (lib/email/membership-emails.ts).

Review fixes
(This section replaces the earlier sentences and test counts above where they differ.)

1. stripe.ts: no open invoice and a paid newest cycle invoice is "paid". Tested through applyNewCard and the action.
2. New outcome "processing". 409 waits a second and sends the same key once more. The event is thrown back only for no answer, 409, 429 and 5xx. Another 4xx is logged and finishes the event ("untried" on the page). Each status is tested.
3, 4. member-state.ts: the charge sentence shows only when the account is not suspended, no dispute or card block stands, and the renewal is neither held nor turned off. It shows with and without grace days. The card button has aria-describedby on the alert, so the sentence is read when the button takes focus. declined() in membership-manage.ts follows the renewal flags. New newCardCharges(row) in stripe.ts.
5. membership-emails.ts: buildPaymentFailedEmail(until, chargesNewCard); renewals.ts passes false for a held or turned off renewal or a card hold.
6. figures.ts: canceled work stays in Needs attention only when amount_cents > 0 and refunded_cents = 0. The workflow panel takes a "listed" prop.
7. The event path also requires a card added in the last day.
8. An unreadable open order now gets the notice.
9. New lib/commerce/order-notice.ts holds the notice choice.
9-13 tests: lib/commerce/order-notice.test.ts, components/admin/order-dialogs.test.tsx (in-repo DOM harness), removal event and paid filter in membership-actions.test.ts, race and status cases in stripe.test.ts.
14. Indentation fixed.
The "card added after the decline" rule is kept.

Final member sentences
- "Your new payment method is saved and the payment went through. This page can take a few minutes to show it."
- "Your new payment method is saved and the payment was sent. Your bank can take a few days to confirm it."
- "Your new payment method is saved, but the payment did not go through. Your bank may have declined it, or it may want you to confirm it."
- "Your new payment method is saved. We did not charge it, because card payments are on hold for your account."
- "Your new payment method is saved. We could not tell whether the payment went through. Check this page again in a few minutes."
- "Your new payment method is saved. Your renewal is off, so we did not charge it."
- "Your new payment method is saved. We will try the payment again with it."
- "Saving a new payment method charges your overdue renewal right away."
- "Your payment was declined. Update your payment method by {date} to keep Beacon Plus." (then the charge sentence when it applies)
- Alert: "{failed} {charge sentence} We will try again before {date}. If it still fails, {ending}", or "{failed} {charge sentence}" with no grace date.
- Link: "Confirm or pay on Stripe"
- Order page: "You already had this order open, so what you just sent was not added to it. To use your new choices, cancel this order and order again."
- Order page, payment reported: "You already had this order open, so what you just sent was not added to it. You told us the payment was sent, so this order waits for us to check. Write to michael@ffbeacon.com if you want it changed."

Final email sentence (end of the declined payment paragraph)
- "A new payment method is charged for this payment as soon as you save it."

Final admin sentences
- "Note to the customer, shown on their order"; "Private note"
- "A refund was recorded since you opened this page. Refresh and check."
- "Only a paid order can go back in the queue."
- "paid order with canceled work" / "paid orders with canceled work"
- "Cancel the work on this order?"; "No refund is made. The order stays marked paid and is listed under Needs attention. You can put it back in the queue later."; "No refund is made. The order stays marked paid. You can put it back in the queue later."; "No refund is made by this."; "Cancel the work"; "Keep the work"
- "Remove {name}?"; "The section and its text are deleted."; "The file is deleted."; "It also leaves the customer's page."; "This cannot be undone."; "Remove section"; "Remove file"; "Keep it"; "Removed {name}."; "Removed section: {title}"; "Removed file: {name}"
- "The settings could not be read. Reload the page to try again."; "The saved settings are not valid, so the store is using the defaults shown here. Saving replaces what is stored."

Checks
- tsc: clean for the whole project.
- eslint on these files: clean.
- vitest on app/api/orders, components/admin, components/membership, components/commerce, lib/membership, app/actions, lib/commerce, app/admin/orders, lib/email, app/my-beacon/orders, app/my-beacon/membership: 136 files, 2187 tests passed.
- No Stripe call, no browser check. The webhook route was not edited.

Noticed, not fixed
- "We will try again before {date}" and the "Update your payment method by {date}" headline still show when the renewal is turned off or cards are blocked (older wording).
- A suspended account's declined email still includes the new card sentence, though its page has no card button.
- The settings page change for Membership settings belongs to #363 (see the review).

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

Review fixes, follow-up (no retry is promised when the renewal is off or cards are blocked)
- Page, renewal off: headline "Your payment was declined. Your renewal is off." Alert: "{failed} Your renewal is off, so a new payment method will not be charged. Your access runs through {date}." (last sentence only while access runs, then any later plan's start date)
- Page, cards off after a lost chargeback: headline "Your payment was declined. Card payments are off on this account." Alert: "{failed} Card and bank payments for Beacon Plus are off on this account, so a new payment method will not be charged. Your access runs through {date}." The paragraph below already says who to write to.
- Change, resume and keep refusals on a declined renewal that is off: "Your payment was declined. Your renewal is off."
- Declined email, renewal off: "Your renewal is off, so a new payment method will not be charged."
- Declined email, cards off: "A new payment method will not be charged. Beacon Plus card and bank purchases and renewals are off on this account. To ask about it, reply to your order email or write to michael@ffbeacon.com."
- Declined email, open dispute (same wording problem): "A new payment method will not be charged. Renewal is stopped while a payment dispute with your bank is open."
- payDeclinedRenewal reads the card hold even when no invoice is open, so a blocked account is not told "We will try the payment again with it."
- The normal declined wording is unchanged.
- Checks: tsc clean, eslint clean, vitest 98 files and 1773 tests passed.

Second review fixes
Findings 1, 2, 3, 4, 5 and 7 applied. Finding 6 is unchanged (owner's decision). This replaces the follow-up section's "will not be charged" wording for renewal off and cards blocked.

Changed member-facing sentences:
- Page alert, renewal off: "{failed} Your renewal is off, but this payment can still be tried again, and a new payment method you save can be charged for it. To stop it, cancel your renewal."
- Page alert, cards blocked: "{failed} We will not charge a new payment method right away, but this payment can still be tried again with it. To stop it, cancel your renewal."
  The access date sentence follows both, as before. Headlines unchanged.
- Result after saving, renewal off: "Your new payment method is saved. Your renewal is off, so we did not charge it now. This payment can still be tried again with it."
- Result after saving, held for a lost chargeback: "Your new payment method is saved. We did not charge it, because card payments are on hold for your account. This payment can still be tried again with it."

Changed email sentences:
- Renewal off: "Your renewal is off, but this payment can still be tried again, and a new payment method you save can be charged for it. To stop it, cancel your renewal on your membership page."
- Cards blocked: "We will not charge a new payment method right away, but this payment can still be tried again with it. To stop it, cancel your renewal on your membership page. New card and bank payments for Beacon Plus are off on this account, and so are plan changes by card or bank. To ask about it, reply to your order email or write to michael@ffbeacon.com."
  The last two sentences are cardOffRenewalOn(false), used in place of CARD_OFF. CARD_OFF says renewals are off, which contradicts "can still be tried again".
- Suspended account (new): "This payment can still be tried again. You can cancel your renewal on your membership page."
  Order: an open dispute first, then suspended, then lost chargeback, then off, then normal.
- Open dispute and normal: unchanged.

Code:
- #327: a refusal other than 402 with an unreadable invoice is now "unconfirmed".
- #327: the event path uses the new readAccountSuspended (lib/account-tracking/suspension.ts), which throws on a failed read, so nothing is charged and Stripe sends the event again. isAccountSuspended is unchanged.
- RenewalPayment "held" carries lost: true for a lost chargeback.
- Tests added: email wording picked in five states (renewals.test.ts), strict suspension read, 400 then failed read, lost chargeback hold, unreadable open order (#328).
- Checks: tsc clean, eslint clean, vitest 97 files and 1831 tests passed. No Stripe call, email, database write or browser check.

Add to the test mode list:
15. A past due renewal set to stop at the period end: save a new card, then advance the clock to the next retry. Confirm whether Stripe charges the new card.

Noticed, not fixed:
- A suspended member whose renewal is off sees the "a new payment method you save can be charged" alert, but has no button to save one.
- The resume, change and keep refusal "Your payment was declined. Your renewal is off." is unchanged. It is true but does not say the payment can still be tried.

Suspended accounts, final sentences (closes the first "Noticed, not fixed" line above; accounts that are not suspended are unchanged)
{ask} is "To ask about it, reply to your order email or write to michael@ffbeacon.com."
- Page, renewal off or cards blocked: "{failed} This payment can still be tried again. To stop it, cancel your renewal." then the access date sentence. {ask} follows when cards are not blocked; when they are, the paragraph below already says it.
- Page, renewal on: the existing "We will try again before {date}. If it still fails, ..." sentences, then {ask}.
- Page, open dispute: "{failed} {ask}" with the paragraph "A payment dispute with your bank is open, so this renewal is being ended and will not come back."
- Email, renewal on, off or cards blocked: "This account is suspended. This payment can still be tried again. You can cancel your renewal on your membership page. {ask}"
- Email, open dispute: "This account is suspended. Renewal is stopped while a payment dispute with your bank is open. {ask}"
- Checks: tsc clean, eslint clean, vitest on components/membership, lib/membership, lib/email and app/actions: 85 files, 1666 tests passed.
