# Build report: BUG-PLUS-EXPIRY

Date: 2026-12-26. Nothing committed or staged. No database or Stripe write, no migration.

## Owner decisions built

Confirmed by the site owner on 2026-12-26:
- The terms rule is the rule. The terms sentence prints the same words and its effective
  date is unchanged.
- The new sales and checkout sentences are approved.
- Widened: every coupon or code expires at the end of its expiry day, 11:59 PM Eastern,
  never at 12:00 AM. This covers admin coupons as well as included review codes.

## Database, read only

public.coupons holds 0 rows (0 with an expiry) and there are 0 membership orders. No
stored expiry needs correcting. No DATABASE STEP.

## Writers, checks and displays of an expiry

Writers of coupons.expires_at (all two of them):
- Included review codes: lib/membership/perk-codes.ts, through reviewCodeExpiry.
- Admin create and edit: components/admin/coupons-manager.tsx, then couponInputSchema and
  saveCoupon in lib/commerce/coupons.ts.

No extension control, script or SQL function writes a coupon expiry, and nothing sends an
expiry to Stripe. Other code only switches is_active.

Checks: evaluateCoupon (checkout, preview, reopen), listPerkCodes, the missed code email
(perk-email.ts) and admin analytics. All four now call couponHasExpired, which compares the
stored moment only: accepted through it, refused after. The last two used to count the
exact millisecond as expired. The database trigger checks no date, as before.

## Files changed and what each does

- lib/commerce/coupon-expiry.ts (new): the one end-of-day rule and the one expiry check.
- lib/membership/review-code-life.ts (new): a review code's end date and the words for it.
- lib/membership/perk-codes.ts: uses both. perkCodeExpiry is removed.
- lib/commerce/coupons.ts: the server rounds any posted expiry up to the end of its
  Eastern day.
- components/admin/coupons-manager.tsx: the end is now a date, not a date and time.
- lib/membership/perk-email.ts, lib/membership/analytics.ts: the shared expiry check.
- lib/membership/plus-page.ts: the sales paragraph states the terms rule.
- lib/legal/membership-facts.ts, app/terms/page.tsx: the terms sentence comes from the
  shared words. Same text on the page.
- lib/membership/checkout.ts, components/membership/checkout-copy.ts, checkout-form.tsx,
  checkout-plan-field.tsx, checkout-review-field.tsx: the expiry is said once per section,
  under the radios and outside their labels, and describes the group.
- components/commerce/checkout-parts.tsx: comment only.
- app/admin/membership/settings/date-change.ts: the warning and the question mention codes
  already sent.
- lib/email/order-emails.ts: email E14 no longer says "free" for a review that was added.
- docs/beacon-plus-design.md, docs/beacon-plus-plan.md: the new rule.
- Tests: new coupon-expiry.test.ts, review-code-life.test.ts, review-code-rule.test.tsx,
  coupons-manager.expiry.test.tsx. perk-code-expiry.test.ts deleted (replaced). Updated:
  plus-page, checkout-copy, checkout-form, bought-ahead, fulfillment, maintenance,
  membership-facts, order-emails and settings actions tests.

## Text for the owner to see

Approved already.

Sales page, before February 1, 2027:
"A season pass at full price comes with one Basic Review. A yearly plan comes with one
Premium Review. We email you a code after you pay, and you order the review with it when
you want it. The code works once, on any one of your teams. It expires 12 months after we
issue it, or after Beacon Plus starts if that is later. Beacon Plus starts on February 1,
2027. You get a new code each time the plan renews."
From February 1, 2027 the expiry part is: "It expires 12 months after we issue it."

Checkout, before the start date:
"The review code expires 12 months after we issue it, or after Beacon Plus starts if that
is later. Beacon Plus starts on February 1, 2027."
After: "The review code expires 12 months after we issue it."

Not yet seen by the owner unless the coordinator has shown them.

Email E14 for an added review:
- Subject: "Order FFB-100001: your Basic Review code"
- Heading: "Your team review code."
- "You added one Basic Review to your membership. It is a team review written by hand.
  This code takes the full price off."
- Preview line: "Code PLUSXXXX, for the review you added to your membership."

Admin, membership settings date warning and question:
"Review codes already sent keep their end date."
When the start moves later, or the saved date cannot be read, the question adds:
"The terms count a code from the new date when that is later, so give each unused code a
later end under Orders, Coupons."

Admin, coupon form:
- Label: "Last day, Eastern, optional" (was "Expires at, Eastern, optional")
- Hint: "The code works until 11:59 PM Eastern on this day."

Dates now read, for a code bought today: "Expires: Feb 1, 2028, 11:59 PM EST", "Works on
one team through February 1, 2028." and "Use it by Feb 1, 2028."

## Checks run

- npm run typecheck: passes.
- eslint on the changed files: no errors or warnings.
- vitest on lib/membership, lib/legal, lib/email, lib/commerce, lib/security,
  components/membership, components/admin, components/commerce, app/plus, app/terms,
  app/admin/membership, app/admin/orders, app/actions: 180 files, 2873 tests pass.
- vitest on the guard and naming tests: 11 files, 71 tests pass.
- Edges covered: 11:30 PM Eastern, February 29, end of a shorter month, both daylight
  saving days, late redemption on the last day and refusal after.

## Not checked

- No browser or screen reader pass. The live pages and the Stripe dashboard text.
- The full test suite and npm run build (left to the gate).

## Follow up

- Unpushed commit e224b1c1 (count from the day a code is made) must ship with this.
- An admin can no longer end a coupon partway through a day. That follows the rule.
- Left alone, as the review advised: the terms' "yearly replaces" sentence against a kept
  add-on code, and "one payment" taglines on the season and yearly products.

## Review fixes

From review-BUG-PLUS-EXPIRY.md, all three applied.

1. An end date that cannot be read is no longer saved as "no end". The coupon form refuses
   it, marks the field and puts focus on it, including a half typed date. The server schema
   refuses it too. An empty field still means no end. Files: components/admin/coupons-manager.tsx,
   lib/commerce/coupon-expiry.ts, lib/commerce/coupons.ts.
   The input has min 2000-01-01 and max 9999-12-30, not 9999-12-31: the end of December 31,
   9999 Eastern is already year 10000 in UTC, which cannot be stored.
   New admin sentence: "Enter the last day as a real date, or leave it empty for no end."
2. The drift test now also reads the checkout labels and code note, the /plus FAQ and email E14
   (included and added), and fails on a length in days, weeks, "half a year" or "a year" that
   does not match the function.
3. Tests show that saving an untouched coupon keeps the stored moment, twice over.

Checks: typecheck passes, eslint clean on the changed files, 132 files and 1998 tests pass
(lib/commerce, lib/membership, lib/email, components/admin, components/membership,
app/admin/orders), guard and naming tests pass. No browser or screen reader check.

## Second review fixes

From review-BUG-PLUS-EXPIRY-second.md, both applied.

1. An unpaid card order for a review now has the same 24 hour limit as a membership, through
   the same cardDeadline in lib/membership/order-age.ts. Inside it the payment page reopens and
   its session is clamped to the limit. Past it, an unpaid order is closed (which frees its use
   of the code), an expired one stays closed, and neither can be switched to PayPal or Venmo.
   The new order checks the code on the server. PayPal and Venmo orders keep their own window.
   Files: app/actions/commerce.ts, lib/membership/order-age.ts.
   New reader-facing sentence: "This order is more than 24 hours old, so it can no longer be
   paid. Start a new order from {the place the order came from}."
   This applies to every unpaid card review order, with or without a code. An old expired order
   still shows its pay button; pressing it gives that sentence.
2. A start date that cannot be read is refused in the form (message tied to the field) and on
   the server, and no longer means starts now. An empty field still does. An end before the
   start is refused in the form, on the end field, as the server already did.
   Files: components/admin/coupons-manager.tsx, lib/commerce/coupon-expiry.ts,
   lib/commerce/coupons.ts.
   New admin sentence: "Enter the start as a real date and time, or leave it empty to start now."
   Now also shown beside the end field: "The end must come after the start."

Tests: both sides of the 24 hours, the expired code on the new order, the start and end cases.
lib/commerce/stripe.test.ts got a created_at on its test order, which every real order has.

Checks: typecheck passes, eslint clean on the changed files, 173 files and 2860 tests pass
(app/actions, lib/commerce, lib/membership, lib/email, lib/security, components/admin,
components/commerce, components/membership, app/admin/orders, app/api/orders), guard and
naming tests pass. No browser, screen reader or live Stripe check.

## Third review fixes

From review-BUG-PLUS-EXPIRY-third.md, both applied.

1. A card review order past 24 hours no longer offers to open a new payment page. The order
   page decides it on the server (isPastCardDeadline) and the pay panel shows, in place of the
   sentence and the pay and switch buttons, with Cancel kept:
   "This order is more than 24 hours old, so it can no longer be paid. Start a new order from
   your Game Plan." (or "the trade calculator.")
   Link: "Start a new order", to the review checkout of the same team or trade.
   It is plain page text, so it is read once. The "could not open the payment page, try again"
   notice is left out in that state. Memberships are unchanged.
   The timeline title is now "The payment page expired." (it is also used for memberships).
   Files: components/commerce/order-sheet.tsx, pay-panel.tsx, lib/commerce/order-notice.ts
   (exports one constant), lib/commerce/reconcile.ts, new pay-panel-closed.test.tsx.
2. The comment in lib/commerce/stripe.ts now says card order.

Noticed, not changed: the Progress section of an unpaid order past 24 hours still reads
"Waiting for your payment." until the hourly job or a pay action closes it.

Checks: eslint clean on the changed files; 111 files and 2067 tests pass (app/actions,
lib/commerce, lib/membership, components/commerce, app/my-beacon/orders, app/admin/orders,
app/api/orders); guard and naming tests pass. npm run typecheck reports one error, in
components/admin/brief-desk/relays-manager.test.tsx, which belongs to the other piece being
built and was not touched. No browser or screen reader check.
