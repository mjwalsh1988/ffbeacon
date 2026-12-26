Reviewed: 79 files, 14948 lines. Skipped: nothing.

### Z03-1-WIR-01
- Category: Wiring
- Severity: Low
- Title: The Privacy page describes an email digest and stored favorite players that do not exist
- What is wrong: The Privacy page says we store your email digest choice and your favorite players, that we email digests to people who opted in, and that you can unsubscribe with the link in each one. There is no digest, no opt-in control and no such link. My Beacon itself lists the weekly digest as coming soon. A visitor who looks for the control the policy names will not find it, and a legal page should match what the site does.
- Location: app/privacy/page.tsx:160-161, app/privacy/page.tsx:513, app/privacy/page.tsx:573, app/privacy/page.tsx:746; supporting: supabase/migrations/0028_user_preferences_slim_and_sleeper_settings.sql:10-12 and 46-48, app/my-beacon/page.tsx:127-137
- Evidence: Migration 0028 drops all three columns and says why: "email_digest_enabled (no digest pipeline)" and "favorite_players (no follow feature; superseded by votes)". lib/database.types.ts shows no such column on user_preferences today. A search of app, components and lib finds a subscriber digest only on the Privacy page and in the My Beacon coming soon list.
- How checked: code trace only
- Proposed fix: Remove the digest and favorite players wording from the five places above. Check the word "theme" on line 160 at the same time: the account column for it was dropped in the same migration, and I did not trace where the day or night choice is kept now. Put the digest text back when the digest ships.
- What the fix could break: Nothing in the code. The owner should read the wording because it is a legal page, and the page's last updated date may need to change.
- Needs database change: no
- Effort: small
- Confidence: high, the columns are dropped and no sender or control turned up in the search

### Z03-1-WIR-02
- Category: Wiring
- Severity: Low
- Title: A donation receipt that fails for good is only recovered if someone runs a script by hand
- What is wrong: When a donation receipt cannot be sent, the site marks it and relies on a manual command to send it later. No schedule runs that command, and no admin page or alert shows that a receipt is waiting. Review orders do have an hourly retry. A donor could be told a receipt is on its way and never get one, and the owner would not know.
- Location: app/api/donate/webhook/route.ts:312-340; supporting: package.json:68, scripts/send-pending-donation-receipts.ts:66, app/donate/thanks/page.tsx:118, lib/commerce/maintenance.ts:220-228, supabase/migrations/0270_donation_receipts.sql:147
- Evidence: The route answers 200 for a deferred receipt, so Stripe never retries it, and its comment says "`npm run donate:receipts` drains it". The donation_receipts table is read only by this route and that script. vercel.json has no job for it. The hourly order job retries receipts for orders only.
- How checked: code trace only
- Proposed fix: Add one step to the hourly order maintenance job that counts donation receipts older than a few hours that are not sent or skipped, and emails the owner when there are any. Sending them from the job is also possible by moving the script's loop into lib, since it already claims each row before sending.
- What the fix could break: The alert alone is low risk, but it needs to say each receipt once so it does not email every hour. Automatic sending adds Stripe and email calls to the job.
- Needs database change: no
- Effort: small
- Confidence: high on the wiring, medium on how often it matters: Stripe retries an ordinary send failure for up to three days, so this needs a missing email key or a long outage. I did not check whether any receipt is waiting now

### Z03-1-WIR-03
- Category: Wiring
- Severity: Suggestion
- Title: A refunded or disputed donation is never recorded on the site
- What is wrong: The donation webhook acts only on completed payments. Refunds and chargebacks reach the orders webhook, which looks for a matching order, finds none and stops. The saved donation record keeps looking like a normal donation. Nothing on the site totals donations today, so no visitor sees a wrong figure, but the saved records cannot be trusted for bookkeeping.
- Location: app/api/donate/webhook/route.ts:57-60; app/api/orders/webhook/route.ts:384 and 441
- Evidence: HANDLED_EVENTS in the donation route holds only the two checkout session events. In the orders route both the refund and the dispute handler contain `if (!found) return { handled: false, reason: "no-order" };`.
- How checked: code trace only
- Proposed fix: Either accept this and say in the donation route's header that Stripe is the record for refunds and disputes, or, when no order matches, look the payment up in donation_receipts by its payment id and note the refund or dispute there.
- What the fix could break: The comment breaks nothing. The recording version touches the live payment webhook, so it must never turn a successful answer into a failure.
- Needs database change: yes, for the recording version only, which needs somewhere to store the refund or dispute
- Effort: small
- Confidence: high, both webhook routes were read in full

### Z03-1-WIR-04
- Category: Wiring
- Severity: Suggestion
- Title: A few leftover pieces in the checkout code are not used by anything
- What is wrong: The action that places a membership order returns a sign-in link that leads back to the Plus page, but the checkout form ignores it and builds its own link that keeps the chosen plan. Four other items are shared with the whole project although only their own file uses them. Visitors see no effect. The risk is that someone later uses the leftover link and buyers lose their chosen plan.
- Location: app/actions/membership.ts:71 and 116; components/commerce/checkout-parts.tsx:25 (METHOD_COPY); components/commerce/tier-card.tsx:31 (PriceBlock); app/admin/membership/settings/form-model.ts:14 and 40 (TEXT_FIELDS, FLAG_FIELDS)
- Evidence: components/membership/checkout-form.tsx:303-306 handles the "signin" answer with its own `/plus/checkout?plan=${plan}` link and never reads result.next. A search of app, components, lib and scripts finds no other file that names the four exports.
- How checked: code trace only
- Proposed fix: Have the action return the checkout link for the chosen plan and have the form use it, or drop the unused link. Remove the word export from the four items.
- What the fix could break: Very little. The type checker would catch a missed use.
- Needs database change: no
- Effort: small
- Confidence: high, a text search across the source found no other use

Outside my piece
- components/admin/products-manager.tsx:20 and 180-196: the product editor has a "My Beacon tile" placement checkbox, but no page reads that placement from a product. My Beacon shows its Orders tile from the store setting alone (app/my-beacon/page.tsx:147), so ticking or clearing the box changes nothing.
- Could not be checked from the code: whether all 14 event types listed at the top of app/api/orders/webhook/route.ts are registered in the Stripe Dashboard.
