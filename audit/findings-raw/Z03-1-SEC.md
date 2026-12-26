Reviewed: 79 files, 14948 lines. Skipped: nothing.

### Z03-1-SEC-01
- Category: Security
- Severity: Medium
- Title: One free account can fill every review slot without paying and close the store to everyone else
- What is wrong: Unpaid orders count toward the limit on open reviews, and nothing limits how many unpaid orders one account may hold. With the built-in defaults (10 open orders, 6 orders a minute, PayPal and Venmo orders held for 7 days), one signed-in person could place 10 unpaid orders in about two minutes. Every other visitor would then see "Fully booked" until those orders expire or the owner cancels them, and the person could do it again. This costs the owner sales and costs the person nothing.
- Location: app/actions/commerce.ts:145-148 (the shared limit), app/actions/commerce.ts:205-213 (the duplicate check), app/actions/commerce.ts:216-221 (the per-minute limit), app/actions/commerce.ts:245-252 (how long an unpaid order lasts); supporting: lib/commerce/orders.ts:580-587, lib/commerce/default-settings.ts:17-39
- Evidence: `if (settings.storefront.fullyBooked || open >= settings.storefront.maxOpenOrders)` compares a count over all customers. The duplicate check only matches the same league and roster, or the same trade share id, and the action does not require the team to belong to the buyer, so ten rosters in one stored league make ten separate orders. No per-account count exists in this action, and none was found in the order table migrations (the one-open-order unique index in migration 0401 is for memberships). Counting unpaid orders is a deliberate choice (plan section 3.10), but that section does not mention one account taking every place.
- How checked: code trace only
- Proposed fix: After the duplicate check, count this user's own review orders in "unpaid" or "awaiting_confirmation" and refuse above a small number such as 2 or 3, with a message pointing to the open orders. Apply the same check in reopenRefusal (app/actions/commerce.ts:408).
- What the fix could break: A real customer ordering reviews for several teams at once would have to pay for or cancel one before starting another. Membership orders must be left out of the count. A count followed by an insert can be passed by one or two orders sent at the same instant, which is acceptable here.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; the live store settings were not read, so the exact numbers are the code defaults

### Z03-1-SEC-02
- Category: Security
- Severity: Low
- Title: An expired review order can be reopened and paid at its old price
- What is wrong: When a review order expires, the customer can reopen it later. The site checks again that the store is open, that the review is still sold and that the code still works, but it does not check the price. Someone holding an expired order can therefore pay the old price long after the owner has raised it, or keep an old discount after the owner has reduced what the code takes off.
- Location: app/actions/commerce.ts:408-428 (the recheck), app/actions/commerce.ts:470-471 (no rewrite for a review), app/actions/commerce.ts:631 (payment opened), app/actions/commerce.ts:689-711 (the PayPal and Venmo switch); supporting: lib/commerce/stripe.ts:133
- Evidence: reopenRefusal loads the current product and coupon, but reads only whether they are valid. It then returns `return { refusal, rewrite: null, monthly: null };` and Stripe is charged `unit_amount: order.amount_cents`, the amount stored when the order was first placed. Membership orders do get a new quote on reopening, through checkMembershipReopen, so the two kinds of order behave differently. The function's own comment calls reopening "a new purchase in all but name".
- How checked: code trace only
- Proposed fix: In reopenRefusal, compare product.price_cents with order.list_price_cents, and the freshly resolved discountCents with order.discount_cents. If either differs, refuse and point to a new order, as the coupon branch already does.
- What the fix could break: A customer whose order expired just before a price change would have to order again. If the price went down, refusing is still right, because the new order is cheaper. An admin-created order with a special price, if one can reach this path, should be left out.
- Needs database change: no
- Effort: small
- Confidence: high that the price is not rechecked; medium that it is unintended, because the plan (line 3231) lists the storefront, capacity, product and code but does not mention price

### Z03-1-SEC-03
- Category: Security
- Severity: Low
- Title: A customer with a free order can send the owner unlimited "questions added" emails
- What is wrong: On an order the owner set up for free, the customer can send their answers while the review is waiting. Each send emails the owner and adds a line to the order's history, and there is no limit on how often it can be repeated. A person with such an order could flood the owner's inbox and use up the site's email allowance.
- Location: app/actions/commerce.ts:851-895, mainly 873 and 884-892; supporting: lib/commerce/notify.ts:113-119
- Evidence: The action has no claimRateLimitSlot call, unlike every other customer action in this file that changes an order. The saved answers keep `providedBy: "admin"` (line 873), so the check at line 863 passes again every time. notifyQuestionsAdded sends with no on or off setting and no check for an earlier send.
- How checked: code trace only
- Proposed fix: Claim a rate limit slot after ownedOrder and the status checks and before the update, for example 3 a minute under a bucket named "order-intake".
- What the fix could break: Very little. Someone correcting their answers several times in one minute would be asked to wait.
- Needs database change: no
- Effort: small
- Confidence: high on the missing limit; severity is low because only a person the owner gave a free order to can reach it

### Z03-1-SEC-04
- Category: Security
- Severity: Low
- Title: Placing an order does its database work before the rate limit is checked
- What is wrong: The order action checks how often someone is ordering only near the end. Before that it reads the products, counts open orders, reads the league and all its rosters or the saved trade, and looks for a duplicate. A signed-in person can repeat a request that is refused early, such as one with a wrong price, and make the site do that work without ever reaching the limit.
- Location: app/actions/commerce.ts:140-213 (the work), app/actions/commerce.ts:189-202 (an early refusal), app/actions/commerce.ts:216-221 (the limit)
- Evidence: A request with a wrong expectedCents returns "stale" at line 196, before the claim at line 216. The same file claims first in the two payment actions, and says why at lines 583-584: "they read the store, the league and its rosters, which a caller over the limit must not be able to force."
- How checked: code trace only
- Proposed fix: Claim the "order-checkout" slot after the settings and payment method checks (after line 137) and before line 140. Keep the coupon claim where it is.
- What the fix could break: Refused attempts and repeat clicks that return an existing order would now use a slot. With the default of 6 a minute, a customer who keeps correcting a form could be asked to wait, so a slightly higher number may be needed.
- Needs database change: no
- Effort: small
- Confidence: high on the order of the steps; the work is a handful of database reads with no Sleeper or Stripe call, so the harm is limited

### Z03-1-SEC-05
- Category: Security
- Severity: Suggestion
- Title: A payment with no label is treated as a donation
- What is wrong: The donation webhook is meant to act only on payments the site's own donation form created. It turns away payments labeled as something else, but a payment with no label at all is recorded as a donation and the payer is emailed a donation receipt. The site's own checkouts are always labeled, so this matters only if the owner makes a payment another way, such as a Stripe payment link.
- Location: app/api/donate/webhook/route.ts:149-155
- Evidence: The comment says "a donation only when our own checkout route said so", but the test is `if (product && product !== "ffbeacon_donation")`, which lets a missing label through. lib/donate/stripe.ts:63-66 sets the label on every donation session, and lib/commerce/stripe.ts:113-118 sets "ffbeacon_order" on every order session.
- How checked: code trace only
- Proposed fix: Change the test to `if (product !== "ffbeacon_donation")`.
- What the fix could break: A donation taken through a Stripe payment link without the label would stop getting a receipt. Check whether any such link is in use first.
- Needs database change: no
- Effort: small
- Confidence: high on the code; whether any unlabeled payment exists is not known. The request must still carry a valid Stripe signature, so an outsider cannot use this directly

Outside my piece
- Nothing to report. The coupon limits were checked for a race: the database trigger orders_enforce_coupon_limits (migrations 0398 and 0399) refuses an over-limit order at insert, so the count in lib/commerce/coupons.ts is not the only guard.
