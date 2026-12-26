Reviewed: 105 files, 15101 lines. Skipped: nothing.

### Z03-2-SEC-01
- Category: Security
- Severity: Medium
- Title: A stranger can make FF Beacon email their own words to anyone
- What is wrong: The contact form, the "ask a question" form and the BEAM "help it learn" form all send a confirmation email to whatever address was typed in, without checking that the sender owns it. That email repeats the sender's whole message and puts the first word of the typed name in the headline. A spammer could type a victim's address and a scam message with a web address, and the victim would get it from the real FF Beacon sender with FF Beacon branding. It could also get the sending domain marked as spam, which would hurt order receipts too.
- Location: lib/email/guide-emails.ts:43-69 (contact copy, question at 53 and 66, name at 49), lib/email/guide-emails.ts:80-106 (question copy, name at 84, question at 90 and 103), lib/email/beam-emails.ts:29-53 (question at 31, note at 32, name at 35); sent from app/api/guide/submit/route.ts:193-205 and app/api/beam/learn/route.ts:251-261; length limits at lib/guide/validate.ts:61-63 and lib/beam/validate.ts:13-15
- Evidence: `{ label: "Your message", value: data.question },` and `to: v.value.email,`. The question may be 2,000 characters. HTML is escaped, so no code can be injected, but a plain web address stays in the text and many mail apps turn it into a link. The limits are per visitor (5 in 10 minutes for the guide form, 3 in 10 minutes by default for BEAM). Neither route limits by receiving address.
- How checked: code trace only
- Proposed fix: Stop repeating the visitor's text and name in the confirmation. Say only that a message arrived and that a person will read it. If the copy is worth keeping, include it only when the visitor is signed in and the address matches their account. Also add a small per-address daily limit using the existing sharedKey option of claimRateLimitSlot.
- What the fix could break: People lose the copy of what they sent. Tests that check the email wording would need updating. The team's own notification is not affected.
- Needs database change: no
- Effort: small
- Confidence: high, because the path from the form to the email was read end to end; how well such mail reaches inboxes was not tested

### Z03-2-SEC-02
- Category: Security
- Severity: Low
- Title: If the store settings cannot be read, the store opens with everything switched on
- What is wrong: When the database read of the store settings fails, or the saved settings are not valid, the code silently uses built-in defaults. Those defaults say the store is open, card, PayPal and Venmo are all on, and coupons are on. If the owner had closed the store or switched off a payment method or coupons, one failed read brings them back for up to a minute on that server. Nothing is logged, so the owner would not know why an order got through.
- Location: lib/commerce/settings.ts:125-128 and 131-145; defaults at lib/commerce/default-settings.ts:14-30; relied on by app/actions/commerce.ts:130-137, 173 and 414
- Evidence: `if (error || !data?.settings) return DEFAULT_COMMERCE_SETTINGS;` runs inside a 60 second memo, so the fallback is kept as a real answer. The membership settings in lib/membership/settings.ts:36-76 already handle this correctly: they throw, do not keep the failure, log it, and use the last good copy.
- How checked: code trace only
- Proposed fix: Follow lib/membership/settings.ts. Throw on a failed or invalid read so it is not kept, log it, and fall back to the last good settings. If there is no last good copy, use defaults with the store, payment methods and coupons off. Keep the normal defaults only when no row has ever been saved.
- What the fix could break: During a database problem on a fresh server, the store would show as closed for a short time. The payment webhook and the maintenance job also use this loader and must still be able to record money already paid, so they should keep getting usable settings and not an error.
- Needs database change: no
- Effort: small
- Confidence: high, because the fallback and the check that relies on it are both direct; it needs a failed read to happen, and an outside visitor has no obvious way to cause one

### Z03-2-SEC-03
- Category: Security
- Severity: Low
- Title: Customers can read internal details attached to their order history and messages
- What is wrong: The code that loads a customer's own order asks for every column of the order's history and messages. Those rows include the admin's internal account id, the email provider's message id and the reason an email failed. A customer cannot see these on the page as far as I traced, but the same rows can be requested directly from the database service with the customer's own login. This is a small leak of internal details, not of other customers' data, and the project's own rule is that nothing for the admin alone goes on a table a customer can read.
- Location: lib/commerce/orders.ts:318-319 (every column requested with the customer's own session, through loadOrderForOwner at 336); columns at supabase/migrations/0346_order_events.sql:28 and 32, supabase/migrations/0347_order_messages.sql:18-21; filled at app/admin/orders/actions.ts:948-956
- Evidence: `client.from("order_messages").select("*").eq("order_id", orderId)`. The orders table was limited to named customer columns in migration 0353, and OWNER_ORDER_COLUMNS follows that list. No matching column limit for order_events or order_messages was found in the migrations. The live permissions were not queried.
- How checked: code trace only
- Proposed fix: In loadOrderForOwner, request named columns only, leaving out actor_user_id, data, sent_by, resend_message_id and error. Then give the authenticated role select on those same columns only, as migration 0353 did for orders. Change the code first, because the limit would make the current all-columns read fail.
- What the fix could break: If the database limit goes live before the code change, customers' order pages would lose their history and messages. The order page must be checked for any use of the removed columns.
- Needs database change: yes
- Effort: small
- Confidence: medium, because the code and migrations agree but the live permissions were not checked

Outside my piece:
- app/api/guide/submit/route.ts:113-118 ignores a failed count, so its rate limit lets everyone through when the database read fails. This makes Z03-2-SEC-01 easier to abuse. app/api/beam/learn/route.ts:268-287 refuses in the same case.
