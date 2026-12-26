# Second review: BUG-PLUS-EXPIRY

Date: 2026-12-26. Review only: no source file, database row or Stripe object was changed.

Verdict: approve. 0 high, 0 medium, 2 low. Both lows were there before this piece and neither blocks
the push.

## Findings

### 1 (low, not from this piece). An unpaid card order for a review can keep an expired code by being reopened
app/actions/commerce.ts:470-483, lib/commerce/stripe.ts:220-243, lib/membership/order-age.ts:24-27.

The code is checked when the order is created. While the order stays "unpaid", each press of the pay
button opens a new card page and moves the order's end forward (60 minutes plus 5 by default). A
review order has no limit on how often: cardDeadline returns null for anything but a membership. An
order past its end that the hourly job has not closed yet is not checked for its code either
(line 483 returns first).

Failure case: a 20 percent code ends February 1. The buyer places a review order at 11:50 PM and does
not pay. They open the payment page again about once an hour. On February 3 the order is still
unpaid, and it is paid at the discounted price. Someone has to keep pressing, only one use of the
code is held, and the price was set while the code was good. A code that covers the whole price is
not affected, because that order is complete at once.

Fix, as a later change: in reopenRefusal, treat a review order older than 24 hours, or a lapsed one,
like an expired one and check its code again. A lapsed order still holds its own use of the code, so
it must be closed first, as closeIfTooOld does for a membership. Otherwise its own use reads as "You
have already used that code."

### 2 (low, not from this piece). A start date the form cannot read is saved as "starts now"
components/admin/coupons-manager.tsx:129 and :260-266.

This is the first review's finding 1, on the other date. easternLocalToIso returns null for
"20270-02-01T09:00", a half typed date and time reads as empty, and null means the code works at
once. The row then says "Now to ...".

Fix: refuse it the same way the end date is refused.

## 1. The three lows are applied

- Unreadable end: the form refuses it, marks the field, moves focus to it and posts nothing. That
  covers a half typed date through validity.badInput. The server schema refuses "", a bad date,
  9999-12-31 and the year 0202 with the same sentence. An empty field, or null on the server, is
  still no end.
- The bound is right. December 31, 9999 at 11:59 PM Eastern is 04:59 UTC on January 1, 10000. The
  server uses the same function on the rounded moment, so its last allowed Eastern day is also
  December 30, 9999. At the low end the server also takes December 31, 1999, one day before the
  input's min. That has no effect, since such a code is long expired.
- Drift test: it reads the sales, terms and checkout sentences for exactly one length of time, and
  the code note, checkout labels, FAQ and both E14 emails for no different one. Half a year, a year,
  days and weeks are caught.
- Untouched date: tested at function level for five days, and through the mounted form saved twice.
- Limit of the tests: the badInput branch has no test, because the fake page has no validity object.
  I read it and it is right.

## 2. As a buyer

Order creation decides, not the quote and not the payment.

- Quote left open past midnight: createOrderAction and createMembershipOrderAction call resolveCoupon
  again with the server's clock. The code is refused and no order is made. The posted amount is only
  compared.
- Card page opened before the end and paid after: accepted at the order's price. The session has a
  fixed amount and its own end, and the webhook and the read back compare the amount paid with the
  order. Neither checks the code again. That is right, since the buyer has already been charged.
- PayPal and Venmo: the same, inside the manual payment window (7 days by default).
- Expired order reopened: the code is checked again, for reviews and for memberships. A membership
  card order is also priced and checked again after 24 hours. Finding 1 is the gap for reviews.
- Case and spaces: normalizeCode trims and upper-cases before the lookup. A space inside the code is
  refused. No spelling reaches a different rule.
- A locked code still answers "That code is not valid." to any other account, before its dates are
  looked at.
- Recurring codes: a renewal charges what the buyer agreed to and does not look at the code's end.
  Unchanged by this piece.
- Terms: "The price shown at the time you order is the price you pay" and "A code you enter at
  checkout is applied before you pay." Deciding at order creation agrees with both. The terms do not
  say in words that an order placed on the last day may be paid after it.

## 3. As an admin mistake

- Past date: saved, and the code is refused as expired from then on. It fails closed. The form gives
  no warning, and the row shows the date.
- End before the start: refused by the server with "The end must come after the start." A start and
  an end on the same day is allowed and is a one day code.
- Clearing the date: means no end, on purpose, and the row says "no end".
- Not an admin: both server actions go through writeCoupon, which calls requireAdmin before it reads
  the input. The table has one policy, for the service role only.

## 4. Other expiry rules

None found in app, lib, components or scripts. The two writers use endOfEasternDay. The four checks
(evaluateCoupon, listPerkCodes, perk-email.ts, analytics.ts) use couponHasExpired. The order page,
membership page and email only format the stored moment. Other expires_at comparisons are about orders
and caches. The one database function that mentions coupons does not mention expires_at.

## 5. Release order

- No migration, settings row or Stripe change is needed, before or after the deploy. Migrations 0428
  and 0429 in the tree belong to other work.
- Live, read only: 0 coupons and 0 open orders holding a code, so there is nothing to repair.
- Commit e224b1c1 (count from the day the code is made) should go out in the same push or before.

## Checks run

- npm run typecheck: passes.
- eslint on the piece's lib, components, settings and terms files: clean.
- vitest on lib/commerce, lib/membership, components/membership, components/admin and
  app/admin/membership: 120 files, 1869 tests pass.

## Not checked

- No browser or screen reader pass, no live Stripe call, no full suite and no build.
- The buyer and admin cases were traced in the code. They were not run against a live checkout.
