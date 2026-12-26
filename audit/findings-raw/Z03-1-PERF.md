Reviewed: 79 files, 14948 lines. Skipped: nothing.

### Z03-1-PERF-01
- Category: Performance
- Severity: Low
- Title: Checkout and order pages send a form-checking library to the browser only to show some wording
- What is wrong: The checkout forms and the payment panel need a few lines of question text and one small wording helper. They take them from files that also build server-side form-checking rules, so the browser is made to download and run that checking library (zod) as well. The browser code never uses those rules. This adds weight to the pages where a customer is about to pay.
- Location: components/commerce/checkout-form.tsx:22, components/commerce/trade-review-checkout-form.tsx:15, components/commerce/intake-update-form.tsx:13, components/commerce/pay-panel.tsx:26 and :30, components/commerce/membership-order-details.ts:9; the shared files are lib/commerce/intake.ts:10 and :45-82, lib/membership/default-settings.ts:17, :116 and :165
- Evidence: checkout-form.tsx is "use client" and has `import { TEAM_REVIEW_QUESTIONS } from "@/lib/commerce/intake";`. That module runs `import { z } from "zod";` and builds schemas such as `export const intakeSchema = z.object({` when it loads. Such top-level calls are normally kept by the bundler because it cannot prove they have no side effects.
- How checked: code trace only
- Proposed fix: Move the question constants and length limits into a file with no zod import (for example lib/commerce/intake-questions.ts), and hoursWords into a small wording file. Point the client components at the new files and have the original files re-export them.
- What the fix could break: Very little. Existing server imports keep working through the re-exports. A test that reads import paths might need to know the new file.
- Needs database change: no
- Effort: small
- Confidence: medium, because the import chain is certain but no build was run, so the shipped size was not measured

### Z03-1-PERF-02
- Category: Performance
- Severity: Low
- Title: The admin coupons page loads every coupon ever made and draws a full edit form for each one
- What is wrong: The page has no paging. It reads every coupon, looks up the account email for every locked one, sends all of it to the browser, and builds a complete hidden edit form for each coupon. Codes are also issued automatically with memberships that include a review, so the list grows with sales and the page will get steadily slower. Only the admin is affected.
- Location: app/admin/orders/coupons/page.tsx:34, :23-27 and :49-55; components/admin/coupons-manager.tsx:356 and :383-388
- Evidence: Inside `coupons.map`, each row renders `<CouponForm coupon={coupon} products={products} onDone={() => undefined} />` within a closed details element. The form is mounted even while closed, with more than ten fields and a product list each. The email lookups run in groups of 200, one group after another.
- How checked: code trace only
- Proposed fix: Page the list on the server (50 per page, like the members list), look up emails only for the rows shown, and mount CouponForm only once its Edit control is opened. A filter to separate hand-made codes from included-review codes would help too.
- What the fix could break: Finding a code with the browser's page search would stop working across pages, so a code search box should come with paging. Mounting the form on open must keep the Edit control's keyboard and screen reader behavior.
- Needs database change: no
- Effort: medium
- Confidence: high on the behavior, because it is direct in the code; the current number of coupons was not checked

### Z03-1-PERF-03
- Category: Performance
- Severity: Low
- Title: Membership order pages wait for separate lookups one at a time
- What is wrong: The customer order page and the admin order page each ask the database for several unrelated things, and wait for each answer before asking the next. The waits add up, so the page appears later than it needs to. It is most noticeable on membership orders, which have the most lookups.
- Location: app/my-beacon/orders/[order_id]/page.tsx:47, :51, :73, :83 and :92; app/admin/orders/[order_id]/page.tsx:146, :162, :168, and :191 with :194
- Evidence: On the admin page, `listPerkCodes`, `loadMembershipNotices` and `loadCreditAlreadyGiven` are awaited in turn, and none uses the result of another. For team orders, `loadOrderBlueprintView` and `loadOrderChoices` are likewise independent. On the customer page the offer read (line 51) does not need the order, and the review code read (line 83) does not feed the settings read (line 92).
- How checked: code trace only
- Proposed fix: Start the independent reads together with Promise.all, keeping each read's own catch so one failure still shows its own message. Leave the Stripe check before the reads that depend on its result.
- What the fix could break: If the separate error handling is lost while grouping, one failed read could take down the whole page. On the customer page, reading the offer alongside the order does a little wasted work for an order that is not found.
- Needs database change: no
- Effort: small
- Confidence: high on the order of the reads; medium on the gain, because the offer and membership settings are held in memory for 60 seconds and timings were not measured

### Z03-1-PERF-04
- Category: Performance
- Severity: Low
- Title: The My Beacon membership page loads in a long chain of steps
- What is wrong: The page does one good group of lookups together, then several more steps in a row. Some of the later steps do not depend on the ones before them. Members wait for the total of all the steps before the page shows.
- Location: app/my-beacon/membership/page.tsx:90, :100, :108, :118, :146, :147 and :161
- Evidence: `listPerkCodes(admin, user.id, now)` at line 146 needs only the user id, yet it runs after three earlier waves. `loadMembershipFacts` at line 161 needs only the user id and settings, yet it waits for the review codes. `hasOpenChargeback` and `readCardBlock` at lines 111 and 112 need only the user id, yet they wait for the period orders read at line 100.
- How checked: code trace only
- Proposed fix: Run the period orders read in the same group as lines 108 to 113, and start the review code read there too, with its own catch. Run the used-order lookup and the plan pricing side by side afterward.
- What the fix could break: The review code and pricing failures are handled separately today, and that must be kept. The newest payment check at line 88 must stay before all of the reads.
- Needs database change: no
- Effort: small
- Confidence: high on the order of the reads; the time saved was not measured

### Z03-1-PERF-05
- Category: Performance
- Severity: Suggestion
- Title: The donation form is loaded with the header on every page
- What is wrong: The donation panel in the site header is closed until someone presses Donate, but its form code is included with the header for every visitor. Most visitors never open it. The site already loads the Ask BEAM panel in the same header only when needed.
- Location: components/donate/donate-launcher.tsx:5-6 and :95; mounted from components/site-header-controls.tsx:30, which loads BEAM lazily at :27
- Evidence: `import { DonateForm } from "@/components/donate/donate-form";` is a static import in a "use client" file, and the file's own comment at lines 42 to 43 says the header lives in the root layout.
- How checked: code trace only
- Proposed fix: Load DonateForm with next/dynamic when the panel first opens, keeping the panel's heading and shell in place while it loads.
- What the fix could break: On a slow connection the panel would open for a moment before the form appears. It needs a spoken loading message, and focus must still land sensibly. If the measured size is small, this is not worth doing.
- Needs database change: no
- Effort: small
- Confidence: medium, because the static import is certain but the size saved was not measured and is probably modest

### Z03-1-PERF-06
- Category: Performance
- Severity: Suggestion
- Title: One Stripe refund and dispute lookup has no database index behind it
- What is wrong: When Stripe reports a refund or dispute, the site first looks for the order by its main payment id, which is indexed. If that misses, it looks by the duplicate payment id, and no index for that column was found, so the database reads the whole orders table. This costs almost nothing while there are few orders and grows with the table.
- Location: app/api/orders/webhook/route.ts:203-208; column added in supabase/migrations/0345_orders.sql:68
- Evidence: The query is `.eq("duplicate_payment_intent_id", paymentIntentId)`. The column appears in the migrations only at 0345_orders.sql:68 (its definition) and 0353_orders_owner_columns.sql:11 (a comment).
- How checked: code trace only
- Proposed fix: Add a partial index on orders (duplicate_payment_intent_id) where it is not null.
- What the fix could break: Nothing expected. The index would hold very few rows.
- Needs database change: yes
- Effort: small
- Confidence: medium, because only the migration files were searched and the live database was not queried

Outside my piece:
- lib/membership/admin.ts:277-316 (used by app/admin/membership/page.tsx:44) reads every access period ever written on each view of the members list and then shows 50. The data is complete, but the cost grows with membership history.
- lib/membership/analytics-load.ts:30-85 reads the whole membership history, including full context and metadata, on every analytics view with no cache.
- lib/commerce/orders.ts:568-588 runs two order counts one after the other that could run together.
