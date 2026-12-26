Reviewed: 30 files, 4698 lines. Skipped: nothing in the flow itself. Read only in part: app/terms/page.tsx, app/privacy/page.tsx, lib/analytics.ts and lib/commerce/stripe.ts (the donation-related sections). Not opened: lib/donate/redact.test.ts, lib/donate/webhook-signature.test.ts, lib/email/donation-emails.test.ts, lib/email/layout.ts, lib/client-ip.ts. Settings that live only in the Stripe, Resend and Google Analytics dashboards could not be checked from code.

## Flow map

1. The donor opens the form from the header Donate button (components/donate/donate-launcher.tsx:54) or the donate page (app/donate/page.tsx:53). The card button is drawn only when a well-shaped Stripe key exists (lib/stripe/client.ts:64, :321).
2. The donor picks a preset or types an amount (components/donate/donate-form.tsx:233, :289). The amount is checked in the browser by the shared parser (lib/donate/amounts.ts:57).
3. PayPal and Venmo are plain outbound links with the amount filled in (lib/donate/links.ts:32, :42). Nothing is recorded on the site for these, and no receipt is sent by the site.
4. The card button posts the amount, the surface and the current path to the site (components/donate/donate-form.tsx:148). A second press while one is in flight is ignored (:137).
5. The server checks same origin (app/api/donate/checkout/route.ts:71), the Stripe key (:75), and re-parses the amount, $1 to $10,000 (:94). The surface is limited to a known list (:99).
6. The return addresses are built from the site's own configured address, and the cancel path is checked against it (app/api/donate/checkout/route.ts:108-110, lib/donate/return-path.ts:35).
7. A rate limit slot is claimed, 8 per minute per signed-in user or hashed network address, refusing when the check itself fails (app/api/donate/checkout/route.ts:113, lib/rate-limit-claim.ts:48, supabase/migrations/0137_durable_rate_limit.sql:33).
8. A signed-in donor's email is read from the server session, never from the request (app/api/donate/checkout/route.ts:138-148).
9. A Stripe Checkout Session is created in US dollars and tagged as a donation (lib/donate/stripe.ts:34-68). The returned address must be a Stripe host (app/api/donate/checkout/route.ts:182). The browser goes there (components/donate/donate-form.tsx:172).
10. After paying, Stripe returns the donor to the thank-you page. It checks the id shape, claims a slot (20 per minute) and asks Stripe for the status (app/donate/thanks/page.tsx:66-101, lib/stripe/outcome.ts:29). When paid, one analytics event is sent (components/donate/donation-complete-tracker.tsx:28).
11. Separately, Stripe calls the webhook. The signature is checked on the raw body, with a five minute window, before anything else, and a missing secret refuses everything (app/api/donate/webhook/route.ts:108, lib/donate/webhook-signature.ts:81).
12. Only two event types are handled (app/api/donate/webhook/route.ts:57). Sessions tagged as another product are dropped (:153). Unpaid sessions are dropped (:160).
13. One row per session is written to donation_receipts, with no donor identity (app/api/donate/webhook/route.ts:194-209, lib/donate/redact.ts:76). A failed write answers 500 so Stripe retries (:211). The table is service role only (supabase/migrations/0270_donation_receipts.sql:114-120).
14. One caller claims the send through a database function that only the service role can run (app/api/donate/webhook/route.ts:228, supabase/migrations/0270_donation_receipts.sql:144-191).
15. The receipt is sent through Resend (app/api/donate/webhook/route.ts:278, lib/email/donation-emails.ts:145, lib/email/send.ts:72). The row becomes sent, deferred or failed (:285-333). A failed send answers 500 so Stripe retries (:345).
16. Unsent receipts can be sent by hand with a script that claims rows the same way and reads the address back from Stripe (scripts/send-pending-donation-receipts.ts:62-174).
17. Refunds and disputes: the donation webhook ignores them (app/api/donate/webhook/route.ts:138). The orders webhook sees them only if it finds a matching order, so a donation ends as "no-order" (app/api/orders/webhook/route.ts:384, :441).

Checked and found sound: the server re-derives the amount, session email and return addresses. The comma handling, open redirect guard, signature check and the claim under two simultaneous webhook deliveries all hold up in the code.

## Manual test steps

1. Open the donate page and the header panel. Type 0.99, 12,50 and 10000.01 under Other and press Enter. Each should be refused next to the field. Writes nothing and sends nothing, apart from an analytics event when the header panel opens.
2. Choose $5 and follow the PayPal and Venmo links. Check the amount and recipient, then close the tab without paying. Sends one analytics event per link and writes nothing to the database.
3. Press the card button, then use Stripe's back link. You should return to the page you came from. Creates one open Stripe session and one rate limit row, and sends an analytics event. No charge and no email.
4. Make one real $1 card donation. Creates a real charge, one donation_receipts row, one receipt email and one analytics event. Check that exactly one receipt arrives and that Stripe's own receipt did not also arrive.
5. In the Stripe dashboard, resend that completed event to the donation endpoint. Expect a 200 with "already-sent", no second row and no second email.
6. Refund that $1 donation in Stripe. Expect no change on the site (see WF06-WF-02). Moves real money back. The orders webhook records the event if that endpoint is subscribed to refunds.
7. Run "npm run donate:receipts -- --dry". It reads the database and Stripe, writes nothing and sends nothing. Without --dry it emails real donors and updates rows.
8. In Stripe, open the event deliveries of the donation endpoint and look for failures. Read only.
9. In Google Analytics, confirm that thank-you page addresses do not show a session id. The code relies on a Google Analytics setting for this (components/donate/donation-complete-tracker.tsx:19), so it cannot be proved from code. Read only.

## Findings

### WF06-WF-01
- Category: Write flow
- Severity: Medium
- Title: A donor who has just paid can be told there is nothing to confirm
- What is wrong: If Stripe is slow, or the rate limit check fails, the thank-you page treats a real donation the same as a link typed by hand. The donor sees "Nothing to confirm here", is told there is no session in the link, and is pointed at the donation page to start one. The intro does say a completed donation still went through, but the rest of the page contradicts it. Some donors could pay twice, and donations are described as final.
- Location: app/donate/thanks/page.tsx:62, app/donate/thanks/page.tsx:87-100, app/donate/thanks/page.tsx:144, app/donate/thanks/page.tsx:178-190
- Evidence: outcome starts as "unknown" and stays there when `allowed` is false or `result.ok` is false. The unknown branch always prints "there is no session in this link to ask about", even when a valid session id was supplied. The Stripe read gives up after ten seconds (lib/stripe/client.ts:41), and the limiter returns false on any database error (lib/rate-limit-claim.ts:65-68).
- How checked: code trace only
- Proposed fix: Add a separate "could not check right now" state for a well-formed session id when the slot is refused or the Stripe read fails. Say that we could not reach Stripe, not to pay again, that a receipt follows if the payment went through, and to reload in a minute. Keep the current text for a missing or malformed id.
- What the fix could break: Very little. A made-up but well-shaped id would also see the new text, so it should not claim that a payment happened.
- Needs database change: no
- Effort: small
- Confidence: high, because both failure paths lead directly to that text

### WF06-WF-02
- Category: Write flow
- Severity: Medium
- Title: Refunded and disputed donations are never recorded, and the site does not alert the owner
- What is wrong: When a donation is refunded or a donor's bank disputes it, the donation record on the site does not change. The site alerts the owner about disputes on orders but not on donations. A dispute has a deadline to answer, so the owner depends entirely on Stripe's own notices. The donation table, which the privacy page calls a financial record, will also overstate what was kept.
- Location: app/api/donate/webhook/route.ts:57-60, app/api/donate/webhook/route.ts:138, app/api/orders/webhook/route.ts:383-384, app/api/orders/webhook/route.ts:440-441, supabase/migrations/0270_donation_receipts.sql:76-77
- Evidence: The donation webhook handles only the two completed-payment events. The orders webhook looks for an order by payment id and otherwise returns `{ handled: false, reason: "no-order" }`. The donation table has no refund or dispute column or status. The only trace is that generic row in payment_webhook_events.
- How checked: code trace only
- Proposed fix: In the orders webhook, when no order matches, look up donation_receipts by payment intent id. If found, stamp the refund or dispute and email the owner for a dispute. A smaller first step is only the owner alert.
- What the fix could break: It adds a read to refund and dispute events that match no order. A failed read must answer 500, as the order reads do, or the event is lost.
- Needs database change: yes, for refund and dispute columns; the alert alone needs none
- Effort: medium
- Confidence: high, because neither webhook has a branch that touches the donation table for these events

### WF06-WF-03
- Category: Write flow
- Severity: Medium
- Title: Lost donation receipts are invisible unless the owner thinks to look
- What is wrong: The site promises every card donor an emailed receipt. If the email service or webhook setup breaks, donations keep working and nothing tells the owner except a server log line. Unsent receipts are recovered only by running a script by hand. If Stripe's calls never get through at all, no row is written, so even that script reports that every donation has its receipt.
- Location: app/api/donate/webhook/route.ts:113-126, app/api/donate/webhook/route.ts:318-345, scripts/send-pending-donation-receipts.ts:62-74, package.json:68
- Evidence: A search for "donat" in app/admin, app/api/cron, components/admin and .github returns no matches, so no admin page or schedule reads the table. The script reads only existing donation_receipts rows and otherwise prints "Nothing outstanding. Every donation has its receipt." The row is written after the signature check, so a wrong or missing secret leaves no row.
- How checked: code trace only
- Proposed fix: Add a small step to an existing daily job that emails the owner when any receipt is pending, deferred, failed or stuck sending for over an hour. Have the script also list recent paid donation sessions from Stripe and report any with no row.
- What the fix could break: A noisy alert if one bad address stays failed forever, so alert once per row. The Stripe listing must filter on the donation tag so orders are not included.
- Needs database change: no, unless a column is added to remember that an alert was sent
- Effort: medium
- Confidence: high for the missing alert and the script's blind spot; whether any receipts are missing now was not checked

### WF06-WF-04
- Category: Write flow
- Severity: Low
- Title: After eight failed tries, a receipt can never be sent, even by the recovery script
- What is wrong: A receipt that fails eight times is locked. The database note says it is then left for the recovery script, but the script uses the same lock and skips it too. The script's practice mode still says it "would send" that receipt, which is wrong. A long email outage could therefore leave donors without a receipt until someone edits the database by hand.
- Location: supabase/migrations/0270_donation_receipts.sql:147, supabase/migrations/0270_donation_receipts.sql:165-168, scripts/send-pending-donation-receipts.ts:114-133, scripts/send-pending-donation-receipts.ts:5-9
- Evidence: The claim requires `attempts < p_max_attempts` with a default of 8. The script calls it with only `{ p_session_id: id }`, then prints "not claimable (in flight, or past the attempt ceiling)". The practice mode branch runs before the claim and never checks attempts.
- How checked: code trace only
- Proposed fix: Add a --force option to the script that passes a higher p_max_attempts, which the function already accepts. Make the practice mode report rows at the ceiling as blocked.
- What the fix could break: Forcing repeatedly to a dead address adds bounces that hurt the sending domain, so keep it an explicit option.
- Needs database change: no
- Effort: small
- Confidence: high, because the function and its only two callers were read in full

### WF06-WF-05
- Category: Write flow
- Severity: Low
- Title: A donor can occasionally get the same receipt twice
- What is wrong: If the email service accepts a receipt but its answer is lost or takes over ten seconds, the site records a failure and Stripe's retry sends it again. The same can happen if the email goes out but saving "sent" fails, because the recovery script later sees an unsent receipt. Two receipts can look like two charges.
- Location: lib/email/send.ts:85-101, lib/email/send.ts:116-118, app/api/donate/webhook/route.ts:285-305, app/api/donate/webhook/route.ts:342-345, scripts/send-pending-donation-receipts.ts:62-68
- Evidence: A timeout returns `{ ok: false, skipped: false, error: "send failed" }`, which the webhook marks failed and answers 500. The request to Resend carries no idempotency key. When saving fails after a good send the row stays "sending", and the script selects "sending" rows, which become claimable after 300 seconds.
- How checked: code trace only
- Proposed fix: Let sendEmail take an optional idempotency key and send it as Resend's Idempotency-Key header, using a value built from the session id. Retry the "sent" update once if it fails.
- What the fix could break: Resend keeps these keys for a limited time, so a much later replay could still duplicate. The email body must be identical for the same key, and the script uses a different date from the webhook, so that would need to match.
- Needs database change: no
- Effort: small
- Confidence: medium, because the path is clear in code but how often it happens is unknown

### WF06-WF-06
- Category: Write flow
- Severity: Low
- Title: A donor whose bank payment fails is never told
- What is wrong: Some payment methods settle after the donor leaves Stripe. While waiting, the page says there is no reason to pay again. If the payment later fails, the site sends nothing, and reloading the page would keep saying it is settling. This only matters if delayed methods such as bank debits are switched on in Stripe.
- Location: app/api/donate/webhook/route.ts:57-60, lib/stripe/outcome.ts:38, app/donate/thanks/page.tsx:170-177
- Evidence: checkout.session.async_payment_failed is not in the donation webhook's handled events. The page maps every finished but unpaid session to pending with `if (session.status === "complete") return "pending";`. The orders webhook does handle this failure (app/api/orders/webhook/route.ts:333).
- How checked: code trace only
- Proposed fix: Either keep delayed methods off for this account, or handle the failed event by emailing the donor that the donation did not go through. The page could also read the payment intent status to tell failed from settling.
- What the fix could break: The new event must be added to the Stripe endpoint. A new email needs the same once-only protection as the receipt.
- Needs database change: no for the dashboard option; possibly yes for a once-only failure email
- Effort: small
- Confidence: medium, because the code gap is certain but which payment methods are enabled was not visible

### WF06-WF-07
- Category: Write flow
- Severity: Low
- Title: Any untagged Stripe checkout is treated as a donation
- What is wrong: The donation webhook accepts a paid checkout that has no product tag. If the owner ever makes a payment link in the Stripe dashboard for something else, the buyer would get an email thanking them for a donation that is final and buys nothing. The payment would also be recorded as a donation.
- Location: app/api/donate/webhook/route.ts:149-155, app/api/donate/webhook/route.test.ts:70-73
- Evidence: The check is `if (product && product !== "ffbeacon_donation")`, so a missing tag passes. The comment above it says the opposite: a session is a donation "only when our own checkout route said so". The test explains the exception as covering older sessions. Every session the checkout code creates now is tagged (lib/donate/stripe.ts:66), and unpaid sessions expire within a day.
- How checked: code trace only
- Proposed fix: Require the tag to equal ffbeacon_donation, log untagged sessions, and update that one test with the owner's approval.
- What the fix could break: A very old untagged donation event resent by hand would no longer produce a receipt.
- Needs database change: no
- Effort: small
- Confidence: high on the behavior; whether any untagged checkouts exist in the account is unknown

### WF06-WF-08
- Category: Write flow
- Severity: Low
- Title: Two statements on the donation form and page are no longer true
- What is wrong: The form says "Nothing is stored on this site", but the site keeps a record of each card donation's amount and Stripe ids, as the privacy page correctly says. The donate page also says nothing on the site is locked, while the site now sells memberships. Wrong statements beside a payment button weaken trust and could be quoted in a dispute.
- Location: components/donate/donate-form.tsx:225-226, app/donate/page.tsx:89-91, app/api/donate/webhook/route.ts:194-209, app/privacy/page.tsx:251-257, app/terms/page.tsx:389-391
- Evidence: The form copy reads "Nothing is stored on this site and nothing repeats next month." The webhook writes the amount and payment ids to donation_receipts. The page copy says a donation "unlocks nothing, because there is nothing locked", while the terms describe purchases and memberships.
- How checked: code trace only
- Proposed fix: Change the form to "One-time, in US dollars. Nothing repeats next month, and we never see your card number." Change the page to say a donation adds no features and does not include a membership.
- What the fix could break: Nothing functional.
- Needs database change: no
- Effort: small
- Confidence: high, because the copy and the write are both in the code

### WF06-WF-09
- Category: Security
- Severity: Suggestion
- Title: The donation checkout limit has no hourly or daily cap
- What is wrong: One visitor can open 8 checkouts a minute, which is 480 an hour, without signing in. Fraudsters use low-minimum donation forms to test stolen cards, and the result is disputes and fees for the owner. The card entry itself happens on Stripe, which has its own fraud checks, so this is only an extra layer.
- Location: app/api/donate/checkout/route.ts:46-47, app/api/donate/checkout/route.ts:113-117, lib/donate/amounts.ts:32
- Evidence: The only limit is `RATE_MAX = 8` with `RATE_WINDOW_SECONDS = 60`, counted per user or hashed network address. No longer window and no site-wide limit is claimed.
- How checked: code trace only
- Proposed fix: Claim a second slot in a separate bucket, for example 20 per day per visitor, using the same helper.
- What the fix could break: Donors on a shared network, such as an office or phone carrier, share the count. Set it generously and keep the PayPal and Venmo message.
- Needs database change: no
- Effort: small
- Confidence: high on the limit as written; no evidence of abuse was looked for

### WF06-WF-10
- Category: Write flow
- Severity: Suggestion
- Title: Receipts always print a dollar sign, whatever currency Stripe reports
- What is wrong: The webhook saves the currency Stripe reports but does not use it in the receipt, and the thank-you page ignores it too. Checkouts are created in US dollars, so this is right today. If Stripe ever reported the total in a donor's local currency, the receipt would show the wrong amount of money.
- Location: app/api/donate/webhook/route.ts:166-167, app/api/donate/webhook/route.ts:278-283, lib/email/donation-emails.ts:65, app/donate/thanks/page.tsx:95-97
- Evidence: sendDonationReceipt receives amountCents with no currency, and formatUsd always prints "$" and divides by 100. The Stripe API version is not pinned unless an environment setting is present (lib/stripe/client.ts:96-99), so the shape of what Stripe reports follows the account.
- How checked: code trace only
- Proposed fix: When the currency is not usd, log it and print the amount with its currency code, using the right number of decimals.
- What the fix could break: Nothing for dollar donations.
- Needs database change: no
- Effort: small
- Confidence: low that it can happen today, because it depends on Stripe account settings that are not visible in code

### WF06-WF-11
- Category: Write flow
- Severity: Suggestion
- Title: The donation thank-you page would also thank someone for an order
- What is wrong: The page confirms any paid checkout in the Stripe account and does not check that it was a donation. Someone who pastes the session id of their own paid order would see it described as a donation, and Google Analytics would count one. No personal details are shown and normal visitors will not hit this.
- Location: app/donate/thanks/page.tsx:88-98, app/donate/thanks/page.tsx:128-130, lib/stripe/client.ts:194-214
- Evidence: The outcome is built only from `status` and `payment_status`. The CheckoutSession type does not include metadata, so the product tag is never read here, although the webhook does read it (app/api/donate/webhook/route.ts:152).
- How checked: code trace only
- Proposed fix: Add metadata to the type and treat a session not tagged ffbeacon_donation as unknown.
- What the fix could break: Nothing for current donations, which are all tagged.
- Needs database change: no
- Effort: small
- Confidence: high, because the page never reads the tag
