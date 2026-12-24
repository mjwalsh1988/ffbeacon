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
- ANSWERED by the owner 2026-12-23: (1) approved, the mid-season season pass
  takes 7.50 off for every season month already gone, starting in October
  (September stays full; October 29.99, November 22.49, December 14.99,
  January 7.49 on a 44.99 list). (2) approved, 21 days. (3) the owner says
  TEST_STRIPE_SECRET_KEY is now in .env.local.
- Stage A and Stage B part 1 are COMMITTED (not pushed), gate passed. BP-09
  is done. Running after that commit: BP-10 (Sonnet, Stage B part 2 plus the
  new season price rule), BP-11 (Sonnet, Stage D gate, preview, ads, menu
  mark, copy), and an Opus review of the committed Stage A and B1 writing its
  findings to the session scratchpad file review-b1.md. Then: a fix agent for
  the review findings, Stage C (customer pages: /plus, checkout,
  /my-beacon/membership), Stage E (admin members, settings, analytics),
  Stage F (testing).
- Opus review of the Stage A/B1 commit is DONE: 4 must fix, 10 should fix, 8
  optional, in the session scratchpad review-b1.md
  (C:\Users\mjwal\AppData\Local\Temp\claude\s\588894711782\scratchpad\review-b1.md).
  Must fix 1 (the coupon trigger refused expired -> paid, live on prod) is
  FIXED by migration 0399, applied 2026-12-23, file saved, uncommitted.
  Still to fix by an agent once B2a is back: a season order paid after its
  season ended; two upgrade orders using the same credit; the upgrade
  revoke-then-insert with no retry; then the should-fix list. Asked the
  owner: a yearly plan made free by a 100 percent coupon gets no Premium
  Review (lead pick), and a season payment landing after the season is
  flagged for the admin to refund (lead pick).
- D3 (menu mark and copy) is DONE, uncommitted, not yet lead reviewed or Opus
  reviewed: typecheck and lint clean, 935 tests. Mark shows whenever the
  premium switch is on (outline version for members), also on the phone
  bottom bar. Terms has a new "Beacon Plus memberships" section. Open items:
  no browser check of the mark on the narrow bottom bar; legal wording needs
  the owner's read; the Privacy page has no section on membership data yet
  (Stripe customer id, subscription state) and needs one.
- B2a (Stripe subscription module) is DONE, uncommitted, not yet reviewed:
  lib/membership/stripe.ts exports createSubscriptionForOrder(admin, {id})
  (created, existing, not-needed, no-card, past-renewal, superseded; throws
  when retryable), cancelSubscriptionNow(admin, row, reason, by?),
  cancelSubscriptionAtPeriodEnd, resumeSubscription, changeRenewalPlan(admin,
  row, plan, by?), ensureStripeCustomer. A newer purchase cancels any earlier
  live renewal. Webhook rules: fulfill invoice.paid only when billing_reason
  is subscription_cycle; Stripe status trialing counts as active; read
  current_period_end from the subscription items. Open: a failed cancel on
  refund only logs subscription_cancel_failed; the cron should retry it.
  B2b (webhook, Sonnet) launched next.
- D1 (Game Plan gate and locked page) is DONE, uncommitted, not reviewed:
  lib/membership/copy.ts, game-plan-gate.ts, locked-notice.ts,
  components/membership/locked-game-plan*.tsx, example-game-plan.tsx,
  game-plan-includes.tsx. Open: a non-member who orders a team review gets
  the full Game Plan snapshot in orders.context, readable through the API
  under their own RLS (decide: strip it from the owner-readable column or
  accept); switching the feature on after the date can serve cached full
  share images for about 25 hours; signed-out and between-season states are
  untested. D2 (ads, Sonnet) launched next.
- IMPORTANT: the context monitor hook reports the LEAD session's usage to
  sub-agents, so once the lead is past about 77 percent every sub-agent is
  told to stop after a few tool calls (one stopped at 5 calls and 87k
  tokens). A fresh lead session fixes this. Until then every brief must say
  the hook figure is the lead's and to keep working.
- D2 ads split in two: D2a (Sonnet, running) builds lib/membership/offers.ts
  and the ad components under components/membership from design lines 772 to
  937, no page edits. D2b (not launched) wires them: one slot at the end of
  LeagueShell keyed by league tab (design 4.8), BlueprintFeatureStrip on the
  static home page plus a signed-in paragraph in CockpitHome (4.3),
  blueprint-cta.tsx NEW_UNTIL removed (4.4), PostDraftOffer (4.10), the
  member Game Plan page (4.9). With sales off every page must stay exactly
  as today. No membership ad for a member or a reader with a pending
  membership order.
- D2a is DONE, uncommitted, not reviewed: lib/membership/offers.ts
  (offerFor, LEAGUE_TAB_OFFERS), lib/datetime.ts formatEasternLongDate, and
  components/membership/plus-home-strip.tsx, plus-overview-block.tsx,
  plus-league-note.tsx, review-row.tsx, review-league-note.tsx (plain props,
  nothing wired into a page yet). The home strip takes the old strip's
  preview as a prop. D2b wiring is still to launch.
- B2b (renewal webhook events) is DONE, not Opus reviewed:
  lib/membership/renewals.ts, notify.ts, lib/email/membership-emails.ts, the
  webhook route handles invoice.paid, invoice.payment_failed,
  customer.subscription.updated and .deleted. Open: when Stripe's deleted
  event beats our own row update during an upgrade or plan change the reason
  reads "customer" and an ended email goes out (set cancel_reason on the row
  BEFORE calling Stripe); the emails link to /my-beacon/membership, which
  does not exist yet (Stage C); a paid renewal whose fulfillment failed needs
  the repair cron (B2c); grace starts at past_due_since.
- 2026-12-23 STOPPING POINT for a fresh session. Everything above was run
  through the gate and committed as one commit (not pushed). The lead fixed
  one guard failure after D1: refuseLeagueView in
  components/league-view-refused.tsx takes a fourth argument, a rewrite of
  the sign-in notice, which the Game Plan page uses for the membership words.
- The context hook ~/.claude/hooks/gsd-context-monitor.js was changed at the
  owner's request: silent for sub-agents, warning at 12 percent remaining,
  critical at 6. If a sub-agent still reports a context warning early, the
  sub-agent detection in that file (agent_id, agent_type, transcript path)
  needs another look.
- OWNER DECISIONS, ANSWERED 2026-12-23 (final, do not ask again; also in
  docs/beacon-plus-plan.md under "Owner decisions, 2026-12-23"):
  A. Coupons and the included review. Only a membership a coupon makes
     FREE (nothing left to pay) includes NO team review of any kind. A
     coupon that only discounts the price still includes the review of the
     plan's tier (Basic with a season pass, Premium with a year), confirmed
     by the owner. For the free case, checkout says so clearly at the
     time of purchase, and offers an "upgrade" toggle to add a Basic Review
     or a Premium Review as an add-on at a discount. The discount is 10
     percent by default and the percentage is editable in admin (membership
     settings). Add-on prices come from the products table, never a literal.
     This sits beside the earlier rule for mid-season reduced prices (no included
     review, with a toggle to pay full price and get it).
  B. A season pass payment that lands after its season ended moves to the
     NEXT season automatically (no refund flag). Admin gets a button on that
     order that sends the customer an email saying the payment was applied
     late and that their access covers the next season, with its dates. The
     email is sent only when the owner presses the button, once, and is
     logged as a membership event.
  C. The Game Plan snapshot saved with a team review order moves off the
     customer-readable orders.context into a place only the admin (service
     role) can read. Needs a migration plus a backfill of existing orders.
- NEXT SESSION, in order: (1) build decisions A, B and C above (A touches
  perks.ts, pricing.ts, checkout and the settings; B replaces must-fix item
  2 of the review; C is a migration); (2) Opus fix agent for
  the three remaining must-fix items and the should-fix list in review-b1.md
  (copy that scratchpad file into the new session's brief early, the
  scratchpad can be cleared); (3) B2c housekeeping cron and the cancel,
  resume, change-plan actions with their emails; (4) D2b ad wiring; (5) Opus
  reviews (implementation, accessibility, security) of B2a, B2b, D1, D2a,
  D3, none of which has been reviewed beyond the lead's gate; (6) Stage C
  customer pages /plus and /my-beacon/membership; (7) Stage E admin under
  /admin/membership; (8) Stage F testing with TEST_STRIPE_SECRET_KEY and
  test clocks, the browser pass, then the live webhook event list; (9) a
  Privacy page section on membership data; (10) BP-05 after a push.
- LESSON: a context monitor hook stops sub-agents at about 77 percent, and
  two big Sonnet briefs died after only reading. Keep every agent brief
  narrow, name the exact files to read, and split stages into pieces.
- State at the last update (all uncommitted on top of the Stage A/B1 commit):
  new season price rule done in seasons.ts with tests; stripeRequest accepts
  DELETE. Running: B2a (Sonnet) lib/membership/stripe.ts, the session body
  change, renewal-start, refund cancel; D1 (Sonnet) Game Plan gate and locked
  page; D3 (Sonnet) menu mark and copy; Opus review of the commit writing
  review-b1.md in the scratchpad.
- Still to launch, in this order: B2b webhook events invoice.paid,
  invoice.payment_failed, customer.subscription.updated and .deleted in
  lib/membership/renewals.ts with their emails (per-invoice dedupe on the
  failed email; test-db needs unique stripe_invoice_id); B2c housekeeping
  (repair, expiry and renewal reminders, grace end; IssuedPerkCode needs a
  created flag so a code is emailed once; access.ts grace window reads the
  own subscription row) plus the customer actions cancel, resume, change
  plan and their emails; D2 ads (after D1; spec sections 4 of the design
  doc, components/membership, sales.enabled off means no membership ads, the
  home page is static so use settings and isFeaturePremium only); the fix
  agent for review-b1.md; Stage C; Stage E; Stage F.
- Earlier question text, kept for the record (asked 2026-12-23, both are admin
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

## Session 2 (2026-12-23, later the same day)

Read this block first; it is newer than everything above.

- Migrations 0400 (order_admin_snapshots, service role only: the full Game
  Plan view of a team review order) and 0401 (grant_membership_period, a
  one-transaction grant under a per-account lock; uniq_orders_open_membership,
  one open membership order per account; membership_periods
  .replaced_by_order_id) are APPLIED to production, files saved, types
  regenerated. Policies and grants checked: anon and authenticated can
  neither read the table nor execute the function.
- lib/membership/types.ts MembershipContext gained optional freeByCoupon,
  reviewAddOnKind, movedFromSeasonYear.
- Decision A as built: "free by coupon" = the membership price (list minus
  the mid-season reduction) less the coupon is zero or under 50 cents, before
  any upgrade credit. Then no included review; the buyer may add ONE review
  (Basic or Premium) at the review product's live price less
  settings.perks.freeAddOnDiscountPercent (default 10). The coupon never
  comes off the add-on. Action input is reviewAddOn: basic, premium or null.
- Decision C as built: orders.context.blueprint keeps generatedAt, overall,
  statusLabel, modelVersion; the view lives in order_admin_snapshots. Readers
  fall back to the legacy context field until the backfill runs.
  AFTER THE NEXT PUSH AND DEPLOY: run scripts/backfill-order-admin-snapshots.ts
  once (one order had a view on 2026-12-23). Not before: the live code still
  reads and writes the old place.
- Wave 1 is DONE and lead reviewed, uncommitted (commit after wave 2 and the
  gate):
  W1 Opus: grantPeriodForOrder goes through the RPC with 3 stale retries
  (the real function was exercised on production inside a rolled-back
  transaction: granted, existing, stale all correct); decision B
  (seasonForPayment in seasons.ts, context.movedFromSeasonYear, event
  payment_applied_late); findings 5, 6, 7 (events refund_after_upgrade,
  period_restored, revoke_failed), 10 (loadMembershipSettingsStrict, now
  used by create, reopen, renewals and stripe), 11, 16. Lead added: a window
  that starts after paid_at replaces nothing (no gap when a late pass moves
  to a coming season).
  W2 Sonnet: decision A, findings 2a (checkMembershipReopen rewrites an
  expired order from a fresh quote), 3a, 8, 15, 17, 18.
  W3 Sonnet: decision C (BP-18).
  W4 Sonnet: D2b ads on pages. lib/membership/ad-state.ts: ads need sales
  on; state "before" (paywall date ahead, "Free until" copy) or "on"; none
  for a member, an admin, a pending order or a failed read. With sales off
  nothing membership shows. Two visible changes even with sales off, both
  from the design: the NEW flag on the overview Game Plan link is gone, and
  the post-draft offer's check list is one line ("One payment. It does not
  renew."). The static home page reads no reader, so a signed-in member can
  see the guest strip when the cockpit member home is off.
- Wave 2 RUNNING (three Sonnet agents): (a) admin order side: the decision
  B button and email (event late_payment_email, once per order), findings
  7A and 3b notices, 12, 13, 14, 19, 20, 21, 22; (b) housekeeping in
  lib/membership/maintenance.ts hooked into the hourly order-maintenance
  cron (repair, expiry and renewal reminders, grace end, cancel retry);
  (c) app/actions/membership-manage.ts: cancel, resume, downgrade, with
  emails. The freeAddOnDiscountPercent admin field waits for Stage E.
- OPEN QUESTION for the owner (finding 9): a member with a monthly card
  renewal buys a season pass ahead of the season. Today a card purchase
  cancels the monthly renewal at once (a gap until August); a PayPal or
  Venmo purchase leaves monthly billing through the season (paying twice).
  Lead pick: monthly keeps renewing until the season pass starts, then
  stops by itself. Not built.
- Known and accepted, tell the owner: a reduced January pass paid late gets
  the whole next season (decision B read literally).
- After wave 2: gate, commit, three Opus reviews (implementation,
  accessibility, security) of everything since f8c91bdd, Stage C, Stage E,
  Stage F, Privacy section, BP-05.

## Session 3 (2026-12-23, a fresh lead session)

Read this block first; it is newer than everything above.

- STRIPE TEST KEYS: .env.local now holds both TEST_STRIPE_SECRET_KEY and
  TEST_STRIPE_PUBLISHABLE_KEY (the owner added the publishable key on
  2026-12-23). Both are for Stage F testing only. Run the dev server with
  STRIPE_SECRET_KEY (and NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY if a page needs
  it) set from the test pair in the process environment; never edit
  .env.local for the test. Any older line that says only the secret key
  exists, or that the publishable key must be asked for, is out of date.
- Wave 2 was found COMPLETE on disk when this session started (the earlier
  session died while it ran): the admin late-payment button and email,
  lib/membership/maintenance.ts in the hourly cron, and
  app/actions/membership-manage.ts (cancel, resume, change plan) with their
  emails. Lead read maintenance.ts and membership-manage.ts; typecheck and
  lint clean.
- SECOND OPEN QUESTION for the owner (from membership-manage.ts): may a
  suspended account still cancel its renewal? The design says yes (a person
  must always be able to stop a charge); today it is refused like every
  other action, because allowing it needs an owner-approved exemption in
  suspension-coverage.test.ts. Lead pick: allow cancel only.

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
9. TEST_STRIPE_SECRET_KEY and TEST_STRIPE_PUBLISHABLE_KEY are both in
   .env.local for testing (publishable key added later the same day). The lead may change
   the Stripe webhook event list (dashboard through Chrome, account Mjwalsh
   LLC, or the API). Ask the owner only if a publishable key is truly needed.
The stated defaults stand (no objection).

## Review B1 findings still open

Copied 2026-12-23 from the Opus review of commit f8c91bdd (the scratchpad
copy can vanish). Line numbers are that commit. Must fix 1 is FIXED
(migration 0399). Must fix 2 is REPLACED by owner decision B (move a late
season payment to the next season). The two owner decisions at the end are
ANSWERED (decisions A and B above). Mark each item here when it is fixed.

#### . A season pass can be paid for after its season is over
- Where: lib/membership/reopen.ts:61-74, lib/membership/grants.ts:56-63, lib/membership/periods.ts:121-130, and the callers in app/actions/commerce.ts (startStripeCheckoutAction, switchPaymentMethodAction).
- Scenario A, reopen: a season order placed in September 2027 (season 2027, 44.99) expires. In March 2028 the customer pays it from the order page. membershipReopenRefusal drafts for now, so it prices season 2028, also 44.99. The amounts match and it is allowed, but the stored context still says seasonYear 2027. The grant writes August 1, 2027 to February 1, 2028: already ended. Charged, no access.
- Scenario B, late confirmation: a Venmo season order placed January 28 is confirmed February 3. Same result.
- Fix: (a) when an expired membership order is reopened, compare seasonYear, replacesPeriodIds, upgradeFromPlan, includedReview, credit and coupon amounts as well as the total, and refuse if any differ (or rewrite the whole context from the new draft in the same update that reopens it). (b) In grantPeriodForOrder, if the computed window ends at or before paid_at, do not insert it silently: throw so fulfillment_failed is recorded and alert the admin. (c) In the admin confirm action, refuse a season order whose season has ended and say why.

#### . The same unused time can be credited to two upgrade orders
- Where: app/actions/membership.ts:100-111 (open order check, then a later insert) and lib/membership/grants.ts:46-54 (an already revoked period is ignored).
- Scenario A, in sequence: a season member places a yearly upgrade by Venmo with a 40.00 credit. It expires unconfirmed. They place a second upgrade by card with about the same credit and pay it; the season period is revoked. The admin later finds the Venmo payment and confirms the first order, which is allowed from expired. Its revoke matches nothing, its period is stacked after the first, and the 40.00 is credited twice. A second Premium code is issued too.
- Scenario B, race: two create requests at once both pass the open order check, and both orders are payable.
- Fix: (a) a partial unique index on orders(user_id) where context->>'kind' = 'membership' and payment_status in ('unpaid','awaiting_confirmation') and stripe_invoice_id is null; on 23505 redirect to the open order. Check for existing duplicates first. Reopening an expired order must handle the same error. (b) At grant time, check that every id in replacesPeriodIds is either live or was revoked by THIS order. If another order consumed one, do not grant silently: record it for the admin with the credit amount, and warn before a manual confirm. This needs a record of which order replaced a period, for example a replaced_by_order_id column.

#### . An upgrade can end the old access without starting the new
- Where: lib/membership/grants.ts:46-88.
- Scenario: the update revoking the old periods succeeds, then loadPeriods or the insert fails. The customer has paid twice and has no access. markPaidIfWon only wins once, and nothing in this commit calls fulfillMembershipOrder again (the hourly cron is a later stage).
- Related: two different orders for one account granted at the same moment both read the same coverage end and get overlapping windows, losing paid time.
- Fix: do the grant in one database function (service_role only, search_path set, execute revoked from public, anon and authenticated) that takes a per-user advisory lock, returns the existing period for the order if there is one, revokes, computes or verifies the window, and inserts in one transaction. If the window stays in TypeScript, pass it in along with the coverage end it was based on, and retry if that changed. Ship the retry cron before sales open.

### Should fix

#### . A mid-season pass is credited as if it had been used since August 1
- Where: lib/membership/periods.ts:124-130 with lib/membership/credit.ts:27-37 and eligibility.ts:107-114.
- Scenario: a pass bought December 1 gets a period starting August 1. Upgrading on December 2 credits about 61 of 184 days, one third of the payment, although the customer has used one day of the 62 they bought. The plan says to credit the unused part of what was paid.
- Fix: for credit, measure from the later of the period start and the order's paid_at. loadPeriodPayments already reads the order, so return paid_at with the amount. Alternatively start the granted period at max(season start, program start, paid_at).

#### . Credit is lost on a second upgrade
- Where: lib/membership/store.ts:87-92.
- Scenario: monthly 7.99, upgraded at once to a season pass with 7.99 credit, so amount_cents is 3700. Upgrading to yearly the next day credits from 3700, not 4499. The 7.99 paid is gone.
- Fix: net paid = amount_cents + context.creditCents (the credit used) - refunded_cents.

#### . Refunds around an upgrade go wrong in both directions
- Where: lib/commerce/orders.ts recordRefund (the membership block), lib/membership/grants.ts:127-155, app/admin/orders/actions.ts:338.
- Scenario A: a season pass is upgraded with a 43.00 credit, then the admin refunds the old season order in full. The customer keeps yearly access, the 43.00 credit and the 44.99 refund. A lost chargeback on the old order does the same.
- Scenario B: the upgrade order is fully refunded. The yearly period is revoked, but the season pass it replaced stays revoked and its unused Basic code stays off. The customer paid 44.99 and has no access.
- Fix: for B, when an upgrade order is fully refunded, clear the revocation on periods that order replaced and that have not ended, and switch their unused codes back on (use the link from finding 3). For A, warn the admin on an order whose period was revoked for 'upgrade', state the credit already given, and require confirmation; on a chargeback, write a membership event and an admin notice.

#### . Coupon codes can be guessed through the create action without a limit
- Where: app/actions/membership.ts:113-159. The older createOrderAction in app/actions/commerce.ts:163 and 196 has the same order.
- Scenario: a signed-in caller posts a candidate code with a wrong expectedCents. A bad code returns "That code is not valid."; a good one returns "stale". Neither reaches claimRateLimitSlot, so the preview action's limit is bypassed. Short admin codes are exposed. (Included-review codes are account locked, answer with the same message, and have about 31^10 values, so they are safe.)
- Fix: when a code is typed, claim the order-coupon-preview slot after normalizeCode and before resolveCoupon, in both actions. Leave the order-checkout claim where it is.

#### . A lower renewing plan can be left running beside a new purchase
- Where: lib/membership/eligibility.ts:47-60 and 91-128.
- Scenario: a member with a live monthly renewal buys a season pass in March. The season window (August) does not overlap the current month, so the purchase is kind 'purchase' with nothing replaced. Monthly keeps billing, including August to January, and the season subscription then hits uniq_membership_subscriptions_live.
- Related: a monthly renewal that lands while a Venmo upgrade waits creates a period not in replacesPeriodIds, so the upgrade starts after that month instead of now.
- Fix: decide explicitly what a live lower subscription means for a non-overlapping purchase, and carry its id in the context so the paid step cancels or reschedules it. At grant time recompute the replaced set from live lower-plan periods.

#### 0. Settings fall back to defaults when a price or a grant depends on them
- Where: lib/membership/settings.ts:19-33, used by draftMembership, grants.ts:56 and fulfill.ts.
- Scenario: the admin has changed the program start, season dates or review products. One failed settings read is memoized as the code defaults for a minute, and an order granted in that minute gets a permanently wrong window or code. If the start was moved EARLIER than February 1, 2027, the gate also opens for that minute.
- Fix: keep the fallback for display only. Add a strict loader that throws on a read or parse failure (a missing row may still mean defaults), use it for pricing and fulfillment, and do not memoize a failed read.

#### 1. A code swap that fails is never retried
- Where: lib/membership/perk-codes.ts:57-64 and 106-113.
- Scenario: a season to yearly upgrade issues the Premium code, then replaceEarlierCodes fails. The error is logged and swallowed. A rerun returns early because the code exists, so the Basic and Premium codes both work.
- Fix: run replaceEarlierCodes on the "already issued" and "raced" paths too (it is idempotent), and report its failure as a failed step without losing the issued code.

#### 2. Hand-confirmed card orders still promise a renewal
- Where: app/admin/orders/actions.ts:158-200 and lib/membership/renewal-start.ts.
- Scenario: a customer with an unpaid card order pays by Venmo directly and the admin confirms it. payment_method stays 'stripe' and context.autoRenew stays true, so the receipt says it renews automatically though no card was saved, and the next stage will try to start a subscription with no payment method.
- Fix: when a membership card order is confirmed without a verified Stripe payment, set autoRenew false and renewsAt and renewalCents null before marking it paid. In the renewal step, require a verified payment intent with a saved payment method.

#### 3. Unconfirmed PayPal and Venmo orders show dates that will change [UI pass]
- Where: components/commerce/membership-order-details.ts:18 and 22, used at components/commerce/order-sheet.tsx:285 and on the admin order page; also context.summary.
- Scenario: a monthly Venmo order placed March 1 shows access from March 1; it is confirmed March 3 and both dates move. The "Set when the payment is confirmed" fallback never appears because checkout always fills the dates.
- Fix: for a manual order not yet paid, show that fallback, "It does not renew.", and the plan name alone as the subject.

#### 4. The end date differs by one day on the same page [UI pass]
- Where: lib/commerce/describe.ts:86-91 against accessWindowWords at line 64.
- Scenario: a PayPal season pass says "through Jan 31, 2028" in the access row and "ends on" February 1, 2028 below it, because the exclusive end is printed as a date.
- Fix: when the end is midnight Eastern, print the last covered day in both, through one shared helper.

### Optional

15. A free order can be stranded. app/actions/membership.ts:198-207: if try_mark_order_paid errors, the zero-total order stays unpaid with no expiry and holds its code, and later purchases redirect to it until the customer cancels it. Check marked.error, cancel the order and return an error.
16. A redeemed code can come back. perk-codes.ts:164 skips a code held by an order. If the membership is refunded and that review order is later canceled, the code is active again. On membership revocation, switch off every code from that order; an order already holding it is unaffected.
17. A recurring coupon can bring a renewal under 50 cents (pricing.ts:104-112), for example 7.50 off 7.99. Refuse such a coupon for a card purchase, or apply the same waiver as the first payment.
18. pricing.ts:27 is missing a space after "=" (formatting only).
19. Every inactive review code reads "replaced", including one ended by a refund (perk-codes.ts:233 and components/commerce/included-review-state.tsx). Say "This code no longer works." [UI pass]
20. A refunded membership still shows its full access window in the order header (order-sheet.tsx:285). Omit it or label it as before the refund. [UI pass]
21. The coupon account lookup in app/admin/orders/actions.ts (writeCoupon, about line 829) reads a failed search as "No account has that email address", and a substring search capped at 20 accounts can miss an exact address. Use an exact, case-insensitive lookup that keeps failure apart from no match. [UI pass]
22. A coupon scoped to a review product accepts "recurring", which does nothing. Reject it or store "first". [UI pass]

### Owner decisions

- A yearly membership taken with a 100 percent coupon still issues a free Premium Review. The plan says each PAID year includes one. Recommendation: no included review when the total is zero because of a coupon; keep it when the total is zero because of upgrade credit.
- A season payment that lands after the season ended (finding 2). Recommendation: refund it, and do not move it to the next season without asking the customer.

### Checked, no defect found

- RLS is on for all five tables and the live policies match the matrix in the migration. anon and authenticated cannot execute either function; search_path is set on both. Row reads as anon and authenticated were not exercised.
- Nothing admin-only is on membership_periods or membership_subscriptions.
- Plan is an enum; price, user and coupon are derived on the server; a changed total is refused as stale. Order actions go through ownedOrder.
- Sales off is bypassed only for admins. An access period read failure denies.
- Membership orders skip the queue, the due date and the open-order count.
- Program start is respected, including inside a season. Month-end clamping, leap years and Eastern midnights read correctly.
- Two new orders racing for one code are held correctly by the advisory lock.
- UI pass, from the diffs: no wrong headings, labels, small-screen hiding, hardcoded colors, unescaped email values or non-ASCII punctuation found.

### Important cases with no test (judged from test names)

- Paying an expired order whose code was used by someone else (1).
- Reopening an expired season order after that season; confirming one late (2).
- Two upgrade orders paid against the same periods; concurrent creates (3).
- The insert failing after the revoke, then a retry (4). The existing tests cover only the order of the two steps and the lost insert race.
- Credit for a pass bought mid-season, and for a chain of two upgrades (5, 6).
- Refund of an upgrade order and of the order it replaced (7).
- A live lower subscription with a non-overlapping purchase (9).
- Failed settings read during a grant (10); swap retry (11).
- Admin confirming a card membership order (12); order page for an unconfirmed manual order (13); access row and end sentence agreeing (14).
- Coupon lock admin action: unknown email, clearing a lock.
- lib/membership/test-db.ts ignores or(), gt() and order(), and has no 1,000-row cap, so tests on it cannot prove those.
- The trigger and try_mark_order_paid have no SQL-level test in this commit.
