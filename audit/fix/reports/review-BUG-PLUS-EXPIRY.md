# Review: BUG-PLUS-EXPIRY

Date: 2026-12-26. Review only: no source file, database row or Stripe object was changed.

Verdict: approve. 0 high, 0 medium, 3 low. Finding 1 is worth fixing before the push because it
can leave a coupon with no end. The other two are test gaps.

## Findings

### 1 (low). An end date the form cannot read is saved as "no end", with "Saved."
components/admin/coupons-manager.tsx:121 and lib/commerce/coupon-expiry.ts:22-27.

endOfEasternDateIso returns null both for an empty date and for one it cannot read. The form posts
that null, and null means the coupon never expires.

Failure case: the date input has no max, and Chrome lets a year have more than four digits. An admin
types 20270 for the year. The input's value is "20270-02-01", the function returns null (I ran
it), the server accepts null, and a 100 percent coupon is saved with no end. On an edit, the
existing end is removed. The only sign is "no end" in the row's text. The old date and time
input had the same hole, so this is not a regression.

Fix: put max="9999-12-31" on the input, so the browser's own check stops the save. Also refuse in
submit when expiresAt is not empty and endOfEasternDateIso(expiresAt) is null. A test for
"20270-02-01" belongs in coupon-expiry.test.ts or the form test.

### 2 (low). The drift test misses a second rule in some places and in some words
lib/membership/review-code-rule.test.tsx:54-76 and :97-101.

It does what the required change 3 asked. I ran its two patterns on sample sentences:
- the old sales sentence: fails, as it should
- the right sentence plus "The code is good for 6 months.": fails, as it should
- the right sentence plus "The code is good for half a year.": passes
- the right sentence plus "It stops after 180 days.": passes

It also reads only the one new checkout paragraph, built from a made-up plan choice. A second rule
added to REVIEW_CODE_NOTE (checkout-copy.ts:47), to the FAQ answers on /plus or to email E14 would
pass. No such sentence exists today.

Fix: add to the same loop a check that each text has no other length of time, for example
/\b(half a|one|a|\d+) (year|week|day)s?\b/i, after checking it against the current sales text and
terms section. Read REVIEW_CODE_NOTE, the FAQ answers and the E14 text with a check that they state
no length for a code.

### 3 (low). No test covers an edit that leaves the date alone
components/admin/coupons-manager.expiry.test.tsx:24-30.

The test checks the shown date, and coupon-expiry.test.ts checks each function. Nothing joins
them: stored value, form date, posted value, server value. The behavior is right today (see
below), so this only guards a later change.

Fix: in coupon-expiry.test.ts, for the five stored values already there, expect
endOfEasternDayIso(endOfEasternDateIso(isoToEasternLocal(stored).slice(0, 10))) to equal stored.

## Confirmed

Writers
- Two writers set coupons.expires_at: perk-codes.ts:155 and saveCoupon (coupons.ts:201). Both go
  through endOfEasternDay. I searched app, lib, components, scripts and the coupon, order and
  membership migrations. Every other coupon write found only switches is_active. No Stripe coupon
  or promotion code is created in code.
- The server rounds whatever is posted, so a request that skips the form gets the same rule.
- I ran every day from 2026 through 2035 through stored value, form and server three times over. No
  day moved, and every end is 23:59:59.999 Eastern.
- The form's arithmetic uses Eastern time and never the device's zone.

Enforcement
- createOrderAction, previewCouponAction, the review reopen check, both membership actions and the
  expired membership reopen all call resolveCoupon on the server, which compares the stored moment.
  It accepts at 59.999 and refuses one millisecond later.
- The discount and price are worked out again on the server. The only posted amount is
  expectedCents, which is compared and not trusted.
- The webhook and the renewal code do not check a code's expiry. An order still inside its payment
  window keeps the price it was placed at. Both are as before.
- Live table: no check constraint or index on expires_at. The one database function that mentions
  coupons is orders_enforce_coupon_limits, which was found before to check no date. 0 coupons and
  0 membership orders, so nothing stored needs repair.
- Analytics, the missed email job and the member's code list use the shared check. No reader
  compares dates only.

Dates
- February 29, shorter months, both clock changes, 11:30 PM Eastern and a moved start date all have
  expected values typed by hand, and they are right.
- Moving the start date: the hint and the question both say sent codes keep their end. The question
  adds the terms shortfall and where to fix it when the date moves later or the saved date cannot be
  read, as the review required.
- Commit e224b1c1 passes the time the code is made, and reviewCodeExpiry counts from it. They agree
  and must ship together.

Wording
- The terms sentence prints the same words as origin/main, and the existing test that pins it is
  unchanged. This piece does not touch the effective date. It reads December 25, 2026 against
  December 24 on origin/main because of earlier unpushed commits that changed other terms text.
- Sales and checkout match the approved sentences, before and after the start date, for 1, 9 and 12
  months.
- E14 is true for an included review, a paid add-on and an add-on that cost 0.
- New text is plain ASCII.

Accessibility
- The checkout sentence is outside every label and is the description of the fieldset, once per
  section. With a reduced pass and yearly both on screen it appears in two sections, each for its
  own code. The tests cover this.
- It is not a live region, so the checkout still makes its one total announcement.
- The admin date field has a label, a tied hint and a height of at least 44 px. Nothing is said by
  color alone.

Checks run
- npm run typecheck: passes.
- eslint on lib/commerce, lib/membership, lib/legal, lib/email, components/membership,
  app/terms, app/admin/membership/settings and the changed admin and checkout files: clean.
- vitest on the areas asked for, plus the coupon form test: 115 files, 1917 tests pass.

## Not checked

- No browser or screen reader pass. The Chrome year behavior in finding 1 is from knowledge of the
  browser; the null result was run.
- The drift test was not run against an edited page. The reviewer rules forbid source edits and
  other builders are in the tree, so I ran its patterns on sample sentences outside the project.
- The full suite and the build.
