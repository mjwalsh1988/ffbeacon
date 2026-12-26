# Phase 0 recon: background jobs, integrations, money flows

Method: static reading only, at commit 25ee174f, on 2026-12-24. Nothing was run and no database was queried.
Tables written were found by scanning for literal table names followed by a write call, then following each route's imports. A write made inside a database function is listed by function name, not by table. Failure lines describe what the code does, not what has been observed in production.

## 1. Crons

### 1.1 Totals and matching

- 31 route folders under app/api/cron. 45 schedule entries in vercel.json covering 31 distinct paths.
- No cron route is without a schedule. No schedule points at a missing route.
- Four paths have several entries: sync-sleeper-players (6), sync-weekly-projections (6), sync-nfl-weather (4, three with ?scope=gameday), market-signals (2).
- lib/cron-runs.ts:244 holds a second registry (CRON_JOBS). lib/cron-schedule-sync.test.ts exists to fail when it and vercel.json disagree (not run here). One name differs from its folder: beacon-brief is recorded as beacon-brief-curate (app/api/cron/beacon-brief/route.ts:37).
- .github does not exist, so there are no GitHub workflows.
- No pg_cron, cron.schedule, pg_net or net.http call in supabase/migrations. There is no supabase/functions folder, so the repo holds no edge functions.
- Not visible from the repo: jobs created by hand in the Supabase or Vercel dashboards.

### 1.2 Other schedulers and triggers outside vercel.json

- Brief drafting run. scripts/brief-desk/prompt.md:9 says a cloud routine fires Tuesday and again Wednesday. It lives outside the repo. It calls GET /api/brief-desk/bundle and POST /api/brief-desk/drafts with BRIEF_DESK_TOKEN (lib/brief-desk/auth.ts:15, constant-time, fails closed), limited to 10 an hour (app/api/brief-desk/bundle/route.ts:63, app/api/brief-desk/drafts/route.ts:80).
- Windows Task Scheduler fallback for the same run: scripts/brief-desk/draft.ps1. Whether a task is registered on the machine is not known.
- League sync wake: lib/league-sync-wake.ts:62 POSTs to /api/cron/league-sync-worker with CRON_SECRET after a request queues work, and the worker can wake itself again (app/api/cron/league-sync-worker/route.ts:75).
- Admin buttons can start two jobs by hand: League Relay (app/admin/league-relay/actions.ts:310, posts to Discord) and the calibration rebuild (app/admin/beacon/calibration/actions.ts:33).

### 1.3 Caller authentication

- Every cron route calls verifyCronRequest from lib/cron-auth.ts:20. It compares the Authorization bearer with CRON_SECRET in constant time, answers 500 when the secret is unset and 401 when it is wrong. The line in each route is given below.
- league-sync-worker checks it on both verbs, GET at line 96 and POST at line 111. The other 30 routes export GET only.

### 1.4 What every job shares

- recordCronRun (lib/cron-runs.ts:573) writes cron_runs. A run recorded as an error also emails the owner through lib/cron-alerts.ts and lib/email/cron-failure-emails.ts, at most once per job per cooldown. So any job below can send email through Resend when it fails.
- All schedules are UTC.

### 1.5 The jobs

Player, stats and market data

- sync-sleeper-players. 0 6 daily, plus five game-day entries in September to February. Auth route.ts:38. Refreshes names, teams, positions and injury designations. Writes players. Calls Sleeper.
- sync-sleeper-stats. 0 9 daily, January, February and August to December. Auth route.ts:68. Current-season stats, then finishes, opponent strength, projection accuracy and defender seasons. Writes player_stats, nfl_defense_vs_position, player_projection_accuracy, player_idp_seasons, and calls rebuild_positional_finishes. Calls Sleeper.
- sync-sleeper-market. 0 11 daily. Auth route.ts:34. ADP and season projections, then rookie ADP. Writes player_market_snapshots, player_market_latest. Calls Sleeper and the DynastyProcess files on GitHub.
- sync-weekly-projections. 0 12 daily, plus five game-day entries in September to February. Auth route.ts:38. Writes player_weekly_projections. Calls Sleeper and IndexNow (route.ts:70).
- sync-nfl-odds. 15 13 daily. Auth route.ts:40. Game totals and spreads, and settled lines. Writes nfl_game_odds, nfl_game_lines. Calls ESPN.
- sync-nfl-weather. 45 13 daily, and 15 12, 0 15 and 0 21 with ?scope=gameday, January, February and August to December. Auth route.ts:49. Writes nfl_game_weather, nfl_stadiums. Calls the National Weather Service and MET Norway.
- build-beacon-projections. 30 14 daily. Auth route.ts:45. Builds the site's own weekly projections. Writes player_weekly_projections. No outside service.

Values and rankings

- sync-ktc. 0 7 daily. Auth route.ts:23. Writes player_value_history, draft_pick_values, players. Calls KeepTradeCut.
- sync-fantasycalc. 0 8 daily. Auth route.ts:18. Writes player_value_history, players. Calls FantasyCalc.
- sync-dynastyprocess. 15 9 daily. Auth route.ts:18. Writes player_value_history, players. Calls DynastyProcess files on GitHub.
- recalculate-beacon. 30 9 daily. Auth route.ts:26. Recomputes the site's own values. Writes beacon_value_runs, player_value_history, draft_pick_values, beacon_ai_cache, beacon_stat_profiles. Calls Anthropic when the key is set (lib/calculate-beacon-values.ts:292).
- recalculate-derived. 0 10 daily. Auth route.ts:75. Rebuilds rankings and trends, roster exposure and roster rates, and prunes five ledgers and caches. Writes rankings, player_value_trends, positional_war_curves (delete). Calls rebuild_player_roster_exposure, refresh_player_roster_rates, cleanup_on_the_clock_rate_limits, cleanup_rate_limit_hits, cleanup_on_the_clock_cache, cleanup_beam_queries. Calls IndexNow (route.ts:97).
- market-signals. 30 10 and 50 10 daily. Auth route.ts:39. Writes player_value_signals, player_value_signal_changes, market_signal_runs. No outside service.
- community-rankings. 45 10 daily. Auth route.ts:25. Writes through replace_community_rankings. No outside service.
- beacon-reference-rebuild. 0 13 daily, does work about monthly per format. Auth route.ts:36. Writes beacon_reference_versions, beacon_value_references, and calls activate_beacon_reference. No outside service.
- beacon-reference-drift. 0 14 daily. Auth route.ts:51. Compares in memory and stores nothing but the run ledger. Sends email after a streak of threshold crossings.
- rebuild-draft-value. 0 15 daily. Auth route.ts:39. Writes draft_market_adp, draft_value_targets. No outside service.
- faab-priors. 25 past every hour. Auth route.ts:51. Writes faab_prior_build_state, faab_prior_auctions, faab_market_priors, waiver_pickup_showcases, and uses claim_faab_prior_lease and release_faab_prior_lease. No outside service.

Beacon Brief

- beacon-brief. Every 5 minutes. Auth route.ts:30. Ingests posts, scores them and queues work. Writes news_ingestions, news_sources, beacon_brief_queue, beacon_brief_moderation, beacon_brief_health, beacon_brief_logs. Calls X and Anthropic.
- beacon-brief-worker. Every minute. Auth route.ts:37. Drains the queue. Writes beacon_brief_queue, beacon_brief_moderation, news_ingestions, articles, article_players, article_teams, article_revisions, relays, relay_players, relay_teams, brief_editions, beacon_brief_health, beacon_brief_logs. Calls Discord webhooks, X (deletion checks), Anthropic, X media hosts, IndexNow and Resend.

Leagues

- league-sync-worker. Every minute, plus the wake. Auth route.ts:96 and :111. Drains the Sync all and Manager Pulse queue behind a database lease. Writes league_sync_jobs, league_bulk_sync_requests, manager_pulse_runs, manager_pulse_run_leagues, manager_pulse_cache, manager_pulse_tendencies, manager_pulse_live_reports, manager_pulse_run_errors, and through lib/league-pulse.ts leagues, rosters, league_users, league_transactions, league_drafts. Calls Sleeper.
- league-relay. Every 15 minutes. Auth route.ts:45. Resyncs community leagues and posts what changed. Writes community_leagues, league_relay_posts and the league tables above. Calls Sleeper and Discord webhooks. Off until an admin switches it on.
- league-maintenance. Every 30 minutes. Auth route.ts:28. Resets stuck syncs and gives up to 25 missing leagues the second look before removal. Writes leagues, league_blueprint_cache, game_plan_personal_results, league_roster_age_history, and on a removal draft_selections, on_the_clock_draft_cache, trade_suggestion_declines, league_sync_jobs. Calls Sleeper. This job can delete leagues.
- league-view-alerts. Every 15 minutes. Auth route.ts:72. Emails when a league page cap is hit repeatedly. Writes league_view_alert_sends, league_view_refusals (delete), account_login_events (delete), client_error_reports (delete). Calls Resend.

Games, orders and housekeeping

- would-you-rather-discord. Hourly. Auth route.ts:46. Posts a poll at admin-chosen hours and folds closed polls into the tally. Writes would_you_rather_discord_polls, would_you_rather_trades, would_you_rather_discord_votes. Calls Discord webhooks and the bot API.
- long-shot-generate. 0 17 daily. Auth route.ts:29. Writes through long_shot_insert_puzzle. No outside service.
- long-shot-settle. 30 5 daily. Auth route.ts:36. Writes long_shot_attempts, long_shot_puzzles, long_shot_user_stats, long_shot_answer_tallies, and calls long_shot_settle_attempt. No outside service.
- long-shot-history. 0 12 on the first of each month. Auth route.ts:28. Writes history_players, history_player_seasons, history_player_season_stats, and calls long_shot_history_recompute. Calls nflverse releases on GitHub and Wikidata.
- ranking-guest-cleanup. 20 past every hour. Auth route.ts:27. Deletes from ranking_guest_boards. No outside service.
- order-maintenance. 40 past every hour. Auth route.ts:34. See section 4.5. Writes orders, order_events, order_deliverables, payment_webhook_events (delete), membership_periods, membership_subscriptions, membership_events, coupons. Calls Stripe and Resend.
- cron-health. 0 16 daily. Auth route.ts:68. Finds missed, failing and abandoned jobs and stale tables, and prunes the ledger. Writes cron_runs. Calls Resend.

### 1.6 Notes for later phases

- cron-health is described as running last in the day (app/api/cron/cron-health/route.ts:61). long-shot-generate (17:00) and one weather pass (21:00) run after it, so a missed 17:00 run is seen the next day.
- maxDuration is 300 seconds on most routes. Exceptions: league-view-alerts 60, ranking-guest-cleanup 60, sync-nfl-odds 120, would-you-rather-discord 120, order-maintenance 180.
- A comment in app/api/cron/beacon-brief-worker/route.ts notes that the Supabase client has no request timeout.

## 2. Scripts

DO NOT RUN during the audit unless listed under 2.7 or 2.8. Nearly every script loads .env.local and uses the service role key against production (scripts/_supabase.ts:5).

### 2.1 Sync: write to production and call outside services

- sync:players, sync:stats, sync:market, sync:weekly-projections, sync:ktc, sync:fantasycalc, sync:dynastyprocess, sync:rookie-adp, sync:odds, sync:weather, sync:nfl-history.
- Chains: sync:full, sync:ktc:full, sync:stats:full.
- sync:power-pulse-settings writes only with --apply.
- scripts/sync-nfl-game-lines.ts has no npm name. Writes nfl_game_lines.
- pulse:league and worker:league-sync write league tables and call Sleeper.

### 2.2 Calculate: write to production

- calculate:beacon (also calls Anthropic), calculate:trends, calculate:finishes, calculate:power-rankings, calculate:power-pulse, calculate:positional-war, calculate:manager-ledger, calculate:community-rankings, calculate:defense-splits, calculate:roster-rates, calculate:projection-accuracy, calculate:draft-value, calculate:idp-seasons.
- build:projections, seed:rankings, faab:priors, wyr:pool.
- long-shot:generate writes the puzzle, and with --replace deletes the existing one first.
- beacon:reference writes only with --rebuild.
- Without a league id, the power rankings, Power Pulse, Positional WAR and Manager Ledger scripts walk every stored league.

### 2.3 Backfill and one-time cleanup: write to production

- backfill:beacon-calibrated (needs --write), backfill:relays (needs --apply), archive:legacy-articles (needs --apply), remove:brief-articles (needs --apply, deletes).
- scripts/prune-power-rankings-boards.ts (needs --apply).
- Write by default: backfill:weekly-projections, backfill:sleeper-stats, backfill:ktc (has --dry-run), backfill:ktc:community, backfill:dynastyprocess, backfill:rookie-adp, backfill:draft-selections, backfill:market-signals (has --dry-run), backfill:idp-columns, backfill:order-snapshots, backfill:article-seo (has --dry-run, calls Anthropic), backfill:all, scripts/backfill-league-final-capture.ts (has --dry-run).
- backfill:relays calls Anthropic. Whether its dry run also pays for those calls was not checked.
- scripts/brief-desk/backfill-edition.ts writes a draft edition with --draft.

### 2.4 Scripts that send or publish

- relay:run posts to Discord. A --dry flag exists.
- beacon-brief runs curation and the worker: X, Anthropic, Discord and email.
- donate:receipts emails donors. A --dry flag exists.
- indexnow submits URLs to a public service.
- scripts/brief-desk/draft.ps1 starts a Claude run aimed at the live desk routes.

### 2.5 Destructive measuring script

- measure:manager-pulse deletes manager_pulse_cache, manager_pulse_live_reports and manager_pulse_runs rows and updates leagues. It requires --i-understand-this-deletes-production-rows.

### 2.6 Smoke scripts with side effects

- beam:smoke goes through the BEAM engine, which logs each question to beam_queries (lib/beam/engine.ts:179).
- beacon:ai-smoke makes one billed Anthropic call.

### 2.7 Audits and backtests: no database write found, but they read production

- audit:brief-merges, verify:idp-invariant (also calls Sleeper), beacon:preview, beacon:audit, beacon:board, beacon:outage, backtest:projections, backtest:idp, backtest:brief-relevance, faab:replay, faab:calibrate, relay:preview.
- scripts/long-shot-dry-run.ts, scripts/_scratch-trends-parity.ts, scripts/probe-ktc-match.ts, scripts/probe-match-deep.ts, scripts/probe-rankings-query.ts. scripts/probe-ktc.ts reads KeepTradeCut only.
- Some of these write a local report file.
- _scratch-trends-parity.ts says in its own header that it is safe to delete. The four probe scripts have no header and no npm name.

### 2.8 Local only

- beacon:tests, beacon:offset-test, beacon-brief:tests, measure:bundle, gen:brief-desk-settings-sql, img:beam-mascot, img:brand, scripts/build-auth-email-templates.ts. The image scripts and the template builder overwrite repo files.
- typecheck, lint and test are the standard gate. npm run build and npm run dev use .env.local, so they read production.

## 3. Integrations

Each entry gives the owner module, the use, then what the code does on failure.

Platform and payments

- Supabase. lib/supabase/server.ts, client.ts, middleware.ts. Database, auth and storage (private order-files bucket, avatars). On failure: calls return an error object that each caller handles. No request timeout is set on the main clients. The small direct REST calls in lib/account-tracking, lib/league-view-gate.ts and lib/league-view-alerts.ts carry 1.5 to 2 second timeouts.
- Stripe. lib/stripe/client.ts, REST with no SDK. Checkout, subscriptions, invoices, card update portal. On failure: 10 second timeout, returns a structured error and never throws (client.ts:150). No key means "unconfigured" and card payment is hidden or refused.
- Resend. lib/email/send.ts:72. All site email. On failure: 10 second timeout, returns an error and never throws. No key means the send is skipped with a warning.
- PayPal and Venmo. lib/commerce/pay-links.ts and lib/donate/links.ts. Outbound links only, no API. The site learns of a payment only when the customer reports it or the admin confirms it.

Data sources

- Sleeper. lib/sleeper.ts with the budget in lib/sleeper-budget.ts. Leagues, players, stats, projections, ADP, and a GraphQL lookup (sleeper.ts:710). On failure: 20 second timeout, returns null, kept apart from an answered null. Retries once on 429 or 503 only inside a queue job, then pauses the budget (sleeper.ts:78).
- Sleeper image CDN. lib/sleeper-avatar-url.ts and lib/og/assets.ts. On failure in share images: a timeout applies (og/assets.ts:168).
- KeepTradeCut. lib/ktc-fetch.ts and lib/sync-ktc.ts. Dynasty and redraft values by scrape. On failure: 30 second timeout, throws, so the run is an error and emails.
- FantasyCalc. lib/sync-fantasycalc.ts. Values by API. On failure: 30 second timeout, that format returns an empty list with a warning (line 108). The sync has a later throw for a bad overall result (line 320).
- DynastyProcess, including FantasyPros rookie ranks. lib/sync-dynastyprocess.ts and lib/sync-rookie-adp.ts, raw files on GitHub. On failure: 30 second timeout, throws when the main file is unreachable or empty. The id crosswalk falls back to name matching.
- ESPN odds. lib/nfl-odds.ts. On failure: 20 second timeout, returns null, kept apart from an empty slate. The sync has a throw at lib/sync-nfl-odds.ts:236.
- National Weather Service and MET Norway. lib/nfl-weather.ts. On failure: 20 second timeout, one retry on 429 or 5xx, then MET Norway stands in for the National Weather Service. The previous forecast stays.
- nflverse. lib/long-shot/history/sync.ts:100. On failure: throws. This fetch has no timeout.
- Wikidata. lib/long-shot/history/sync.ts:437. Hall of Fame list. On failure: 60 second timeout, throws inside the step.
- Google Sheets. lib/backfill-ktc-community-archive.ts:217. One-time archive import, script only.

Content and AI

- X. lib/x.ts. Reads posts for the Brief and checks for deletions. Read only, no posting code. On failure: 20 second timeout, returns a typed error. A credits or auth error counts as an account-wide outage (lib/beacon-brief/health.ts:196).
- Anthropic. lib/beacon-brief/ai.ts and lib/beacon/signals/ai-adjust.ts, through the SDK. Brief writing and the value nudge. On failure: returns null, logged for the Brief, silent for the nudge (ai-adjust.ts:120). Neither module sets a timeout or retry count, so SDK defaults apply.
- IndexNow. lib/indexnow.ts:103. Tells search engines about changed pages. On failure: 20 second timeout, logged and dropped, no retry.

Community and sign-in

- Discord webhooks. lib/discord.ts. Brief posts, League Relay, polls. Webhook addresses are stored in the discord_webhooks table. On failure: 15 second timeout, returns an error with any retry-after value.
- Discord bot API. lib/discord-membership.ts, lib/discord-stats.ts, lib/discord-poll-voters.ts. Membership check, server figures, who voted. On failure: 8 or 15 second timeout. Membership becomes "unknown", which shows the default Join button and is not cached.
- Google and Discord sign-in. app/login/login-form.tsx:144 and app/my-beacon/account/identity-manager.tsx:109, through Supabase Auth. The client ids and secrets are not read by this code. On failure: the form handles the returned error.

Measurement

- Google Analytics 4. lib/analytics.ts and components/google-analytics*.tsx. Loads only when VERCEL_ENV is production (analytics.ts:41), never on admin pages. The measurement id has a hardcoded fallback at line 32. On failure: browser script only.
- Vercel Speed Insights. app/layout.tsx:297. On failure: browser script only.
- Client error reports. instrumentation-client.ts posts to /api/client-errors, which stores in client_error_reports and emails (lib/client-errors/alert.ts). First party.

Not present or left over

- Giphy. No code uses it. Only a column shape in supabase/migrations/0073_signal_gif.sql remains.
- Plausible. No code loads it, but the content security policy still allows plausible.io for scripts and connections (lib/security-headers.ts:89 and :93).

## 4. Money flows

### 4.1 Which Stripe key is used

- One variable, STRIPE_SECRET_KEY, read at lib/stripe/client.ts:65. The code never chooses between live and test. Whatever key the environment holds is used, after a check that it starts with sk_ or rk_ and test_ or live_ (line 67).
- TEST_STRIPE_SECRET_KEY and TEST_STRIPE_PUBLISHABLE_KEY are read by no code. handoff.md:850 says they are meant to be passed in as STRIPE_SECRET_KEY for a test run.
- So a local run uses whatever mode .env.local STRIPE_SECRET_KEY has, against the production database. That value was not looked at. Treat local checkout as live.
- stripeMode (client.ts:83) compares a stored row's livemode with the current key. Membership code refuses to act on a row from the other mode (for example lib/membership/stripe.ts:1708).
- Revenue and membership figures leave out rows with livemode false (lib/commerce/figures.ts:154, lib/membership/analytics.ts:96).

### 4.2 Plus membership checkout

- Pages: app/plus/page.tsx, app/plus/checkout/page.tsx, app/plus/example/page.tsx, app/my-beacon/membership/page.tsx. Admin: app/admin/membership (list, one member, analytics, settings).
- Start: createMembershipOrderAction (app/actions/membership.ts:105). It requires sign-in, checks suspension, the sales switch (an admin passes with sales off, line 134), a rate limit, an existing open order, the coupon, the server price, card holds and the exact renewal consent sentence.
- Manage: app/actions/membership-manage.ts. Cancel renewal (293), resume (387), change plan (427), keep plan (478), update card (552), apply card (577).
- Admin actions: app/admin/membership/actions.ts. Grant, extend, remove, renewal on or off, card block, plan change.
- Stripe objects: a Customer (lib/membership/stripe.ts:140), a one-time Checkout Session in payment mode that saves the card (lib/commerce/stripe.ts:105 and :144), a Product per plan (stripe.ts:196), and after payment a Subscription whose trial ends on the renewal date, so the first renewal is its first charge (stripe.ts:1689 and :1830). Card updates use a billing portal session (stripe.ts:1214). No Stripe coupons or prices are created ahead of time.
- After payment: markPaidIfWon (lib/commerce/orders.ts:873) calls fulfillMembershipOrder (lib/membership/fulfill.ts:39): access period, included review code, then the renewal. A failed step is logged and retried hourly by order-maintenance.
- Webhook: the shared orders webhook, section 4.4. Renewal events go to handleRenewalEvent (lib/membership/renewals.ts:939).
- Emails: receipt, review code, payment failed, ended, renewal canceled, resumed, plan changed, plan kept, expiry and renewal reminders, admin change notices, chargeback hold notices, late payment (lib/email/membership-*.ts, lib/email/order-emails.ts, lib/membership/hold-emails.ts).
- Tables: orders, order_events, stripe_customers, membership_subscriptions, membership_periods, membership_events, coupons, membership_settings. Functions: try_mark_order_paid, grant_membership_period, grant_comp_period.

### 4.3 Orders: reviews, coupons, files, admin orders

- Customer pages: app/leagues/[league_id]/review/page.tsx (team review), app/tools/trade-calculator/review/page.tsx (trade review), app/my-beacon/orders/page.tsx, app/my-beacon/orders/[order_id]/page.tsx.
- Admin pages: app/admin/orders (list, one order, new, products, coupons, settings).
- Customer actions, app/actions/commerce.ts: create (103), coupon preview (323), open card payment (565), switch method (646), cancel (741), report a manual payment (799), edit answers (851).
- Create order: sign-in, storefront switch, product, capacity, subject, coupon, price rebuilt on the server, duplicate guard, rate limit, insert, then Stripe or a PayPal or Venmo link. A code covering the full price skips payment.
- Stripe objects: one Checkout Session per attempt, payment mode, with inline price data (lib/commerce/stripe.ts:105). Any open session is closed first (line 50). An idempotency key holds an attempt number (line 210).
- Coupons live in the coupons table only (lib/commerce/coupons.ts). Stripe sees the reduced amount.
- Products live in the products table only (lib/commerce/products.ts).
- Files: the admin uploads with a signed upload URL into the private order-files bucket (lib/commerce/deliverables.ts:155). The customer downloads through app/api/orders/[order_id]/files/[deliverable_id]/route.ts, which requires the owner or an admin, a published and ready file, and answers with a 60 second signed URL.
- Admin-created order: createComplimentaryOrderAction (app/admin/orders/actions.ts:1289). Always zero dollars and team reviews only.
- Refunds: the code never creates a refund in Stripe. recordRefundAction (app/admin/orders/actions.ts:514) only records one, and the money is returned in the Stripe Dashboard. The charge.refunded webhook records a Dashboard refund by itself.
- Emails: templates E1 to E14 in lib/email/order-emails.ts, plus eight admin notices.
- Tables: orders, order_events, order_deliverables, order_messages, order_admin_snapshots, products, coupons, commerce_settings, payment_webhook_events.

### 4.4 Orders and membership webhook

- POST /api/orders/webhook. Signature checked at app/api/orders/webhook/route.ts:476 with STRIPE_ORDERS_WEBHOOK_SECRET, on the raw body and before parsing, by lib/donate/webhook-signature.ts:81 (HMAC SHA-256, constant-time, 300 second tolerance, fails closed).
- 14 event types, listed at route.ts:55. Checkout sessions (4), charge.refunded, disputes (4), invoice.paid, invoice.payment_failed, subscription updated and deleted, customer.updated.
- Each event id is recorded in payment_webhook_events before it is acted on (route.ts:125). A failed run leaves completed_at empty and answers 500, so Stripe retries.
- Amount and currency are checked before an order is marked paid (route.ts:231).
- A second payment for one order is stored and reported to the admin (route.ts:272).

### 4.5 Safety nets for a missed webhook

- The order page and the membership page ask Stripe directly (app/my-beacon/orders/[order_id]/page.tsx:55, components/membership/member-reconcile.ts:40) through lib/commerce/reconcile.ts:120.
- order-maintenance, hourly. Orders: manual payment reminder, expiry, missed Stripe payments, receipt retries, abandoned uploads, webhook ledger older than 90 days (lib/commerce/maintenance.ts:259).
- Membership steps in the same run (lib/membership/maintenance.ts:1435): chargeback holds, fulfillment, missed renewals, grace end, cancel retries, refunds, waiting renewals, code emails, member emails, hold emails, expiry reminders, renewal reminders.
- The registry says that while this job fails, a refunded or canceled member can be charged again (lib/cron-runs.ts:453).

### 4.6 Donations

- Pages: app/donate/page.tsx, app/donate/thanks/page.tsx, and the header dialog components/donate/donate-launcher.tsx.
- Start: POST /api/donate/checkout. Same-origin check (route.ts:71), amount parsed on the server (94), rate limit (112). No sign-in needed. A signed-in reader's email is prefilled from the session.
- Stripe object: one Checkout Session in payment mode with a Donate button (lib/donate/stripe.ts:25). No Customer. PayPal and Venmo are links and leave no record on the site.
- Webhook: POST /api/donate/webhook. Signature checked at route.ts:108 with STRIPE_WEBHOOK_SECRET, by the same verifier. Two events: checkout.session.completed and checkout.session.async_payment_succeeded.
- Shared account: Stripe sends order sessions to this endpoint too. They are dropped by metadata.product (route.ts:152). A session with no product tag at all is treated as a donation.
- Email: one receipt through Resend, sent once per session by try_claim_donation_receipt. Unsent ones are recovered by npm run donate:receipts, which no schedule runs.
- Table: donation_receipts. No donor email is stored.
- Refunds and disputes on a donation are not handled by either webhook, so donation_receipts would not change. In the orders webhook they end as "no-order".

## 5. Environment variables

### 5.1 Referenced in code but not in the .env.local list

Optional settings with a fallback in code:

- ADMIN_NOTIFICATION_EMAIL. app/api/beam/learn/route.ts:47, app/api/guide/submit/route.ts:39, app/api/on-the-clock/report-format/route.ts:35, lib/commerce/notify.ts:39. Falls back to a hardcoded owner address.
- BEACON_BRIEF_ALERT_TO. lib/beacon-brief/email.ts:28, and as a fallback in the next two.
- BEACON_REFERENCE_ALERT_TO. lib/email/beacon-reference-emails.ts:33.
- CRON_HEALTH_ALERT_TO. lib/email/cron-health-emails.ts:35.
- EMAIL_FROM and EMAIL_REPLY_TO. lib/email/send.ts:51 and :52. Fall back to site addresses.
- LEAGUE_SYNC_IP_SALT. lib/rate-limit-actor.ts:28, lib/league-view-gate.ts:135, lib/account-tracking/signals.ts:49. Falls back to SIGNAL_SCOUT_IP_SALT.
- STRIPE_API_VERSION. lib/stripe/client.ts:97. Unset means the account's default version.

Set by the platform:

- NODE_ENV, VERCEL_ENV (lib/analytics.ts:43), VERCEL_URL (lib/league-sync-wake.ts:49), VERCEL_DEPLOYMENT_ID and VERCEL_GIT_COMMIT_SHA (app/api/client-errors/route.ts:140).

Scripts and tests only:

- GITHUB_TOKEN (scripts/backfill-dynastyprocess-history.ts:88, scripts/backfill-rookie-adp-history.ts:84).
- SUPABASE_URL (scripts/faab-calibrate.ts:230).
- MEASURE_BASE_URL and MEASURE_ADMIN_COOKIE (scripts/measure-manager-pulse.ts:500 and :933).
- UPDATE_GOLDENS (lib/power-pulse/test-fixtures.ts:303).
- SITE_URL and BRIEF_DESK_RUN_SOURCE (scripts/brief-desk/draft.ps1:28 and :43).

### 5.2 In the .env.local list but referenced by no code

- GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET. Sign-in runs through Supabase Auth, so these are presumably set in its dashboard.
- X_API_KEY, X_API_SECRET. Only the bearer token is used.
- GIPHY_API_KEY. The feature is gone. handoff.md:1383 still asks the owner to remove it from Vercel.
- NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY. Checkout is hosted by Stripe, so no publishable key is needed.
- TEST_STRIPE_PUBLISHABLE_KEY, TEST_STRIPE_SECRET_KEY. For manual test runs only.

### 5.3 The example file

- .env.local.example lists NEXT_PUBLIC_PLAUSIBLE_DOMAIN and a commented SLEEPER_BASE_URL, which no code reads.
- It omits these, which code does read: X_BEARER_TOKEN, RESEND_API_KEY, DISCORD_BOT_TOKEN, DISCORD_GUILD_ID.

## 6. Surprises worth a later look

- The local Brief fallback cannot work as written. scripts/brief-desk/draft.ps1:61 allows only WebFetch and WebSearch, while scripts/brief-desk/prompt.md:3, :5 and :13 require shell commands and say WebFetch cannot send the header or POST.
- lib/long-shot/history/sync.ts:100 is an outbound fetch with no timeout.
- The Anthropic calls and the main Supabase clients set no explicit timeout.
- Donation refunds and disputes are not recorded on the site.
- Leftover Plausible entries in the content security policy.

## 7. Committed secrets check

- A pattern search of tracked files for Stripe, Supabase, Resend, Anthropic, AWS, JWT and Discord webhook shapes found no match. It covers the current tree only, not git history.
