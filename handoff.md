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

- Wave 1 and wave 2 are COMMITTED as da664412 (gate passed, not pushed).
- RUNNING after that commit (ten agents, all unnamed):
  Sonnet builders: C1 /plus sales page (app/plus), C2 /plus/checkout, C3
  /my-beacon/membership (plus the My Beacon menu entry and a block on the
  orders page), E1 /admin/membership members list, member page, grant,
  extend, remove, change actions, the admin menu entry and section layout,
  E2 /admin/membership/settings, E3 /admin/membership/analytics with
  lib/membership/analytics.ts.
  Opus reviewers of f8c91bdd..da664412, findings written to the session
  scratchpad (C:\Users\mjwal\AppData\Local\Temp\claude\s\746819922944\scratchpad):
  review-impl.md, review-a11y.md, review-security.md.
  Opus research: Game Plan customization options (see GP-CUSTOM below).
- When they return: lead review of each builder's work, fix agents for the
  three review files, gate, commit Stage C and Stage E, then Opus reviews of
  Stage C and E, then Stage F testing, the Privacy section, BP-05.
- GP-CUSTOM (new owner task, 2026-12-23): let a member customize their own
  Game Plan, for example mark players never to be offered in its trade
  suggestions. Order the owner set: (1) Opus research of how the Game Plan
  works, (2) the lead gives the owner a list of possible customizations with
  picks, (3) STOP for the owner to approve or deny each, (4) Sonnet build,
  (5) Opus review, (6) its OWN commit, separate from the membership commits.

- GP-CUSTOM research is BACK (Opus, 2026-12-23) and the list was put to the
  owner; WAITING for approve or deny per item. Facts for the build brief:
  - Engine is lib/league-blueprint/ (loader data.ts:119, rebuild data.ts:198,
    assembler build.ts:145, calls.ts, strategy.ts, partners.ts,
    priorities.ts, grades.ts). Values are always FF Beacon's. No waiver
    section exists.
  - One stored row per league, roster, season and source, shared by every
    reader, 12 hours (cache.ts:248). types.ts rule 3: a stored view never
    depends on who is looking. The grade teaser, share images and the team
    review snapshot read that row. A personal result must NEVER be written
    there: keep a second, per-member result (calls, buys, strategy,
    partners, priorities only) whose fingerprint is the shared fingerprint
    plus a hash of the choices. The in-flight key at data.ts:179 has no
    user in it; personal builds need their own. No choice may change
    grades, standing, ranks or values.
  - Never trade away: exclude in givablePool and anchorCandidates
    (lib/trade-finder/packages.ts:538, 639), not only protectedIds
    (data.ts:377, filters after the 40-result cap); computeCalls must stop
    saying Sell or Cut for a kept player; new empty-shape wording
    (strategy.ts:118). Never target: filter acquirablePool
    (packages.ts:333). Never trade with a team: skip in both engine loops
    (lib/trade-finder/engine.ts:1024, 1173), buy targets and partners,
    without removing the team from league baselines. Direction override:
    trades already take it (data.ts:391), calls, partners and priorities
    need it too, dynasty only, worded as the member's chosen plan. Wanted
    positions: findTrades already takes wantPositions and givePositions.
    Not interested: excludeKeys plus the existing trade_suggestion_declines
    table (14 days, shared with Trade Ideas); the stored card has no deal
    key yet (strategy.ts:232). Players to move: offerPlayerIds sends all
    named players together, so it needs one run per player and its own
    block.
  - Storage: a new user-owned table (user, Sleeper league, roster; own-row
    policies, no anon) for choices; a service-role-only table for personal
    results, pruned like the shared cache. Apply only to the member's own
    team, matched on the saved Sleeper handle, not the page's ?username=
    own flag (page.tsx:241). Show "Customized by you" with a reset and a
    link to the standard plan.

- ALL SIX page builds are BACK, uncommitted. Lead reviewed: /plus (and
  /plus/example), /admin/membership/settings. Not yet lead reviewed:
  /plus/checkout, /my-beacon/membership, /admin/membership (members),
  /admin/membership/analytics. None opened in a browser.
- ALL THREE Opus reviews of f8c91bdd..da664412 are BACK. Accessibility: a
  fix agent took all of it (design wins on the Plus mark: shown only while
  the paywall is really in force). Implementation (5 must, 11 should, 5
  optional) and data safety (1 must, 5 should, 10 optional) are copied in
  full at the END of this file under "Session 3 review findings".
- OWNER ANSWERS 2026-12-23 (final):
  D. A monthly card member who buys a season pass before the season starts
     gets a CHOICE at checkout, nicely designed: (a) end the monthly renewal
     at the end of its current cycle, or (b) keep monthly running until the
     season starts, when monthly ends and the season pass takes over.
  E. A suspended account CAN cancel a renewal or a payment (cancel only).
     This is the owner-approved exemption suspension-coverage.test.ts asks
     for.
- Fix work split by file so agents do not collide:
  A1 (Opus) renewals.ts, the webhook, access.ts: impl M1, M2, S1 (grant by
     the billed plan), S2, S8, S9 (renewals side), O1; safety O10.
  A2 (Opus) stripe.ts, renewal-start.ts, maintenance.ts,
     membership-manage.ts, lib/stripe/client.ts: impl M4, M5, S1 (refuse a
     plan change while a cycle invoice is draft or open), S7, S9 (stripe
     side), S10, O2, O3, O4; safety S1 (test and live mode kept apart), O2,
     O3, O8; owner answer E.
  B (Opus) grants.ts, eligibility.ts, store.ts, seasons.ts, reopen.ts,
     settings.ts, lib/commerce/stripe.ts, app/actions/membership.ts, admin
     order actions: impl S4, S5, S6, S11; safety S2, S5, O1, O4, O5, O6.
  THEN, after those three: agent C for impl M3 (a live smaller renewal is
     replaced by a bigger purchase with any payment method) together with
     owner answer D (it spans eligibility, context, renewal-start and the
     checkout form), plus the checkout follow-ups below.
  LEAD, migration 0402: revoke default grants on the service-role-only
     membership tables (safety O7); block deleting a subscription row that
     is still live so an account delete cannot orphan a Stripe renewal
     (safety S4); a service-role function for an admin comp grant under the
     same per-account lock (admin members agent's note).
- Checkout follow-ups not yet decided by the owner (lead picks in force
  unless they object): store the renewal consent time and sentence with the
  order; send a card buyer to /my-beacon/membership?welcome=1 after paying
  (design 2.8). Member page follow-ups, asked 2026-12-23, no answer yet: an
  "Update your card" button (Stripe billing portal) and a "Keep my current
  plan" button to undo a scheduled move down.
- OWNER ANSWER 2026-12-23: both member page follow-ups are APPROVED: build
  the "Update your card" button (Stripe's hosted billing portal) and the
  "Keep my current plan" button that undoes a scheduled move down at no
  charge.
- GP-CUSTOM APPROVED by the owner 2026-12-23: build ideas 1 to 6 (players I
  will not trade, incl. own picks; not interested, show another; players I
  do not want; teams I will not trade with; my direction, dynasty only;
  positions I want). Ideas 7 to 14 are NOT approved. Decisions A, B, C were
  not answered, so the lead picks stand and are reported: A the never-trade,
  never-target and never-team choices also apply on Trade Ideas; B a team
  review order shows the member's choices to the admin; C members only,
  and signed-in readers too while the Game Plan is still free. Process the
  owner set: one Opus build agent (split if needed), lead review and fixes,
  a separate Opus review, fixes, then its OWN commit, no push.
  OWNER 2026-12-23, final: picks A, B and C are all APPROVED, and the
  sequencing below is approved. Added requirement: on BOTH the Game Plan
  and the Trade Ideas page the member has an easy way to see their current
  choices and change them freely, and each place says plainly that a
  change applies everywhere on the site (Game Plan and Trade Ideas), not
  only on the page they are on. One shared panel component, one stored set
  of choices.
  OWNER 2026-12-23, HARD RULE: customizations apply ONLY to the member's
  OWN team, on the Game Plan and on Trade Ideas. A member can never
  customize another team's Game Plan they can view (it would let people
  hand out tailored plans to friends). Enforce on the server on every save
  and every personal build: the roster must belong to the Sleeper account
  saved on the signed-in account. Never trust the page's "own" flag, which
  follows ?username= in the link (game-plan page.tsx:241), and never trust
  a roster id from the request. No panel, no personal result and no
  "Customized by you" on any other team. The build agent must also report
  how a saved Sleeper handle is set and changed (can one account save
  several, or swap freely to a friend's?), since that is the remaining way
  around the rule.
  OWNER 2026-12-23, HARD RULE on sharing (part of the GP-CUSTOM build):
  once the paywall is in force, the shareable Game Plan image is available
  ONLY to a member for their OWN team (same server-side ownership rule as
  the customizations). No share control at all on another team's Game
  Plan. What a member shares is the image, or a link to the image, never a
  link to the Game Plan page, because nobody else can open that page. The
  image link must only be obtainable by the owner (minted on the server
  after the ownership and membership check, not a guessable public URL by
  league and roster id). The build agent must first read how sharing works
  today (the two routes under app/api/og/blueprint, the share button on the
  Game Plan page, page metadata and og:image, lib/membership/
  game-plan-gate.ts) and report what changes. ASKED the owner, no answer
  yet: may a member still OPEN the full Game Plan of other teams in their
  league (accepted default so far: yes), lead pick yes with no sharing and
  no customizing there.
  OWNER 2026-12-23, ANSWERED, HARD RULE (replaces the accepted default "a
  member can open any team's Game Plan in a league they can view"): once
  the paywall is in force a member can open the full Game Plan ONLY for
  their OWN teams (the roster owned by the Sleeper account saved on their
  FF Beacon account, checked on the server). Every other team shows the
  locked preview with the overall grade, exactly as a non-member sees it.
  Admins keep full access. Before the paywall date nothing changes (free
  for everyone, every team). Part of the GP-CUSTOM build, since it shares
  the ownership helper. Copy to fix with it: /plus "Open it for any team in
  a league you can view" (components/membership/plus-page-view.tsx), the
  locked page and ads wherever they promise other teams,
  docs/beacon-plus-plan.md ("A member can open any team's Game Plan") and
  docs/beacon-plus-design.md. The locked page for a member looking at
  another team needs its own words (they are a member; this plan is for
  that team's manager), not a sales pitch.
  SEQUENCING: launch it on a clean tree right after the membership pages
  and review fixes are gated and committed, so its commit can be split out
  by path (it edits the Game Plan page, which has uncommitted membership
  changes until then). Migration number: next free at that time.
- Accessibility fixes are DONE (all 18), full suite 11,751 passing. Needs a
  browser check: the Plus tag on a 360 px phone tab and at 200 percent
  text. Design doc still has old copy in 3.3, 3.4, 4.4 and 4.6 to bring in
  line with the fixed pages.
- Small cleanups queued: wire settings.manualActivationHours into the fixed
  "24 hours" copy; add /plus to llms.txt; /plus member line should use the
  end of all coverage, not the first window; a past-due member in grace
  with no running period sees the non-member /plus page.
- DO NOT use the Stripe test keys against this database until safety S1
  (A2) is fixed and committed.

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

## Session 3 review findings (copied 2026-12-23; mark each when fixed)

Beacon Plus implementation review, f8c91bdd (exclusive) to da664412 (inclusive)

Method: read by hand at da664412. No tests, build, database or Stripe calls were run, so every scenario below is reasoned from the code, not reproduced. Line numbers are da664412.

Stripe facts several findings rest on (from Stripe's docs through a web search, not tested here):
- At a renewal date T, Stripe rolls the subscription to the next period and creates a DRAFT invoice. It finalizes and charges it about one hour later.
- Canceling a subscription outright turns off automatic collection on its draft and open invoices. cancel_at_period_end does not touch the draft already made for the new period (this second half is my reading of the docs). Confirm both with a Stage F test clock.

Counts: 5 must fix, 11 should fix, 5 optional.


MUST FIX

M1. A renewal is charged but never recorded when its plan is off sale
Where: lib/membership/renewals.ts:204-206 (createRenewalOrder), through loadMembershipProducts in lib/commerce/products.ts, which reads active products only.
Scenario: the admin switches Beacon Plus Monthly off sale to stop new sales. Existing monthly subscriptions keep running at Stripe. On the next renewal the card is charged, invoice.paid arrives, there is no active product, and the handler throws. The webhook answers 500 on every retry for about three days, then Stripe gives up. The member has paid, with no order, no period, no receipt and no review code. The only trace is a console line.
Fix: load the product for a renewal by membership_plan without the is_active filter, as renewalTerms in stripe.ts:158-164 already does. Keep the active filter for new purchases. Add a test with is_active false.

M2. Every renewing member loses access for about an hour at renewal
Where: lib/membership/access.ts (hasFeatureAccess and inGrace). inGrace answers only for status past_due.
Scenario: a card member's period ends at T, which is also the Stripe trial_end. Stripe drafts the invoice at T and charges about an hour later. Until invoice.paid is handled there is no live period, and the row says active, not past_due, so the Game Plan shows the locked sales page to a member in good standing. A season member is locked out for the first hour of August 1. A webhook outage makes the gap as long as the outage. (Later monthly renewals mostly hide this, because the new period starts at the paid time and so ends about an hour after the next T.)
Fix: treat a renewal in progress as access: the row is active, cancel_at_period_end is false, and the renewal date it was waiting for passed a short time ago (for example 24 hours). current_period_end cannot be used alone, because customer.subscription.updated moves it to the next period at T. Use the end of the newest period linked to the subscription; for a season pass use the current season's start. Apply the same rule in loadAdReader and readPlusMark, so the member is not sold to in that hour.

M3. Buying a bigger plan by PayPal, Venmo or a 100 percent coupon can leave the smaller plan's card renewal charging
Where: lib/membership/renewal-start.ts:20-22 with lib/membership/eligibility.ts:91-128.
The old renewal is canceled on a non-card purchase only when context.upgradeFromPlan is set. planPurchase sets that only when a smaller plan's PERIOD overlaps the new window. It never looks at the live smaller SUBSCRIPTION.
Scenario A: a season pass member whose card renews August 1, 2028 buys a yearly membership by Venmo in March 2028. The season period ended January 31, so nothing overlaps and the order is kind "purchase" with upgradeFromPlan null. On August 1 the card is charged 44.99 for a season the paid year already covers. This is the normal state of every renewing season member from February to July.
Scenario B: a monthly member's card is declined, the month has ended and the row is past_due. They buy a year by PayPal to fix it. Stripe keeps retrying the monthly card, and a later success charges them and restarts monthly renewals beside the year.
This is wider than open question 9 in handoff.md, which covers only a monthly member buying a season pass ahead of time.
Fix: put the live lower subscription's id in the draft and context whenever the new window covers its next charge, and have startRenewalForOrder replace that renewal for any payment method. The "season bought ahead" case can still wait for the owner's answer.

M4. A failed cancel of the old renewal is never retried when the upgrade was not paid by card
Where: lib/membership/maintenance.ts, missingFrom (the noRenewal test), with renewal-start.ts:21 and stripe.ts:430-432.
Scenario: a monthly card member upgrades to yearly by Venmo, or the credit or a coupon covers the whole price. Stripe times out on the DELETE, replaceEarlierRenewal throws and the renewal step is recorded as failed. The hourly repair selects an order for its renewal only when payment_method is stripe and autoRenew is true, so this order never qualifies. retryCancels reads only subscription_cancel_failed events, which only a refund writes. The monthly card is charged every month beside the paid year.
Fix: when replaceEarlierRenewal fails, write subscription_cancel_failed with the old subscription's id, and store the reason in the event so retryCancels cancels with "upgrade" and not its fixed "refund". Or have missingFrom also select a paid order with upgradeFromPlan whose account still has a live subscription from an earlier order. Test: a Venmo upgrade, Stripe 500 once, then the cron.

M5. Canceling in the hour after a renewal date says "You will not be charged again", then the card is charged
Where: app/actions/membership-manage.ts (cancelMembershipRenewalAction, the atOnce choice) and lib/membership/stripe.ts:263-287.
Scenario: a yearly member's renewal date is 10:00. At 10:20 they cancel. The row is active, so the code sets cancel_at_period_end at Stripe, which now applies to the NEW year. The draft invoice is finalized near 11:00 and 89.99 is charged. The email already said no more charges. The M2 lockout in the same hour makes a cancel then more likely.
Fix: before choosing, read the subscription and its latest invoice at Stripe. If a subscription_cycle invoice is draft or open, cancel at once with cancelSubscriptionNow (paid periods are not touched), and delete the draft or void the open invoice if its automatic collection is still on. If the invoice is already paid, set cancel_at_period_end and state the new end date.


SHOULD FIX

S1. A renewal is granted by the plan on our row, not the plan that was billed
Where: lib/membership/renewals.ts:203 (plan = row.plan), with changeRenewalPlan in stripe.ts:347-374.
Scenario A: a yearly member moves to monthly. Stripe accepts the change, then the updateRow at stripe.ts:362 fails. The action says "Nothing changed". The updated webhook syncs status, dates and the cancel flag but not the plan. The next invoice is 7.99, the row still says yearly, and the member gets a full year and a Premium Review code. Only a renewal_amount_mismatch event is written.
Scenario B: in the draft hour after a yearly renewal date the member moves to monthly. row.plan becomes monthly, then the drafted 89.99 invoice is paid and one month is granted for 89.99.
Fix: take the plan from the invoice line (the product id maps through STRIPE_PRODUCTS). In handleUpdated, sync plan and amount from the subscription item. In changeRenewalPlan, refuse while a cycle invoice is draft or open.

S2. Subscription events are trusted in whatever order they arrive
Where: lib/membership/renewals.ts:423-439 (handleUpdated).
Scenario A: a season renewal is declined on August 1. customer.subscription.updated (past_due) is handled, but invoice.payment_failed hits a database error and waits for Stripe's retry. The row is past_due with past_due_since null. graceEndsAt then has only the period that ended January 31, so grace looks over since February. The next hourly run cancels the renewal at Stripe and emails that the membership ended, with no grace days and no card retries.
Scenario B: an older "updated" event is retried after a newer one. A stale "active" ends grace access for a past_due member. A stale "past_due" after a paid yearly renewal leaves the row past_due: resume and plan change are refused, and no renewal reminder goes out while it stays that way. A stale cancel flag can show "canceled" on a renewal that will charge.
Fix: in handleUpdated, read the subscription from Stripe and write that, as handleInvoicePaid does. Set past_due_since when the status becomes past_due and it is null. In endGrace, skip a row with no past_due_since.

S3. The declined-card date is months in the past for a season pass
Where: lib/membership/renewals.ts:395-399 and declined() in app/actions/membership-manage.ts.
Both add graceDays to the end of the latest period. graceEndsAt in access.ts, which decides real access, uses the later of that end and past_due_since.
Scenario: a season renewal is declined August 1, 2028. The email says "Your access continues until February 8, 2028." Resume or change plan says "Update it by February 8, 2028 to keep Beacon Plus." The real end is August 8.
Fix: use graceEndsAt in both places, with the past_due_since just written.

S4. Before the paywall date, an upgrade credits a period without ending it
Where: lib/membership/grants.ts:142-144 (replaces is empty whenever window.startsAt is after paidAt).
Every window bought before February 1, 2027 starts later than its payment, so no upgrade in the launch period ends what it replaced.
Scenario A: in January 2027 a member buys monthly (February 1 to March 1), then upgrades to yearly with a 7.99 credit. The monthly period is not revoked. If its order is refunded later there is no "credit already given" check or refund_after_upgrade event, because both look for revoked_reason upgrade. The same with a 44.99 season pass gives 44.99 of credit and a 44.99 refund.
Scenario B: two yearly orders credited for the same month (one Venmo order expired and confirmed later, one paid by card) both grant. The replaced_elsewhere guard checks only p_replaces, which is empty. This is earlier finding 3 again for the whole pre-launch period.
Fix: pass every replaced period that loses nothing by ending now: one that has not started, or whose remaining time begins at or after window.startsAt. Leave out only a period giving access now when the new window starts later (the late season case). In that case the order still carries the credit, so also check for double credit there.

S5. Upgrade credit pays back a review add-on the customer keeps
Where: lib/membership/store.ts:123-127 (netPaidCents is the whole charge), used by eligibility.ts.
Scenario: a 100 percent coupon makes a season pass free, and the buyer adds a Premium Review for its price less 10 percent. They redeem the code at once, then upgrade to yearly the next day. The credit is nearly the full add-on price although nothing was paid for the membership. They keep the used review and also get the yearly plan's Premium Review.
Fix: when context.freeByCoupon is true, subtract reviewAddOnCents (after any credit applied to it) from netPaidCents. Decide the same question for the mid-season Basic add-back when its code has been used.

S6. A late confirmation can give a second period for a season already held
Where: lib/membership/seasons.ts:78 (seasonForPayment returns the ordered year without checking held years).
Scenario: a Venmo season order for 2027 expires unconfirmed. The customer buys the same season by card. The admin then finds the Venmo payment and confirms the expired order. Season 2027 has not ended, so a second 2027 period is written over the first. The customer paid twice for one season and nobody is told. A Basic code is issued for each.
Fix: treat a held ordered year like an ended one and use the next free season, with the same movedFromSeasonYear record. The words "paid after the season ended" in the event, admin notice and email then need a second wording. Or stop with an admin notice and let the admin refund.

S7. The hourly repair misses two kinds of unfinished fulfillment
Where: lib/membership/maintenance.ts, end of missingFrom (period && !noCode && !noRenewal returns nothing).
Case A: a season to yearly upgrade issues the Premium code but switching off the old Basic code fails (swapError). perk-codes.ts says the next run finishes it, but the code, period and renewal all exist, so no run selects the order. Both codes stay usable. Earlier finding 11 is fixed only for a manual rerun.
Case B: a PayPal season order moves to the next season, the period is written, then writeContext fails. The period exists, no code is missing and a manual order needs no renewal, so repairContext never runs. The order page keeps the drafted dates, and the late payment button never appears because movedFromSeasonYear was not saved.
Fix: also select an order whose newest fulfillment_failed event is newer than its last complete run (write a small fulfillment_completed event), or compare context.windowStartsAt and windowEndsAt with the period and look for active codes on replaced orders.

S8. A renewal's receipt and review code emails can be lost
Where: lib/membership/renewals.ts:309-361. followUp is returned only at the end, after more database writes.
Scenario: a yearly renewal is marked paid and its Premium code is issued. Then updateLive at 333 or 337 throws on a brief database error. The route answers 500 and never schedules followUp. On the retry the order is already paid, so followUp is undefined. The receipt has its own hourly retry, but the code email is sent only by the call that created the code, so it never goes. The admin's paid notice is lost too.
Fix: catch errors after the order is won, so followUp is always returned, and let a later event sync the row. Better, record that the code email was sent and let the cron send any code with no such record.

S9. A Stripe subscription we do not recognize is ignored for good, and one path creates it
Where: lib/membership/stripe.ts:619-623 and renewals.ts:163-164.
Scenario: the member cancels, or the admin refunds, while createSubscriptionForOrder waits on Stripe. The row is canceled first, then the subscription is created. The code calls deleteAtStripe but ignores a false answer. If that delete fails, a live subscription exists whose id is on no row. At its trial end the card is charged, findRow returns null, and invoice.paid is answered 200 "no-subscription". No order, no alert, repeated every period.
Fix: check the result of deleteAtStripe; on failure store the Stripe id on the row and write subscription_cancel_failed, and let retryCancels take a canceled row that has that event. In ourInvoice, when the metadata product is ours but no row has the id, look the row up by metadata.subscription_row_id. If there is still none, write a membership event and notify the admin.

S10. Nothing finds a renewal whose webhook never arrived
Where: lib/membership/maintenance.ts (no such step). First payments have reconcileStripeOrder; renewals have nothing.
Scenario: the webhook secret is wrong, or the new event types were never added to the endpoint, for longer than Stripe retries. Members are charged and lose access when their period ends. The rows stay active, so the cron sees nothing wrong and expiry reminders are held back.
Fix: an hourly capped step over active and past_due rows whose newest linked period ended more than three hours ago, or whose current_period_end has passed. Read the subscription's latest paid cycle invoice at Stripe and pass it to handleRenewalEvent, which is already safe to repeat.

S11. A hand-confirmed payment starts access on the typed payment date, not at confirmation
Where: confirmManualPaymentAction in app/admin/orders/actions.ts (paidAtIso) into grants.ts:115 and 128. The plan says access runs from the moment the admin confirms.
Scenario A: a Venmo month is paid Monday and confirmed Wednesday with Monday typed as the received date. The month runs from Monday, so the customer loses two days they had no access for.
Scenario B: a season pass is received January 30 and confirmed February 3 with the January 30 date. seasonForPayment sees January 30, before the season's end, and grants the season that is already over. The customer paid and has nothing. This is the case owner decision B was meant to cover, and it works only when the date is left at now.
A date in the future is also accepted, and would start access late.
Fix: keep paid_at for the books, but grant a manual payment from the later of paid_at and the current time, stored so a retry uses the same instant. Refuse a future date.


OPTIONAL

O1. The "membership ended" email can go out twice. lib/membership/notify.ts reads for an earlier send, sends, then records. endGrace (and an at-once cancel by the member) deletes the subscription at Stripe and sends its own email while Stripe's deleted event arrives seconds later and does the same. Both can pass the read. Claim the key with an insert under a unique index before sending.

O2. A failed read while canceling a refunded renewal leaves it running. In cancelRenewalForOrder (stripe.ts:680-682) the outer catch only logs. If the order or subscription read fails after a refund, no subscription_cancel_failed event exists, so nothing retries and the refunded customer is charged again. Write an event with the order id there and have retryCancels resolve it. Rare, but it costs the customer money.

O3. An order page keeps promising a renewal that will not happen. When the renewal is skipped (renewal_no_card, renewal_date_passed, or superseded) the context keeps autoRenew true and renewsAt, so renewalSentence still says "It renews automatically on ...". Clear those fields when the skip is recorded.

O4. A yearly plan bought on August 1 and moved to the season pass skips a year. nextSeasonStart (stripe.ts:306-310) takes the first season start on or after the period end. A year that ends August 1, 2028 at 10:00 is ten hours past that season's start, so the next charge is August 1, 2029 and the 2028 season is missed. This is the literal rule in the plan, but August 1 is a likely purchase day. Compare by Eastern calendar date.

O5. The ended email names the day after the last covered day. buildMembershipEndedEmail prints the exclusive end: "ended on February 1, 2028" where every other page says January 31. Use lastCoveredInstant.


EARLIER REVIEW B1 FIXES, CHECKED BY READING
Hold: 2 (the reopen path rewrites from a fresh quote), 4 (one transaction), 5 (credit from the paid date), 6 (credit chains), 8 (code guessing is metered), 10 (strict settings for pricing and grants), 12 (hand-confirmed card orders do not renew), 13, 15, 16, 17, 21, 22.
Hold with a gap: 2 for a late confirmation with a typed date (S11), 3 and 7A before the paywall date (S4), 11 (S7), 14 except the ended email (O5).
Still open: 9. See M3 for the part that goes past the owner question.
Not checked: 18, 19 and 20 in detail.


NO DEFECT FOUND
- A second season pass bought during a held season covers August 1 of the next year up to February 1 after it, at full price, and its card renewal is the August 1 after that.
- The October to January price steps change at Eastern midnight. Month-end clamping and the clock changes read correctly.
- One order per invoice holds through the unique index, and a redelivered or concurrent invoice.paid finishes the same order.
- The Game Plan page checks access before any read of the full plan. A non-member gets only the overall grade, a failed period read denies, and league_blueprint_cache is service role only in its migration.
- New team review orders keep only the grade and label on the order row. Older orders still expose the full view to their owner until the backfill runs (already noted in handoff.md).
- Reads past 1,000 rows in maintenance.ts are paged with a stable order. Prices are worked out on the server. No date formatting without a time zone was seen in the files read.


IMPORTANT CASES WITH NO TEST (from test names and the test files read)
- A renewal for a plan that is off sale (M1).
- Access between the period end and invoice.paid (M2).
- A live lower subscription whose period has ended, with a yearly bought by Venmo (M3).
- The cron after a failed cancel on a non-card upgrade (M4).
- Cancel and plan change while a renewal invoice is a draft (M5, S1).
- An invoice amount that belongs to another plan (S1). The current test checks only the mismatch event.
- past_due arriving through "updated" with no payment_failed; events out of order (S2).
- The date in the payment failed email for a season pass (S3).
- An upgrade granted before the paywall date, checking the replaced period is revoked (S4). eligibility.test.ts covers the quote, not the grant.
- A database failure after a renewal is marked paid (S8).
- invoice.paid through the real fulfillment: renewals.test.ts mocks fulfillMembershipOrder, so no test there shows a paid invoice producing a period that follows the last one.
- A confirmation with a typed past or future date (S11).


WHERE THE STAND-IN (lib/membership/test-db.ts) IS MORE FORGIVING THAN POSTGRES
- No uniq_orders_open_membership, and unique columns are checked on insert only, never on update. A test cannot show that a second open order, or reopening an expired one, is refused.
- maybeSingle() returns the first row when several match. PostgREST returns an error. Code that expects one live subscription passes with two.
- No CHECK constraints: plan, status, cancel_reason and event kind values, renewal amount not above list, amount = list - discount, and ends_at after starts_at are never tested.
- select() ignores its column list, so a misspelled or missing column passes.
- or() is a no-op, and there is no 1,000-row cap. maintenance.test.ts pages past its own page size, not the cap.
- Timestamps are compared as text. Two spellings of one instant ("Z" and "+00:00") are equal in Postgres and different here, and gt or lte on mixed formats can sort wrongly.
- grant_membership_period is re-implemented by hand with no lock, so the concurrency tests check the stand-in, not the SQL. handoff.md says the real function was exercised once in a rolled-back transaction; nothing repeats that.
- renewals.test.ts replaces rpc with its own version of try_mark_order_paid, which refuses only an already paid order. The real one also refuses canceled and refunded orders.
BEACON PLUS PRE-LAUNCH SECURITY REVIEW
Range: f8c91bdd (exclusive) to da664412 (inclusive). Read-only. Live database checked with SELECT queries only.
Findings come from reading code and live policies. Nothing was run against Stripe and no scenario was executed.

Counts: must fix 1, should fix 5, optional 10. One known owner decision is listed separately and not counted.

MUST FIX

M1. A renewal is charged but never recorded when its plan is switched off
Where: lib/membership/renewals.ts 203-206 (createRenewalOrder), using loadMembershipProducts in lib/commerce/products.ts 54-62, which returns active rows only. The admin product form can set is_active false on a membership row (saveProduct, products.ts 136).
Scenario: the owner takes the yearly plan off sale. Members who already renew on it keep their Stripe subscription. On the renewal date Stripe charges the card and sends invoice.paid. createRenewalOrder throws "There is no active product", the webhook answers 500, and Stripe retries for about three days, then stops. The member has paid and has no order, no access period, no review code and no receipt. The hourly cron cannot repair it, because it only looks at orders that exist. A later refund finds no order either.
Fix: in createRenewalOrder read the product by membership_plan whatever its is_active is (renewalTerms in lib/membership/stripe.ts already does this). "Off sale" should stop new purchases only. Add a test with the product inactive. Also consider a cron check for paid Stripe invoices with no order.

SHOULD FIX

S1. Test mode and live mode are not kept apart once a subscription or order row exists
Where: lib/membership/stripe.ts: deleteAtStripe 213-219, cancelSubscriptionNow 221-261, setCancelAtPeriodEnd 263, changeRenewalPlan 320, createSubscriptionForOrder 475. lib/membership/maintenance.ts: repairFulfillment, endGrace, retryCancels. membership_subscriptions.livemode and orders.livemode are stored and never compared with the key in use.
Scenario A: a server using a test key is pointed at the production database (local testing does this) and a cancel, an upgrade or the cron acts on a live subscription row. Stripe answers 404 because that id does not exist in test mode. deleteAtStripe treats 404 as "already gone", so the row is marked canceled while the live subscription keeps charging the card.
Scenario B: the owner makes a test mode purchase against the production database. The production cron finds the paid test order with its renewal missing and works on it with the live key: it can mark the account's earlier subscription canceled, then fails to read the payment intent and reports a failure on each hourly run.
Fix: before any Stripe call on an existing row, compare row.livemode with the mode of the key and refuse when they differ. Treat 404 as "gone" only when the modes match. In the cron, skip orders and subscriptions of the other mode. Do this before test mode work starts.

S2. An unpaid card order can hold its price and upgrade credit for as long as the customer keeps it open
Where: lib/membership/reopen.ts 80-88 (an order that is not expired is quoted as of created_at), with startStripeCheckoutAction in app/actions/commerce.ts 494 and startStripeCheckout in lib/commerce/stripe.ts 189-202, which pushes expires_at forward on each new session. Nothing limits the order's total age. grant_membership_period does not check that the credited time is still unused.
Scenario: a signed-in member with a 44.99 season pass starts a yearly upgrade on August 1 and gets close to 44.99 of credit. They do not pay. A small script calls the "open card page" action before each session ends (60 minutes by default), so the order never expires. On January 31 they pay about 45.00 for a year, with full credit for a season they have used. switchPaymentMethodAction followed by "I sent the payment" also holds the order open, though there the admin has to confirm it.
Fix: give a membership order a fixed maximum age from created_at (24 hours by card, the manual window for PayPal and Venmo). Past that, treat it as expired and quote it again.

S3. One existing order still exposes the full Game Plan to its customer
Where: orders.context, blueprint.view. Live data: 1 paid team review order (889cd07d-d381-4248-8b08-8712b72b9151) still has blueprint.view, and there are 0 rows in order_admin_snapshots, so the backfill has not run.
Scenario: the customer on that order can read the whole Game Plan view (as it was at order time) from their own orders row through the Supabase API, because context is in the authenticated column grant. It is one team at one moment, and nobody else can read it. The paywall date has not arrived, so nothing paid is exposed today.
Fix: once da664412 is live, run npm run backfill:order-snapshots, then confirm no order has blueprint.view. Do it before the paywall date.

S4. Deleting an account in the Supabase dashboard leaves its Stripe subscription charging
Where: supabase/migrations/0398_beacon_plus.sql 53 (membership_subscriptions.user_id is on delete cascade, and stripe_customers too).
Scenario: the owner deletes a member's auth user. The subscription row goes with it, Stripe keeps charging the card, and the webhook answers "no-subscription". Nothing on the site shows it. A search found no deletion path inside the app, so this needs a manual action.
Fix: block the delete while a live subscription row exists, or write down a cancel-first step.

S5. Monthly time can be credited twice when a season pass is bought before its season starts
Where: lib/membership/grants.ts 142-144 against lib/membership/eligibility.ts 91-118.
Scenario: a monthly member whose month runs July 15 to August 15 buys the season pass in July. The quote takes off the unused part of the month. At the grant the season window starts later than the payment, so p_replaces is empty and the monthly period stays on. The member keeps the credited month, and a later yearly upgrade credits that month again as well as the season pass. The loss is at most about one monthly price per case.
Fix: when the new window starts later, give no credit, or end the replaced period at the new window's start and credit only the time after that. The quote and the grant must follow the same rule.

OPTIONAL

O1. Paywall settings fall back to the code defaults on a failed read (lib/membership/settings.ts 48-55, used by access.ts 109 and game-plan-gate.ts 25). The default is premium from 2027-02-01, so after that date a failed read denies. If the owner moves the date earlier in admin, a failed read before February 1 opens the Game Plan and the full share pictures for that request, and a picture can stay cached. Fix: fall back to the last good value, or deny when the settings cannot be read.
O2. Stripe error bodies are logged, up to 500 characters (lib/stripe/client.ts 154). Customer creation now sends an email address, and an error such as "Invalid email address: ..." would put it in the logs. Fix: log error.type, error.code, error.param and the request id only.
O3. The customer creation idempotency key contains the email address (lib/membership/stripe.ts 102). Stripe advises against personal data in these keys. Fix: use a hash of the address.
O4. previewMembershipQuoteAction (app/actions/membership.ts 288) is not rate limited when no code is typed. A signed-in account can loop it, at several database reads a call. Fix: a generous limit on the no-code path.
O5. A new team review order still stores blueprint.statusLabel in orders.context (lib/commerce/context.ts 174-181). A non-member can place an unpaid order and read the status label of the Game Plan, which the paywall otherwise hides. Migration 0400 allows this on purpose, but it disagrees with "only the overall grade". Fix: move the label to the snapshot, or record that it is accepted.
O6. membership_periods.revoked_reason can be 'dispute' and is customer readable, while the rest of the code keeps chargeback records internal. The customer opened the chargeback, so the harm is small. Fix: store 'refund' there and keep the detail in membership_events.
O7. The five tables in 0398 keep Supabase's default table grants for anon and authenticated. RLS blocks every row read and write, so this is not a leak. 0400 revoked them on its own table. Fix: revoke all on the service-role-only tables, and leave SELECT only on the two customer readable ones.
O8. changeMembershipPlanAction does not check that the target plan is on sale (renewalTerms reads the product without is_active). A direct call can move a renewal to a plan the owner has switched off, which would then hit M1. Fix: refuse an inactive target plan.
O9. If the owner moves the paywall date earlier, or turns the switch on after the date, full share pictures already cached can be served for about a day (lib/membership/game-plan-gate.ts 45-53, one hour fresh plus one day stale). Fix: purge the CDN when the setting changes, or shorten the stale time.
O10. handleUpdated (lib/membership/renewals.ts 423-439) writes status and cancel_at_period_end from the event body. A delayed older event can overwrite newer state, for example showing renewal off while Stripe will charge. Fix: read the subscription from Stripe before writing.

OPEN OWNER DECISION (already in handoff.md, not counted)

A suspended account cannot stop its own renewal (app/actions/membership-manage.ts 161-172), so its card is still charged at the next renewal. Recommended: let a suspended account cancel, and only cancel.

CHECKED AND SOUND

Row level security and functions (live database)
- RLS is on for all eight tables, and the policies match the migration headers. Periods and subscriptions are select own only. Settings, events, stripe_customers, order_admin_snapshots and coupons are service role only. No client write policy exists on any of them.
- orders has a column-level SELECT grant that leaves out the chargeback, duplicate, mismatch, refund note, receipt, metadata, subscription and invoice columns.
- grant_membership_period, try_mark_order_paid and orders_enforce_coupon_limits have a fixed search_path, and neither anon nor authenticated can execute them. The live coupon trigger function matches 0399.
- league_blueprint_cache has no client policy, so the stored Game Plan cannot be read through the API.
- is_admin has no client insert or update grant, and a trigger guards it.

Actions and routes
- Every customer action takes the user from the session on the server. Order actions re-read the order and compare user_id. The manage actions take no id at all and find the subscription by user.
- Prices, dates, credit, coupon and account are worked out on the server. expectedCents is only compared.
- Input is validated before a rate limit slot is claimed.
- Every admin order action calls requireAdmin first, and the admin order page calls it before reading the snapshot.
- The cron needs CRON_SECRET, compared in constant time, and fails closed.
- The webhook checks the signature on the raw body, with a five minute tolerance, before parsing. Events are recorded by id. A replayed event cannot grant twice: the ledger, the unique invoice index and one period per order stop it. Late, out of order events are O10.

Game Plan paywall
- A non-member's page returns before the stored view is read. Only the overall grade reaches the locked page. The preview is fixed example content.
- Page metadata and both share image routes show the grade only once the feature is premium, and the full view is not read. The cache lifetime of full pictures is cut to end at the paywall date.
- The page is rendered per request, so no page is shared between a member and a non-member.
- A failed period or grace read denies access.
- The league overview sends only the overall grade to a non-member.

Order snapshot
- New team review orders, customer and admin made, store the full view in order_admin_snapshots only. A failed snapshot write never puts it back on the order.

Codes and coupons
- The account lock, the total limit and the per-user limit are enforced in the database under a lock.
- Codes have 10 random characters from a 31 character set, made with node crypto.
- An unknown code and a code locked to another account get the same message, in the check and in the database error.
- Code entry is rate limited per account in the preview and the create actions.

Secrets, personal data and Stripe
- The Stripe key stays on the server. No key or token is logged or sent to the browser.
- Membership emails escape every interpolated value.
- Stored Stripe data is an allow-listed projection, and the redaction drops customer fields from invoices too.
- Apart from O2, membership log lines name ids and not addresses.
- Checkout sessions, customers and subscriptions use idempotency keys. Products use fixed ids.
- stripe_customers is keyed by account and mode.
- Session, invoice and subscription events are ignored unless our metadata matches. Refunds and disputes are matched by a payment intent we stored.

NOT COVERED
- No Stripe call, webhook delivery, test or browser session was run.
- RLS was confirmed from the live policies and grants, not by querying as anon or authenticated.
- Not read: lib/membership/review-prices.ts and offers.ts, most of the small ad components, and the customer order pages.
- Uncommitted files and the new pages being built are out of scope.
