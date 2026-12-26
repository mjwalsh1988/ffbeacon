# Review: investigation and fix design for when a review code expires

Date: 2026-12-26. Reviews audit/fix/reports/investigate-plus-review-code-expiry.md.
Read only. "Local" is main, "live" is origin/main in git.

Verdict: build with changes. The facts and the expiry function are right. Make the six
changes in section 1. No high findings, 2 medium, 5 low.

Assumes the owner's answers are: the terms stay word for word, and a code works through the
end of its last Eastern day.

## 1. Changes to the design

### Change 1 (medium). Checkout: say the expiry once per section, outside the radio labels
components/membership/checkout-plan-field.tsx:24-38, checkout-review-field.tsx:38-68 and :80-94.

The design puts the rule in REVIEW_CODE_NOTE, which sits inside each `<label>`. The whole label
is the control's accessible name. With season and yearly on screen, a screen reader user would
hear about 30 extra words, the same ones, on each of two radios, and again on each add-on.

Build instead:
- Leave REVIEW_CODE_NOTE as it is, inside the labels.
- Add `givesCode: boolean` to PlanChoice. planChoice sets it true only in the branch that writes
  "Comes with a code for one ...". The override at checkout-form.tsx:326-327 sets it false.
- In CheckoutPlanField, when any choice has givesCode, print one paragraph under the radios and
  pass its id as describedBy on the Fieldset (the prop exists; widen its comment).
- In CheckoutReviewField do the same: always for the reduced pass, and for a free membership only
  when addOnOffers is not empty.
- The paragraph is quote.reviewCodeLife, from reviewCodeLifeSentence(settings, now, "The review
  code"). Before the start date:
  "The review code expires 12 months after we issue it, or after Beacon Plus starts if that is
  later. Beacon Plus starts on February 1, 2027."
  From the start date: "The review code expires 12 months after we issue it."

### Change 2 (medium). The admin note does not cover finding C as written
app/admin/membership/settings/date-change.ts:44 and :63-94.

"Review codes already sent keep their end date." is true, but moving the start later leaves those
codes short of the terms, and the admin is not told. Example: a code issued January 10, 2027 ends
February 1, 2028. Move the start to March 15, 2027 and the terms promise March 15, 2028.

The design also names only :44, the hint beside the field. The question the admin must agree to
is built at :63-94 and would say nothing.

Build instead:
- soldPeriodsWarning (:44): add the sentence "Review codes already sent keep their end date."
- dateChangeQuestion: push the same sentence in every branch. When `from` is null or `to` is
  later than `from`, follow it with:
  "The terms count a code from the new date when that is later, so give each unused code a later
  end under Orders, Coupons."
- Test both directions in actions.test.ts beside :147 and :158.
Orders, Coupons can already edit that date (components/admin/coupons-manager.tsx:98 and :120).
Moving codes automatically is not worth building now: no codes exist.

### Change 3 (low). Make the drift test able to catch a second rule
As designed it fails on the old sentence, on a missing rule, on a different month count, and on a
changed function. It misses a page that keeps the right sentence and adds another, such as "The
code is good for 6 months." Add:
- In reviewIncluded, the checkout paragraph and the terms' "The included team review" section,
  expect exactly one match of /\d+ months?/. Cut the terms to that section first: the liability
  section and others speak of months.
- Work out the expected day in the test with its own calendar arithmetic, not addMonthsEastern or
  reviewCodeExpiry.
- Before the start date, use issue dates on both sides of the start. With only later ones, a page
  that wrongly shows the short form would pass.
- Extend the source scan: "after we issue it" may appear only in review-code-life.ts and tests.
  The admin help text says "after it is issued", so it is not caught.
- Read the checkout rule from the new paragraph, not from planChoice().review (change 1).

### Change 4 (low). Sales page wording
"The code works once, for any one team of yours" is clumsy. Use:
"The code works once, on any one of your teams."
The full paragraph before the start date:
"A season pass at full price comes with one Basic Review. A yearly plan comes with one Premium
Review. We email you a code after you pay, and you order the review with it when you want it. The
code works once, on any one of your teams. It expires 12 months after we issue it, or after Beacon
Plus starts if that is later. Beacon Plus starts on February 1, 2027. You get a new code each time
the plan renews."
From the start date, the expiry part is "It expires 12 months after we issue it."
Keep "You get a new code" only when card payments are on, as :382 does now.

### Change 5 (low). Fix email E14 for a review that was added
lib/email/order-emails.ts:691-728. Include it in this piece: it is the same email, and "free" is
false to someone who paid. The report's test (reviewAddOnCents above 0) is not enough, because the
admin's add-on discount can bring the price to 0. Use includesFreeReview(order.context) from
lib/membership/perks.ts:36, which checks the kind as well. When it is false:
- Subject: "Order FFB-100001: your Basic Review code"
- Heading: "Your team review code."
- Intro: "You added one Basic Review to your membership. It is a team review written by hand. This
  code takes the full price off."
- Preview line: "Code PLUSXXXX, for the review you added to your membership."
An included review keeps today's words. Test an included review, a paid add-on and an add-on that
cost 0.

### Change 6 (low). Small corrections to the file list
- docs/beacon-plus-plan.md:24 also says "valid 12 months" with no starting point. The report
  missed it. It is an internal plan and may stay, or take the same rule.
- Finding B's fix should be stated in the new function's comment as an owner decision with its
  date, beside the two that move there.

## 2. Facts checked

- /plus, local plus-page.ts:375-381 and live :361-367: as quoted. The reader's report is right.
- /terms, local :638-646 and live :631: as quoted. EFFECTIVE_DATE is December 25, 2026.
- Email E14, account page, order page, admin member page, admin settings help and the coupon
  refusal: as quoted. Checkout states no expiry.
- The current code follows the terms. I ran it with the live start date:

  Issued today: ends Feb 1, 2028, 12:00 AM EST
  Issued January 31, 2027: ends Feb 1, 2028, 12:00 AM EST
  Issued February 1, 2027, noon: ends Feb 1, 2028, 12:00 PM EST
  Issued August 1, 2027, noon: ends Aug 1, 2028, 12:00 PM EDT

- Database: 0 coupons of any kind and 0 membership orders. The stored start date is 2027-02-01 and
  no perks are stored, so 12 months is the code default.
- e224b1c1 is on local main only. It changes the call from order.paid_at to the time the code is
  made. Live still counts from payment, so finding A is right and that commit must ship.

Other places searched: app, components, lib, public, scripts, docs/beacon-plus files, llms files
and the products and guide_entries rows. Only docs/beacon-plus-plan.md:24 was missed.

## 3. The expiry function at the edges

I ran the proposed calculation. Every result is the last millisecond of the right Eastern day:

  Issued 11:30 PM EDT, August 1, 2027: August 1, 2028
  Issued 11:30 PM EST, December 31, 2027: December 31, 2028
  Issued February 29, 2028: February 28, 2029 (2029-03-01T04:59:59.999Z)
  Issued August 31, 2027, 6 months: February 29, 2028
  Issued January 31, 2028, 1 month: February 29, 2028
  Landing in the hour skipped on March 12, 2028: March 12, 2028, 11:59 PM EDT
  Landing on the clock change of November 7, 2027: November 7, 2027, 11:59 PM EST
  Start moved to March 15, 2027, issued before it: March 15, 2028

- 23:59:59.999 breaks nothing. The coupons table has no check or index on expires_at. evaluateCoupon,
  listPerkCodes, analytics and the missed-email job compare instants. The date formatters print the
  right day.
- If the admin opens and saves a code under Coupons, the form keeps minutes only, so the end becomes
  11:59:00 PM. The day is still right. No change needed.
- Redemption is enforced on the server. The function sets the stored date once, and resolveCoupon
  checks that date in the preview, the create action and the reopen check. The database trigger
  checks the lock and the use limits, not the date. That is as before and is acceptable.
- fulfillment.test.ts:609 becomes 2028-04-11T03:59:59.999Z, as the report says.
- The terms print the same words, so the effective date stays. membership-facts.test.ts:213-221
  pins them. The "has an expiry date" fallback must stay.
- The new module has no server-only import and makes no import cycle.

## 4. The other disagreements

- "Any team of yours" on /plus: fixed by change 4.
- Email E14: fix now (change 5). It needs no owner decision beyond seeing the words.
- "Yearly's code replaces an unused season pass code": leave it. The terms section is about the
  included review, and the terms already treat an added review separately (page.tsx:595-596). The
  member keeps what they bought. Saying so in the terms would change the text and its date, so that
  is the owner's choice and not part of this piece.
- "One payment" beside "Renews": these are the taglines of the season and yearly products, not
  their descriptions, which are empty. I found no public page that prints them. They are rows the
  owner can edit in admin, so leave them to the owner.

The owner should see before release: the sales paragraph, the checkout paragraph and the E14 words.

## 5. Not checked

- The live pages in a browser, and text saved in the Stripe dashboard.
- The design's tests, which do not exist yet. The four existing test files nearest to this
  (perk-code-expiry, plus-page, membership-facts, checkout-copy) pass today, 69 tests.
