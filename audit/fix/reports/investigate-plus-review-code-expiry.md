# Investigation: when a Beacon Plus review code expires

Date: 2026-12-26. Read only: no code, database or Stripe change was made.
"Live" below means origin/main at b9b04002. Local main is 92 commits ahead, all
unpushed. The live pages could not be read directly: ffbeacon.com answered 429 to
/plus, /terms and /llms-full.txt, so the live wording is taken from origin/main and
the live settings row. None of the files that state the rule have uncommitted edits.

## 1. Answer in short

- The terms state the rule in full, and it is the right one: 12 months from the
  later of the day we issue the code and the day Beacon Plus starts.
- The sales page states only half of it: 12 months counted from February 1, 2027.
  That is right for anything bought today and wrong for a code issued after that
  date. It says this only until February 1, 2027. From then on it says "for 12
  months" with no starting point.
- The code follows the terms. A code issued August 1, 2027 expires August 1, 2028,
  not February 2028.
- No member is affected. There are 0 included review codes and 0 membership orders.
- So the reported conflict is copy only. Two small faults in the logic or display
  were found beside it (section 4). One is already fixed in an unpushed commit.

## 2. Every place that states the expiry

Same live and local unless noted.

1. Sales page, "The review that comes with it".
   lib/membership/plus-page.ts:374-386 (live :361 and :367), shown by
   components/membership/plus-page-view.tsx:110. Today it reads:
   "A season pass at full price comes with one Basic Review. A yearly plan comes with
   one Premium Review. We email you a code after you pay, and you order the review
   with it when you want it. The code works on any team of yours for 12 months,
   counted from February 1, 2027, the day Beacon Plus starts. You get a new one each
   time the plan renews."
   From February 1, 2027 the middle becomes: "The code works on any team of yours for
   12 months."
   The renewal sentence makes the problem worse: read as written, a renewal code
   would also count from February 1, 2027.
   This text came in with cc72617a on 2026-12-24.

2. Terms, section 9, "The included team review". app/terms/page.tsx:636-646 (live
   :629-635), figure from lib/legal/membership-facts.ts:58:
   "The code works once, only on your account, and expires 12 months after we issue
   it, or after Beacon Plus starts if that is later."
   When the settings cannot be read: "... and has an expiry date."

3. Review code email (E14). lib/email/order-emails.ts:702 and :705. It states no rule.
   It prints the stored date of that code: "Expires: Feb 1, 2028, 12:00 AM EST" and
   "Nothing is ordered yet. You place the review order yourself, whenever you want it
   before the code expires."

4. Membership page in My Beacon. components/membership/member-review-rows.ts:59 and :73,
   stored date: "Works on one team through February 1, 2028." and "Expired {date}."

5. Order page, customer and admin. components/commerce/included-review-state.tsx:33 and
   :38, stored date: "Good for one Premium Review. Use it by Feb 1, 2028." and
   "Expired on {date}."

6. Admin member page. app/admin/membership/[user_id]/page.tsx:273:
   ". Expires {date and time}".

7. Admin settings. components/admin/membership-settings-form.tsx:262 (live :231):
   "How long a new code works after it is issued, or after Beacon Plus starts if that
   is later. Codes already sent keep their end date." Correct.

8. Coupon refusal at checkout. lib/commerce/coupons.ts:67: "That code has expired."

9. Internal document. docs/beacon-plus-design.md:329-331: "We email you a code after you
   pay, it works on any team of yours for 12 months, and you get a new one each time
   the plan renews."

Places that mention the code and give no expiry at all:

- Checkout, before payment. components/membership/checkout-copy.ts:47, shown at :94 and
  in checkout-review-field.tsx:65 and :91: "We email you the code, and you order the
  review when you want it." A buyer is not told at checkout that the code expires.
- Game Plan page. components/commerce/review-offer-section.tsx:83: "Your Premium Review
  is included in your membership. Use code {code} at checkout."
- Welcome note. components/membership/member-welcome.tsx:49.

No expiry statement was found in: the /plus FAQ and its structured data, page metadata,
the membership emails, the Stripe page text, the privacy page, lib/llms (llms.txt and
llms-full.txt), the About and Contact pages, the guide_entries rows and the products rows.

## 3. What the code does

- Issued in lib/membership/perk-codes.ts, issuePerkCodeForOrder (:90), called by
  lib/membership/fulfill.ts:89 after a payment, and locally also by the hourly check at
  lib/membership/maintenance.ts:579.
- Computed by perkCodeExpiry (:60-64): the later of the date given and programStart,
  plus perks.validMonths, in Eastern time.
- Stored in coupons.expires_at (table from migration 0350, one code per order through
  source_order_id from 0398).
- Enforced in evaluateCoupon, lib/commerce/coupons.ts:66, for every use of a code through
  resolveCoupon. No SQL function checks it. The value of the code is 100 percent off
  one review product, one use, one account.
- "Launch" is a setting, membership_settings.settings.programStartsOn, with a code default
  of 2027-02-01. The stored row says 2027-02-01. It has no perks entry, so 12 months comes
  from the code default (lib/membership/default-settings.ts:71).

Dates from running perkCodeExpiry locally with the live setting:

- Issued today: Feb 1, 2028, 12:00 AM EST
- Issued January 31, 2027: Feb 1, 2028, 12:00 AM EST
- Issued February 1, 2027 at noon: Feb 1, 2028, 12:00 PM EST
- Issued August 1, 2027 at noon: Aug 1, 2028, 12:00 PM EDT

Stored rows: 0 coupons with a source_order_id, 0 orders of kind membership in any status.
There are no issue or expiry dates to list.

## 4. Is there a bug as well as the copy

Finding A, live only, already fixed locally. The live function counts from the time the
order was PAID (live perk-codes.ts:48-51 and its caller), and the terms count from the
time the code is ISSUED. The two are normally the same moment. When a code is made late,
the live site gives less time than the terms promise. The live hourly check looks back 30
days (LOOK_BACK_DAYS in live maintenance.ts:84), so about 30 days is the usual limit.
Unpushed commit e224b1c1 counts from the day the code is made. Nothing more to build; it
needs to ship.

Finding B, live and local. The last day shown does not work. A code counted from the start
date ends at midnight at the START of February 1, 2028, while the membership page says
"through February 1, 2028" and the order page says "Use it by Feb 1, 2028". A member who
tries on February 1 is refused. Every code bought before launch would have this. For later
codes the last day stops at the time of day the code was made. The email shows the exact
time, so it is accurate.

Finding C, an edge case in admin. If the start date is moved later after codes are sold,
those codes keep an end date counted from the old start, which is short of the terms. The
date question in app/admin/membership/settings/date-change.ts does not mention codes. No
codes exist, so there is nothing to repair.

No path was found that makes an included code with no expiry.

## 5. Other disagreements noticed

- /plus says the code "works on any team of yours". The terms and account page say it works
  once, on one team. The new sentence below fixes this.
- Email E14 always says "Your free team review" and "Your membership includes one free
  Basic Review". A buyer of a reduced season pass who paid for the review as an add-on
  gets the same words (order-emails.ts:696-698 does not look at reviewAddOnCents).
- The terms say yearly's code replaces an unused season pass code. The code keeps one that
  was bought as an add-on (perk-codes.ts:211-214). The member gets more than the terms say.
- The season pass and yearly product descriptions say "one payment", and their feature
  lists say they renew.
- Prices are read from the products table. Refund, cancel and renewal wording agrees
  between /plus and /terms.

These are outside the reported fix except the first.

## 6. Decisions for the site owner

Decision 1. Which rule is the promise?

- Choice A, my pick: keep the terms as they are and correct the sales page. Codes last 12
  months from the day we send them, or from the day Beacon Plus starts if that is later.
  The legal text does not change by a word, and the code already does this.
- Choice B: make the sales page's sentence the rule, so every code ends February 1, 2028.
  This cuts a promise in the terms and would leave a code sent in January 2028 with a few
  weeks. Not recommended.
- No code has been issued, so neither choice changes anything a member holds.

Decision 2. Should a code work through the end of its last day?

- Choice A, my pick: yes. A code sent today would work until 11:59 PM Eastern on February 1,
  2028. The account page, order page and email then all agree. Members get up to one extra
  day, and the terms are still kept.
- Choice B: leave the time as it is and show the exact time on the account and order pages,
  as the email does.

The checkout note in section 7 adds the expiry before payment. It is new wording at the
point of sale, so the owner should see it too.

## 7. Fix design (assumes choice A on both)

### 7.1 One source of truth: new file lib/membership/review-code-life.ts

Pure, no node or server-only imports, because checkout copy is used in the browser.

    /** The last moment an included review code works: the end of its last Eastern day. */
    export function reviewCodeExpiry(issuedAt: Date, settings: MembershipSettings): Date {
      const opens = programStart(settings);
      const from = opens.getTime() > issuedAt.getTime() ? opens : issuedAt;
      const day = addMonthsEastern(from, settings.perks.validMonths);
      return new Date(easternAddDaysAt(day, 1, 0) - 1);
    }

    /** The rule in words. The terms always use the full form. */
    export function reviewCodeLifeWords(settings: MembershipSettings, form: "full" | "open"): string {
      const months = settings.perks.validMonths;
      const life = `expires ${months} ${months === 1 ? "month" : "months"} after we issue it`;
      return form === "full" ? `${life}, or after Beacon Plus starts if that is later` : life;
    }

    /** For the sales page and checkout: short once the program is open, dated before. */
    export function reviewCodeLifeSentence(settings: MembershipSettings, now: Date): string {
      const opens = programStart(settings);
      if (now >= opens) return `It ${reviewCodeLifeWords(settings, "open")}.`;
      return `It ${reviewCodeLifeWords(settings, "full")}. Beacon Plus starts on ${formatEasternLongDate(opens.toISOString())}.`;
    }

easternAddDaysAt is in lib/relays/eastern-time.ts:99. The stored value ends in 23:59:59.999
Eastern, so the existing date formatters print the right day with no display change.
Under decision 2, choice B, return `day` and change the two display lines instead.

### 7.2 Files to change

1. lib/membership/perk-codes.ts:54-64. Delete perkCodeExpiry, keep the two owner-decision
   notes on the new function, and call reviewCodeExpiry at :167. Drop the programStart and
   addMonthsEastern imports. Update the imports in perk-code-expiry.test.ts and
   maintenance.test.ts:7 and :374.
2. lib/membership/plus-page.ts:374-386. Remove codeFrom and its comment. Remove monthsWords
   (:119) if nothing else uses it. The paragraph becomes, before February 1, 2027:
   "A season pass at full price comes with one Basic Review. A yearly plan comes with one
   Premium Review. We email you a code after you pay, and you order the review with it when
   you want it. The code works once, for any one team of yours. It expires 12 months after
   we issue it, or after Beacon Plus starts if that is later. Beacon Plus starts on February
   1, 2027. You get a new one each time the plan renews."
   From February 1, 2027 the expiry part is: "It expires 12 months after we issue it."
   Change "You get a new one" to "You get a new code", since "one" would now follow the
   sentence about the start date.
3. lib/legal/membership-facts.ts:31-32 and :58. reviewCodeLife becomes
   reviewCodeLifeWords(settings, "full").
4. app/terms/page.tsx:640-642. Print facts.reviewCodeLife in place of the typed sentence. The
   words on the page stay exactly: "expires 12 months after we issue it, or after Beacon Plus
   starts if that is later". Because no word changes, leave EFFECTIVE_DATE alone.
5. lib/membership/checkout.ts. Add reviewCodeLife: string to MembershipPreview (:284) and fill
   it in membershipPreview (:338) with reviewCodeLifeSentence(args.settings, new Date()).
6. components/membership/checkout-copy.ts:47 and :94. Replace the constant with
   reviewCodeNote(quote), and use it in checkout-review-field.tsx:65 and :91:
   "We email you the code, and you order the review when you want it. It expires 12 months
   after we issue it, or after Beacon Plus starts if that is later. Beacon Plus starts on
   February 1, 2027."
   "It" could be read as the review here, so in this note replace the leading "It" with "The
   code". Give reviewCodeLifeSentence a subject argument ("It" or "The code") for this.
7. Email, membership page, order page and admin member page: no wording change. They print the
   stored date, which is the right thing for one code. They now read "Expires: Feb 1, 2028,
   11:59 PM EST", "Works on one team through February 1, 2028." and "Use it by Feb 1, 2028."
8. app/admin/membership/settings/date-change.ts:44. Add before the last sentence: "Review
   codes already sent keep their end date." This covers finding C.
9. docs/beacon-plus-design.md:329-331. Replace the paragraph with the new one.

No migration and no data repair. Ship e224b1c1 in the same push, or finding A stays live.

### 7.3 Tests

1. lib/membership/perk-code-expiry.test.ts, renamed review-code-life.test.ts. Expected values
   typed by hand, not worked out by the function:
   - issued 2026-12-26 and 2027-01-31: 2028-02-02T04:59:59.999Z
   - issued 2027-02-01T05:00:00Z: 2028-02-02T04:59:59.999Z
   - issued 2027-08-01T16:00:00Z: 2028-08-02T03:59:59.999Z
   - issued 2028-02-29T17:00:00Z, 12 months: 2029-03-01T04:59:59.999Z
   Also try another start date and 1 month.
2. The drift test, lib/membership/review-code-rule.test.tsx. Take the visible text of:
   buildPlusPage().reviewIncluded, the rendered TermsPage, and planChoice("yearly").review.
   Do it for start dates 2027-02-01 and 2027-03-15, validMonths 12 and 9, and a "now" before
   and after the start. For each text, read the rule back out with
   /expires (\d+) months? after we issue it(, or after Beacon Plus starts if that is later)?/
   and fail if there is no match or more than one. Turn the match into a date for issue dates
   on and after "now" (the later-of rule only when the second part is present), and expect the
   same Eastern calendar day as reviewCodeExpiry. Also fail on "counted from".
   The old sales sentence fails this test, and so does changing the function alone.
3. A source scan in the same file: outside review-code-life.ts, default-settings.ts, the admin
   settings form (membership-settings-form.tsx and form-model.ts) and tests, no file under app, components or lib may contain validMonths. This
   stops a page from building its own sentence. State the allowed files in the test.
4. A display test: for a code issued today, the membership row, the order page and email E14 all
   name February 1, 2028, and evaluateCoupon accepts it at 2028-02-01T17:00:00Z and refuses it
   at 2028-02-02T05:00:00Z.
5. Existing expectations that change on purpose: fulfillment.test.ts:609 (becomes
   2028-04-11T03:59:59.999Z), plus-page.test.ts:87-97 and :123-134, checkout-copy.test.ts:89-97,
   membership-facts.test.ts:78, and the MembershipPreview fixtures in checkout-copy.test.ts,
   checkout-form.test.tsx and any other the typecheck names. membership-facts.test.ts:213-221,
   which pins the terms sentence, must pass unchanged.

## 8. Not checked

- The live pages themselves (429, see the top).
- Text saved in the Stripe dashboard. Only text sent from the code was checked.
- The tests and code above are a design and have not been run. The four dates in section 3 were.
