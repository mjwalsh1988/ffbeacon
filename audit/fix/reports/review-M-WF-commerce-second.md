Second review of batch M-WF-commerce: #327, #328, #329, #330, #331, #332, #249

VERDICTS
- #327: not safe to commit until finding 1 is fixed. The charge itself is right: one invoice, one key, no double charge found.
- #328: safe to commit. One small test is missing (finding 5).
- #329: safe to commit.
- #330: safe to commit.
- #331: safe to commit. The partial refund rule still needs the owner's answer (finding 6).
- #332: safe to commit.
- #249: safe to commit.

FINDINGS

1. #327, blocking. components/membership/member-state.ts:437 to 451, lib/email/membership-emails.ts:43 to 49, app/actions/membership-manage.ts:186, 607 and 616.
   The follow-up now says "a new payment method will not be charged" when the renewal is off or cards are blocked. That can be false.
   - applyNewCard (lib/membership/stripe.ts:1369) and followCustomerDefaultCard (1420) put the new card on the subscription before any hold is looked at.
   - Neither state stops Stripe's own retries of the open invoice. Stripe's Smart Retries page says a retry uses subscription.default_payment_method first, which is now the new card. Its cancel page says collection pauses when a subscription is canceled, and says nothing of the sort for cancel_at_period_end.
   - This codebase says the same: membership-manage.ts:253 ("A declined card is still being tried, whatever the flag says"), member-state.ts:1125, chargeback-hold.ts:26 and mayCharge at line 83, and open-chargebacks.ts:49 (the block does not end a renewal).
   So a member is told a card will not be charged, saves it, and Stripe's next retry charges it. The wording also hides that they must cancel to stop the payment. The Cancel row is still on the page in this state. No live membership exists today, so nobody has been told this yet.
   Fix, words only:
   - Alert, renewal off: "{failed} Your renewal is off, but this payment can still be tried again, and a new payment method you save can be charged for it. To stop it, cancel your renewal."
   - Alert, cards blocked: "{failed} We will not charge a new payment method right away, but this payment can still be tried again with it. To stop it, cancel your renewal."
   - Keep the access date sentence in both. Correct the code comment "Nothing is retried or charged here".
   - Email, "off" and "blocked": the same facts in place of "will not be charged".
   - Result after saving: "Your new payment method is saved. Your renewal is off, so we did not charge it now. This payment can still be tried again with it." The "held" result needs the same last sentence when the hold is a lost chargeback.
   - Update the tests that pin the old words (member-state.test.ts, membership-emails.test.ts, membership-manage.test.ts).
   The other way is to make the promise true, by not moving the card in these states and stopping collection of the open invoice. That is a change to money handling and needs the owner's decision.
   The open dispute case is different: the site ends that renewal at once and voids the invoice, with an hourly retry. Its words can stay.

2. #327, should fix. lib/membership/renewals.ts:794 to 796.
   The email's condition covers a lost chargeback, an open dispute, a held renewal and a renewal turned off, in the right order. It leaves out a suspended account. That member is told to choose Update your payment method and that saving one charges it. The page has no such button for them and the action refuses.
   Fix: add a "suspended" kind that says the payment was declined and can be tried again, and that the renewal can be canceled on the membership page. No update or charge sentence. Add a test.

3. #327, should fix, tests. lib/membership/renewals.test.ts is unchanged.
   The email builder is tested for each kind, but nothing tests that handlePaymentFailed picks the right one. Passing "charges" always would leave every test passing.
   Fix: run invoice.payment_failed with a normal row, a turned off row, an open dispute and a lost chargeback, and check the text sent.

4. #327, minor. lib/membership/stripe.ts:1334 to 1349.
   If pay answers 400 because Stripe's retry had just paid the invoice, and the read after it fails, the outcome is "untried". The event is finished, and the member hears "We will try the payment again with it." No payment is lost, because invoice.paid is a separate event.
   Fix: for a refusal other than 402, return "unconfirmed" when after.ok is false. Add a test.

5. #328, minor, test. app/actions/commerce.existing-order.test.ts.
   The fix for an open order that cannot be read is right (commerce.ts:187) but untested.
   Fix: add a case where readOrder returns null and the redirect ends in ?existing=1.

6. #331, owner decision, not a code fault. lib/commerce/figures.ts:75 to 82.
   One kind of order that may need the admin leaves the list: a small goodwill refund on a paid order, then the work canceled, with most of the money still held. It is in no work queue and not under Needs attention. The first review named this as the owner's decision, and it was built on the reviewer's pick. The builder's report does not record an answer.
   A free order with canceled work also leaves the list. That is right, because it can never be cleared. If it used an included review code, the code stays used.
   The other attention reasons are unchanged, so chargebacks, duplicates, mismatches and unsent receipts still show. The dialog does not promise the list for these orders.

7. #327, minor. lib/membership/stripe.ts:1430 with lib/account-tracking/suspension.ts:108.
   isAccountSuspended never throws and answers false when its list could not be read, so a failed read lets the event charge a suspended account. It needs a card added after the decline and shortly before the suspension, so it is rare.
   Fix: in this path read the suspension strictly and throw on failure, before the pay call. The event is then sent again.

THE FIRST REVIEW'S 14 FINDINGS
1. Fixed and tested, through applyNewCard and the action.
2. Fixed and tested for 200 still open, 400, 402, 409, 429, 500 and 503.
3. Fixed and tested as specified. The replacement words are finding 1 above.
4. a and b fixed and tested. c is worded as specified, but see finding 1 above.
5. Fixed. The choice of words is not tested (findings 2 and 3 above).
6. Fixed, and the shared row test covers both kinds. See finding 6 above.
7. Fixed. The test fails without the one day limit.
8. Fixed, no test (finding 5 above).
9. Fixed and tested.
10. Fixed and tested.
11. Fixed and tested.
12. Fixed and tested.
13. Added: either order, both at once, the same event twice, a lost answer, 409 and 429, and paid beforehand.
14. Fixed.

WEBHOOK ANSWERS FOR A NEW CARD ON A DECLINED RENEWAL
- 200: paid, processing, declined (402), held, none, and a 4xx other than 402, 409 and 429.
- 500, sent again by Stripe: no answer, a second 409, 429, 5xx, and any failed read before the charge. If the read after pay shows the invoice paid, the answer is 200 whatever pay said.
- One more try inside the same request: 409 only, after one second, with the same key.
- 500 forever: no. Stripe can replay a stored 500 for the key, but after a day the card is outside the one day limit and the event finishes with 200. Stripe also stops after three days.
- 200 that drops needed work: none found that loses a payment. Where our charge is not made, Stripe's own retry remains, and a payment is recorded by invoice.paid.

DOUBLE CHARGE AND RACES
Nothing found. The key is still renewal-pay:{invoice}:{card} with the same body on both paths. The comparison of the card's created time with past_due_since is unchanged; the one day limit was added beside it. The page return, the event, a double press and a Stripe resend all act on the one open invoice.

DONATION HUNKS IN THE WEBHOOK
No interference found. customer.updated and the renewal events are routed before the dispute branch and never reach donation code. For charge.refunded and charge.dispute events, orders are looked up first by payment, then as a duplicate payment, and a failed lookup answers 500. Donation code runs only when no order matches. It returns null for a payment with no donation row and no donation tag, so a renewal refund that arrives before its order still ends as "no-order" with 200, and the renewal picks it up later as before.
One new behavior: a dispute that matches no order or donation row now needs a Stripe read, and answers 500 until that read works. Before, it was 200. That is the safer answer.

THE TEST DOM PATCHES
They are sound for these tests. Both are made inside order-dialogs.test.tsx, and vitest isolates test files by default (the config does not change that), so no other test is affected. The added timers match a browser. The selector patch returns enabled buttons, inputs and text areas in document order. It leaves out links, selects and tabindex, which these dialogs do not contain.
One limit: this DOM lets a disabled button take focus and a browser does not. After a confirm, the opener is disabled while the work runs, so in a browser focus rests on the page body until the result line takes it. The end state the tests check is still right. Confirm it in the browser pass.

MEMBER WORDS, OTHER STATES
Normal decline, paid, processing, declined with the link, unconfirmed and open dispute: true and plain. The charge is stated before the press, in the alert and as the button's description. The result takes focus and the link follows it.

CHECKS RUN
- vitest on lib/membership, app/actions, lib/commerce, app/admin/orders, app/api/orders, components/membership, lib/donate, the order dialogs and the membership emails: 116 files, 2059 tests passed.
- eslint on the change's files: clean.
- Stripe's public pages on canceling and Smart Retries were read. node_modules has no stripe package, as the first review found.
- No Stripe call, email, database query or browser check. Finding 1 rests on Stripe's documents and this codebase's own comments, so add it to the test mode list: a past due renewal set to stop at the period end, a new card saved, then advance the clock to the next retry.
