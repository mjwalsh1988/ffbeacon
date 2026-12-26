Build report: M-Z03-A (#235, #265, #264, #101, #42, #266, #267, #237, #236)

All nine are built. No migration, no database write. None was already fixed.

Checks: tsc has no error in my files (other builders' files have errors: lib/manager-pulse tests, app/leagues/[league_id]/transactions/page.tsx, lib/faab/multi-league.test.ts at one point). eslint is clean on the commerce folders. vitest on the commerce, orders, actions, email, membership, security, plus and my-beacon folders: 167 files, 2772 tests, all pass. Not checked in a browser or with a screen reader.

#235 One account may hold 3 unpaid, unexpired review orders (MAX_UNPAID_REVIEWS_PER_ACCOUNT in lib/commerce/constants.ts). Membership orders are left out, and a free order is not limited. Checked after the duplicate guard and before the rate limit, and again when reopening an expired order. I also check it when paying an unpaid order that is past its time, which holds no place. The number is the owner's choice.
Files: lib/commerce/orders.ts (countUnpaidReviews), app/actions/commerce.ts.
New sentence: "You have 3 review orders waiting for payment. Pay for one or cancel one under My Beacon, Orders before you start another."

#265 Took the verifier's conditional rollback. If publishing the sections fails, status, delivered_at and started_at go back, only if they still hold what this call wrote. Read-only check: 1 delivered order, 0 without a delivered event.
File: app/admin/orders/actions.ts.
New sentences:
"The changes could not be published. Try again."
"The review could not be published. Nothing changed. Try again."
"The review could not be published, and the order still reads delivered. Publish again, then use Resend delivery email."

#264 The five client calls catch, call unstable_rethrow, and keep the form.
Files: components/commerce/checkout-parts.tsx, coupon-field.tsx, pay-panel.tsx, cancel-order-button.tsx, intake-update-form.tsx.
New sentences:
"The answer did not arrive, so the order may or may not have been placed. Check My Beacon, Orders before you try again."
"The code could not be checked. Try again in a moment."
"The answer did not arrive, so this may or may not have gone through. Reload the page to check before you try again."
"The answer did not arrive, so the order may or may not be canceled. Reload the page to check before you try again."
"The answer did not arrive, so your answers may or may not be saved. Reload the page to check before you send them again."

#101 Late is decided by comparing the two times; days are Eastern calendar days. Late on the same day reads "Overdue".
Files: components/commerce/order-list.tsx, lib/commerce/figures.ts (easternDayNumber exported).

#42 A duplicate, wrong amount or chargeback notice that fails or is skipped writes an internal note (hidden from the customer). No retry.
File: lib/commerce/notify.ts.
Admin only: title "An urgent email to you was not sent"; body '"<subject>" was not sent: <reason>. Check this order and act on it.' (reason "email is not set up on the site" when skipped).

#266 The order read and the review read throw (error page with retry). History and messages failures are logged and said on the page. The second read on the customer page is guarded. Per the common note, other reads in orders.ts no longer answer empty or zero on failure: duplicate check and admin list throw, admin figures throw, customer history and in-progress reviews answer null (said in words), and a customer action on an unreadable order says so.
Files: lib/commerce/orders.ts, components/commerce/order-timeline.tsx, order-sheet.tsx, checkout-form.tsx, app/my-beacon/orders/[order_id]/page.tsx, app/admin/orders/[order_id]/page.tsx, app/actions/commerce.ts.
New sentences:
"Some of this history could not be loaded just now. Reload the page to see all of it."
"Part of this order's history could not be loaded just now, so notes, notices and messages may be missing. Reload the page before you act on it."
"We could not check whether a review of this team is already in progress. Look under My Beacon, Orders before you order."
"We could not load that order. Try again in a moment."

#267 The sender uses the strict address lookup and records "The address could not be looked up". A paid, delivered order whose latest E5 or E12 email failed or was skipped now shows in Needs attention, with the hint "delivery email not sent". It is a second read of order_events, so no new column; the list holds the newest 150. A later successful send removes it. No automatic retry.
Files: lib/commerce/orders.ts (loadFailedDeliveryOrderIds), figures.ts.

#237 A failed or invalid settings read is logged and not kept, and the last good copy (a save counts) stands in. With none, storefront and order actions get store, card, PayPal, Venmo and codes off; the webhook, reconcile and hourly job keep the normal values. This is loadCommerceSettings(admin, { forSale: true }). Owner should agree the store reads closed during such a failure.
Files: lib/commerce/settings.ts, offer.ts, app/actions/commerce.ts, app/actions/membership.ts, app/plus/checkout/load.ts, components/membership/plus-page-data.ts.

#236 The visitor confirmation repeats no name and no message. One address gets at most 3 confirmations a day (key is a sha256 of the lowercased address); over that, only the confirmation is skipped. BEAM part left out. Visitors no longer get a copy of what they sent: tell the owner.
Files: lib/email/guide-emails.ts, app/api/guide/submit/route.ts.
New sentences: "Thanks. We got your message." and "Thanks. We got your question." Removed: "Here is a copy of what you sent us, for your records:" and the quoted message.

Tests added
New: lib/commerce/order-reads.test.ts, lib/email/guide-emails.test.ts, app/admin/orders/publish-delivery.test.ts, components/commerce/dropped-connection.test.tsx, components/commerce/order-timeline.test.tsx.
Extended: figures, notify, settings-load, order-list, guide submit route, order page, commerce.existing-order. Other commerce action tests got the two new functions in their mocks.
No test for the checkout form's in-progress sentence or the admin order page sentence.

Noticed, not fixed
- Admin order actions still use readOrder, so a failed read says the order was not found.
- customerEmailFor (membership emails) still uses the lenient lookup, so a failed lookup there still reads as no address.
- The privacy page says nothing about the hashed address kept for the daily confirmation limit; check it with the #245 wording.

Review fixes (review-M-Z03-A.md, findings 1 to 11, and the order page half of #43)

1. Publish: with delivered_at set and no "delivered" event, a retry is the first delivery and sends E5; a failed event read writes nothing. Needs attention also lists paid, delivered review orders from the last 30 days with no "delivered" event (under the hint "delivery email not sent"). New: "The order's history could not be read. Try again." Changed: "The review could not be published, and the order still reads delivered. Publish again."
2. countUnpaidReviews returns total and reported; reported orders still count. When all are reported: "You have 3 review orders with a payment we are still confirming. You can order another once one is confirmed."
3. A failed settings read with no good copy is tried once more before the fallback.
4. "The review may not have been published. Publish again." replaces "Nothing changed".
5. An unread chargeback count is passed as null; the owner's paid email says "Other open chargebacks could not be checked."
6. Optional part not built beyond finding 1b: a delivered order with a "delivered" event and no E5 event at all is still not listed.
7. "The answer did not arrive, so your answers may or may not be saved. Copy them, then reload the page to check before you send them again."
8. The address key is an HMAC with the IP salt (new hashPrivateValue in lib/rate-limit-actor.ts, purpose "guide-confirmation"); a failure skips only the confirmation.
9. Left as it is, as the review says.
10. The publish test checks the rollback conditions; render tests added for the checkout form and admin order page sentences.
11. Doc comment merged, double blank line removed, long comment line wrapped.

#43 order page (app/admin/orders/membership-order-reads.ts; the page draws it with no change): shows while a code_not_issued event exists, the order is paid, its access is not revoked and no coupon has source_order_id for it. The recorded event itself is no longer listed. Title: "This order includes a team review code that was not made". Text: "The review product is missing or switched off. Switch it back on, and the hourly check makes the code if the payment was in the last 30 days. After that, create a code for this member under Orders, Coupons. If you have already done that, nothing more is needed."

Checks: 170 test files, 2805 tests with one failure in the new checkout form test, then fixed; that test with the commerce, actions, admin orders and guide folders: 56 files, 775 tests pass. tsc and eslint clean for these files. No DATABASE STEP.

Second review fixes (review-M-Z03-A-second.md)

1. Re-send reads the "delivered" event first and sends nothing without it (or when it cannot be read). On the order page a half-finished delivery shows the button "Publish again" (described by the sentence below, result announced by the existing status), with no update checkbox and no re-send button. Files: app/admin/orders/actions.ts, app/admin/orders/[order_id]/page.tsx, components/admin/deliverable-editor.tsx.
New: "The last publish did not finish. Publish again to show the review and email the customer." and "This delivery was not finished. Publish the review, which also sends the email."
2. When the "delivered" event does not save, no email is sent. New: "The review is published, but the delivery could not be recorded, so no email was sent. Publish again."
3. No change, as asked.
4. The rollback also requires payment_status paid.
5. A failed or missing network count on the contact form answers with the existing 503 and saves and emails nothing (app/api/guide/submit/route.ts, part of this batch).

Checks: commerce, email, actions, admin orders, components commerce and admin, guide and my-beacon folders: 104 files, 1133 tests pass. tsc and eslint clean for these files. Not checked in a browser or with a screen reader.
