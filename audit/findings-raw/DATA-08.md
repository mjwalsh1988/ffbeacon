Covered: a read-only consistency check of orders, memberships, donation receipts, coupons, the payment webhook ledger and the admin figures in the production database, plus a code read of how those figures are worked out (counts and totals only, taken on 2026-12-24).

What the data shows, for context (these are results, not findings):
- The money tables are nearly empty: 2 orders (1 card order, paid and delivered, 1995 cents; 1 Venmo order, canceled, never paid), 0 membership periods, 0 membership subscriptions, 0 membership events, 0 coupons, 0 donation receipts, 0 Stripe customers. So a clean result here says little about how these flows hold up under real use.
- Order checks, all 0 of 2: paid by card with no payment reference; paid by PayPal or Venmo with no reference; paid with no paid date; unpaid but queued, in progress or delivered; delivered with no date; refunded amount over the total; marked refunded for less than the total; fully refunded but not marked; open for more than a day; paid but receipt not sent; amount mismatch; unresolved duplicate payment; open chargeback; price different from the price saved with the order; order with no account.
- Query used, in outline: select count(*) filter (where <condition>) for each check above, from orders.
- Memberships: no rows, so 0 state and date conflicts, 0 duplicates and 0 stuck pending. The database also has a unique index that allows one live renewal per account (uniq_membership_subscriptions_live) and one period per order (uniq_membership_periods_order).
- Coupons: 0 rows, so 0 over their limit. A database trigger (orders_enforce_coupon_limits) takes a lock and recounts before an order can hold a code, so two people using the last one at once is covered.
- Webhook ledger: 1 event, handled and completed. The hourly order-maintenance job has 179 recorded runs since 2026-12-17, all successful.
- Admin revenue: the 30 day figure rule in lib/commerce/figures.ts:160, applied directly in SQL, gives 1995 cents from 1 paid order, which matches the one paid order in the table.
- Membership analytics: the reads in lib/membership/analytics-load.ts:30 return no rows, and the direct counts of the same tables are 0, so every figure must be zero or "nothing yet". They agree, but only because there is nothing to count.

### DATA-08-01
- Category: Data accuracy
- Severity: Medium
- Title: A failed read tells a customer they have no orders
- What is wrong: If the database read for the customer's order list fails, the page treats the failure as an empty list and says "No orders yet". A customer who has paid would be told their order does not exist. The "Open", "Reviews delivered" and "Spent" figures do the same thing: a failed read becomes 0 or $0.00, or a partial sum.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\commerce\orders.ts:386 (loadOwnerFigures, with the fallbacks at lines 410 and 416) and listOrdersForOwner just above it in the same file; C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\my-beacon\orders\page.tsx:49. URL /my-beacon/orders
- Evidence: listOrdersForOwner logs the error and returns rows as an empty list and total as "count ?? 0". The page shows "No orders yet" (or "No orders on this account" when suspended) whenever total is 0. The open and delivered counts are never checked for an error, and the spent loop logs the error, stops and returns what it had so far.
- How checked: code trace only
- Proposed fix: Return a failed state from both functions, and have the page say "Your orders could not be loaded. Try again." in place of the empty message. Show "Not available" for a figure whose read failed.
- What the fix could break: Little. The two functions are used by this page, and one test file mocks loadOwnerFigures with its current shape (lib\account-tracking\suspended-pages.test.tsx:72), so it would need the new shape.
- Needs database change: no
- Effort: small
- Confidence: high, the fallback is explicit in the code; no real failure was observed

### DATA-08-02
- Category: Data accuracy
- Severity: Medium
- Title: The admin orders page can show zero waiting orders when a count failed
- What is wrong: The figures at the top of the admin orders page turn a failed count into 0. During a database problem the owner could read "Needs attention 0" and "In the queue 0" and believe nothing is waiting, while a paid order or a chargeback is. The revenue figure on the same page is handled correctly, because a failed revenue read stops the page.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\commerce\orders.ts:516 (loadAdminFigures, with the fallbacks from line 546). URL /admin/orders
- Evidence: attention falls back to the number of rows read (an empty list on failure), queued, inProgress and awaiting use "count ?? 0", and turnaround uses an empty list. None of the five results has its error checked. app\admin\orders\page.tsx:69 also uses the attention figure to choose the opening tab, so a failure opens the queue tab in place of the attention tab.
- How checked: code trace only
- Proposed fix: Check the error on each of the five reads and throw, as readRevenueRows in the same file already does, or return null and show "Could not be counted".
- What the fix could break: Throwing would put the whole page on its error screen during a brief database fault, so the null and words approach is gentler.
- Needs database change: no
- Effort: small
- Confidence: high, the missing error checks are visible in the code; no real failure was observed

### DATA-08-03
- Category: Data accuracy
- Severity: Medium
- Title: The one paid review was delivered two days late, and nothing emails you when an order passes its due date
- What is wrong: The only paid order in the database had a 3 day promise and was delivered 5 days after payment, 48 hours past its due date. The site knew it was overdue, but the only place that says so is the admin orders page, so it depends on someone opening that page. A customer who paid for a dated promise is the one who notices first.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\commerce\figures.ts:51 (the overdue rule, used by the admin page only); C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\commerce\maintenance.ts (the hourly job, which has no overdue step). URL /admin/orders
- Evidence: 1 of 1 delivered orders has delivered_at after due_at: due 2026-12-14 00:26 UTC, started 2026-12-15 23:30 UTC, delivered 2026-12-16 00:33 UTC, turnaround saved with the order 3 days. A search of the maintenance job, lib\commerce\notify.ts and the order emails finds the due date only in the text of two emails and no overdue notice. Query: select paid_at, due_at, started_at, delivered_at, product_snapshot->>'turnaround_days' from orders where delivered_at is not null limit 5.
- How checked: read-only query
- Proposed fix: Add a step to the hourly order job that emails the owner once when a queued or in progress order is within a day of its due date, and once when it passes. Record that it was sent on the order so it is not repeated.
- What the fix could break: The hourly job also protects renewals and refunds, so the new step must catch its own errors and never stop the steps after it. Without a sent marker it would email every hour.
- Needs database change: no, if the sent marker is kept in the order timeline (order_events) or the existing metadata column
- Effort: small
- Confidence: high on the dates and on the missing notice; it was not checked whether this order came from a real customer or was the owner's own test

### DATA-08-04
- Category: Data accuracy
- Severity: Low
- Title: A donation receipt that fails to send is not shown anywhere and is not retried by the site
- What is wrong: The donation thank-you page tells a donor that a receipt is on its way. If the email cannot be sent, the site relies on Stripe asking again for about three days, or does not ask again at all when email is switched off. After that, the receipt only goes out if someone remembers to run a command by hand, and no admin page or alert says that one is waiting. No donation is affected today, because the table has 0 rows.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\api\donate\webhook\route.ts:318 (the deferred case, answered as finished at line 339); C:\Users\mjwal\OneDrive\Desktop\ffbeacon\scripts\send-pending-donation-receipts.ts:62; C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\donate\thanks\page.tsx:118. URL /donate/thanks
- Evidence: donation_receipts is read or written only by the webhook and the hand-run script; no admin page, cron route or cron health check refers to it. The script's own header says that both cases leave "nothing left to claim it" without the script. Query: select status, livemode, count(*), count(*) filter (where receipt_sent_at is null) from donation_receipts group by 1, 2, which returned no rows.
- How checked: read-only query
- Proposed fix: Add a count of receipts unsent for more than a day to the daily job health email, with the command to run. Running the recovery automatically from the hourly order job is the fuller fix.
- What the fix could break: The count is safe. Automatic sending must use the existing claim function (try_claim_donation_receipt), or a donor could get two receipts.
- Needs database change: no
- Effort: small
- Confidence: high, every use of the table was searched for

Not checked
- Whether the site's records agree with Stripe, PayPal or Venmo. This pass read the database only. In particular, 0 donation receipts can mean that nobody has donated by card, or that the donation webhook is not reaching the site; the database cannot tell these apart. The Stripe Dashboard's delivery log for /api/donate/webhook would settle it.
- Donations through PayPal and Venmo, which leave no record on the site.
- The membership analytics page on screen. Its figures were compared by reading its code and counting its tables, with no sign-in, and with no membership rows its arithmetic (recurring revenue, churn, upgrades, refunds) had nothing to be tested against.
- Membership state against period dates, duplicate memberships and coupon limits on real rows, because there are none yet. Repeat these queries after the first few memberships are sold.
- Rows that were deleted before this check, if any.
