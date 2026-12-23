# Handoff: Beacon Profile removal, Ask BEAM switch, Beacon Plus

Started 2026-12-23 from the owner's prompt (Downloads/beacon-plus.txt). The
previous handoff (League Pulse integrity fixes) was complete and is in git
history. Task lines: progress.md, heading "Beacon Profile removal, Ask BEAM
switch, Beacon Plus".

Working rules for this build, from the owner:
- The lead session orchestrates and reviews first. Sonnet sub-agents build,
  Opus sub-agents research, review and audit. Never a named agent.
- Update progress.md and this file after each atomic task.
- Commit at the end of each stage. Never push unless the owner says so.
- Open questions go to the owner in chat, grouped, in plain words. Stop and
  wait for the answers. Never leave questions only in a file.

## State

| Task | Status | What |
| --- | --- | --- |
| BP-01 | done | Three Opus audits |
| BP-02 | done | Ask BEAM master switch, stored off, migration 0397 applied |
| BP-03 | done | Beacon Profile removed from the code |
| BP-04 | done | Opus review of BP-02 and BP-03, findings fixed |
| BP-05 | pending | Beacon Profile database cleanup, only after the code is live |
| BP-06 | done | Beacon Plus: owner answers, docs/beacon-plus-plan.md, migration 0398 applied, types regenerated |
| BP-07 | done, lead reviewed | Pure rule modules in lib/membership/ (142 tests). Lead added: a season ending before the program start is never sold, a season window never starts before the program start, a remainder under 50 cents is waived (waivedCents), renewal reminder default 21 days. Opus review still owed (fold into the Stage B review). |
| BP-08 | done | docs/beacon-plus-design.md: the design and final copy for /plus, checkout, the locked Game Plan, ads, the menu mark and /my-beacon/membership. Section 8 lists old "no subscription" copy to change. Stages C and D build from it. |
| NAV-01 | done, committed | Phone menu sub menus fixed, menu descriptions shortened, Opus reviewed and followed up. Own commit, not pushed. Not yet checked: Beacon Brief category lines wrapping on a phone. |
| BP-09 | running | Stage B part 1 (Sonnet): membership orders through the store: types, products, locked and recurring coupons, settings, store reads, access, eligibility, grants, perk codes, fulfill (called from markPaidIfWon), emails, app/actions/membership.ts. lib/membership/renewal-start.ts is left as a marked stub for part 2. |
| BP-10 | next | Stage B part 2 (Sonnet): Stripe subscriptions, webhook events, renewals, cron, emails |
| BP-11+ | later | Stages C (customer pages), D (gate, preview, ads), E (admin), F (testing) |

- Stages A and the commits so far: 0398 and the plan are NOT committed yet;
  commit them with Stage A once BP-07 passes review.
- Agents share one working tree. Only the lead runs npm run build and commits.
- TEST_STRIPE_SECRET_KEY was not in .env.local on 2026-12-23 (owner told).
  Needed only for Stage F. Run the dev server with STRIPE_SECRET_KEY set from
  it in the process environment; never edit .env.local for the test.
- No publishable key is needed: checkout is Stripe's hosted page.
- Open with the owner (asked 2026-12-23, not blocking, both are admin
  settings): (1) from October the reduced season pass (37.49) costs more than
  paying monthly for the months left (31.96); the design agent suggests 7.50
  off per season month already gone (15.00 off in October). (2) renewal
  reminder moved from 7 to 21 days for season and yearly because some states
  want 15 to 45 days of notice on yearly renewals.
- Stage B part 2 brief (not yet written into a prompt): lib/stripe/client.ts
  gains DELETE; lib/membership/stripe.ts (ensure Stripe Customer in
  stripe_customers, ensure Stripe Product by fixed id per plan, add customer
  and payment_intent_data.setup_future_usage=off_session to a membership
  order's Checkout session, createSubscriptionForOrder with trial_end = the
  paid period's end (season: the August 1 after the covered season starts),
  price_data from renewalAmount, default_payment_method from the paid
  PaymentIntent, idempotency key by order id, metadata product
  ffbeacon_membership); cancel at period end, resume, immediate cancel on
  upgrade or full refund, downgrade as a price and interval change with no
  proration; webhook events invoice.paid (renewal order unique on
  stripe_invoice_id, markPaid path, grant, perk, receipt then code email),
  invoice.payment_failed (past_due, email), customer.subscription.updated
  and .deleted; cron steps in the hourly order-maintenance run: repair
  fulfillment for paid membership orders missing a period, code or
  subscription, expiry reminders, renewal reminders, end access after
  graceDays; emails for each; tests. The existing webhook test asserts
  invoice.paid is unhandled and must be updated legitimately.

## BP-05: database cleanup, only after the owner has pushed and the deploy is live

The live site still reads the signal tables (My Beacon layout, Long Shot
leaderboard, sign-out, sitemap, and its prebuild reads
signal_reserved_handles). Dropping first breaks production. It permanently
deletes 13 claimed handles (3 published: bigkahuna, kylethecaveman, mjwalsh),
3 posts, 1 reaction and 6 uploaded images. Tell the owner before running it.

One migration, next free number, saved and applied together, then regenerate
lib/database.types.ts and rerun the gate:
- Drop policies user_ranking_boards_select_profile_public and
  user_ranking_board_players_select_profile_public.
- Drop tables signals, signal_posts, signal_post_images, signal_comments,
  signal_follows, signal_handle_history, signal_reactions,
  signal_reaction_counts, signal_reaction_types, signal_reports,
  signal_reserved_handles.
- Drop functions signal_comments_enforce_limits, signal_follows_sync_count,
  signal_post_images_block_when_gif, signal_posts_block_gif_when_images,
  signal_posts_enforce_limits, signal_reactions_sync_count,
  signal_reports_dismiss_on_comment_delete,
  signal_reports_dismiss_on_post_delete, signal_reports_enforce_insert,
  signals_guard_handle, signals_record_handle_change,
  signal_target_publicly_viewable(text, uuid), signal_gif_valid(jsonb),
  signal_links_valid(jsonb).
- user_ranking_boards: drop constraints chk_ranking_board_primary_visible and
  user_ranking_boards_profile_top_n_check, indexes
  idx_user_ranking_boards_profile and uniq_user_ranking_boards_primary,
  columns profile_visible, profile_is_primary, profile_sort, profile_top_n.
- user_preferences.sleeper_league_settings: strip keys featured_league_id,
  shown_league_ids, signal_league_ids; update the column comment. Keep bio and
  avatar_path.
- storage.objects policies signal_media_select_own, _insert_own, _update_own,
  _delete_own. Empty and remove buckets signal-media (6 objects) and
  signal-reaction-emojis through the Storage API. Keep user-avatars and
  order-files.
- Guide content. Delete guide_pages my-signal and creator-profile (entries
  cascade). Delete entries 0aa6b4bd-2a92-4f75-91ba-9b2344a522ce,
  8f7b7b71-68f6-4e7b-974d-abbf2a03dff0, d095f260-48c4-46f8-adc4-e0cd0066e366,
  6dc0141c-4236-47d7-9d2f-6e127d6dc25f, b3650877-8345-49ee-8baf-17815f292401,
  c8c69cd5-1d62-498b-a9c0-f3753acbad4a, 632bbb8b-2095-4988-be15-006f7d82c7c5.
  Reword to drop the profile: c6f20e06-95a7-42af-881f-8d306edfc497,
  dba6511c-7cde-476a-9001-0d9cec56c033, 12243522-e587-4569-a2d1-4160262e2f50,
  92d7355f-7e3d-487d-9c11-bbb5cf3406f4, d7de88cf-edef-4214-ad8d-f20f873a0c9a,
  ea4b9e8e-04c5-447d-92c0-fcce596e25be, 144f55ef-edb6-467c-8afa-dec399f8bef4,
  aea0f510-0990-4a84-8e15-5cb1417a3f0f, c508c6ec-6bd4-4f95-9548-8b85653d0459.
- Verify: pg_policies, anon and signed-in reads of ranking boards, 404 on the
  three old profile URLs, editor redirects, the sitemap index, My Signal home,
  sleeper-leagues, My Beacon and Long Shot pages.
- Owner afterwards: remove GIPHY_API_KEY from Vercel, and remove
  /sitemaps/profiles.xml in Search Console if it was submitted on its own.

## BP-06: Beacon Plus, facts the design rests on

Prices: monthly 7.99, yearly 89.99, season pass 44.99 (August 1 through
January 31). Name: Beacon Plus. It gates the Game Plan first; later features
join the same membership, so entitlements are central and feature-keyed.

From the audit (2026-12-23):
- No subscription, membership or entitlement code exists. Stripe is REST with
  no SDK (lib/stripe/client.ts, GET and POST only), mode "payment" only, no
  Stripe Customer. PayPal and Venmo are links confirmed by hand in admin.
- One order row is one payment. markPaidIfWon in lib/commerce/orders.ts is the
  single paid path (RPC try_mark_order_paid), which always queues review work
  and sets due_at; a membership order must not enter the review queue or count
  toward maxOpenOrders.
- Every order today needs a team or a trade (CHECKs on products.intake_form
  and placements, the order input union in lib/commerce/intake.ts,
  describe.ts, order-sheet.tsx, emails).
- Coupons (lib/commerce/coupons.ts): no account lock, no code generator,
  redemptions counted from orders, count-then-insert is not atomic.
- Webhook app/api/orders/webhook/route.ts handles checkout session, refund and
  dispute events; route.test.ts 213-218 asserts invoice.paid is unhandled.
- Guard: lib/security/order-pages-auth.test.ts expects exactly six admin order
  pages and requireAdmin at the top of every admin action.
- Game Plan page app/leagues/[league_id]/game-plan/page.tsx renders on the
  server; gate before readCachedBlueprint (237) and loadBlueprint (425).
  Ungated today: both share image routes under app/api/og/blueprint, page
  metadata, the grade in BlueprintCta on the league overview, and the
  Blueprint snapshot inside a team review order.
- Nav: components/league-shell/jobs.ts LEAGUE_JOBS (Game Plan 82-89).
- Ads today: components/commerce/review-strip.tsx, review-rail.tsx,
  review-offer-section.tsx, post-draft-offer.tsx, trade-review-offer.tsx,
  components/blueprint-feature-strip.tsx (guest home),
  components/league-blueprint/blueprint-cta.tsx.
- Reminder cron: app/api/cron/order-maintenance (hourly),
  lib/commerce/maintenance.ts. Emails: lib/email/order-emails.ts.
- Copy that says free or no subscription must be reread: app/terms/page.tsx
  374-383, 414-415, 437; app/leagues/[league_id]/review/page.tsx 231, 265;
  components/blueprint-feature-strip.tsx 80; review-offer-section.tsx 116;
  post-draft-offer.tsx 130; app/api/og/blueprint card tagline; others listed
  in the audit (about, contact, donate, home, privacy, llms, json-ld).

Nine decisions asked of the owner on 2026-12-23, with the lead's pick:
1. Paywall start date: February 1, 2027 (not January 1), editable in admin.
2. Season pass by card renews every August 1.
3. Monthly is card only; Venmo and PayPal for season and yearly.
4. Coupons apply to the first payment only.
5. A new account-locked review code with every paid season or year, valid 12
   months.
6. Mid-season season pass price steps down 7.50 on the first of each month
   from October; only a full-price pass earns the free basic review.
7. Non-members still see the overall grade on the league overview.
8. Season pass is 44.99.
9. Stripe: test mode keys available? May the lead change the webhook event
   list through the API?

Defaults stated to the owner (in force unless they object): rewrite the Terms
recurring-charge sections; all sales final, cancel keeps access to period end;
7 days of access during failed-renewal retries; manual payments start access
on admin confirmation; upgrades credit unused days, downgrades apply at period
end; season to yearly swaps an unused basic code for a premium one; members
can open any team's Game Plan in a league they can view; admins always have
access; membership orders stay out of the review queue and open-order limit;
reminders 14 and 3 days before a non-renewing end and 7 days before a yearly
or season renewal.

Answers from the owner, 2026-12-23 (these override the picks above):
1. Paywall starts February 1, 2027, editable in admin.
2. Any card purchase (monthly, season, yearly) starts an auto-renewing
   subscription, with renewal reminder emails.
3. Venmo and PayPal ARE offered on every plan, monthly included, but subtly
   (not advertised; the card subscription is pushed). A manual payment buys
   one period with no renewal. Show a note that it is a one-time payment for
   one period and that activation can take up to 24 hours because the owner
   marks it paid by hand. Reminders tell them to pay again to extend.
4. A coupon can be created as first payment only or as a recurring discount.
5. A new account-locked review code with every paid season or year, renewals
   included. Each renewal sends the receipt plus a second email with the code.
6. Mid-season season pass: full price August and September, then 7.50 off on
   the first of each month from October. A reduced pass has no free review by
   default; a toggle adds the free basic review back for
   min(the discount, the basic review's live price from the products table).
   Never hardcode the review price.
7. Non-members see the real overall grade plus a detailed teaser built from
   EXAMPLE content (an example trade idea and so on), never from their real
   Game Plan, with a sales list of what is included.
8. Season pass is 44.99.
9. TEST_STRIPE_SECRET_KEY is in .env.local for testing. The lead may change
   the Stripe webhook event list (dashboard through Chrome, account Mjwalsh
   LLC, or the API). Ask the owner only if a publishable key is truly needed.
The stated defaults stand (no objection).
