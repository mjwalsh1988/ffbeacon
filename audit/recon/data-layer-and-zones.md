FF BEACON RECON: DATA LAYER AND ZONES

Method: static reading of tracked files at commit 25ee174f on 2026-12-24. No database, app, test or build was run. Access rules come from replaying the text of all migrations in order, so anything changed in the Supabase dashboard is not reflected. Line counts are of tracked text files; test counts are a text count of it( and test( calls, so parameterized cases are undercounted.

1. SIZE MAP

Top level
- app: 209757 lines, 820 files
- components: 132517 lines, 836 files
- lib: 434752 lines, 1780 files (10808 of them the generated lib/database.types.ts)
- scripts: 13794 lines, 96 files
- supabase: 33416 lines, 415 files (411 migrations, 4 SQL tests)
- test: 256 lines, 3 files (setup and stubs only; tests sit beside the code)
- data: 3439 lines, 19 text files; docs: 68578 lines, 63 files; public: 2 text files plus images
- root files: 27731 lines, 21 files, including the package lockfile excluded from review
- Discord code has no separate bot folder: see lib/discord*.ts, lib/league-relay, lib/relays, lib/would-you-rather/discord.ts
- app, components, lib, scripts and supabase together: 824236 lines, 3947 files (zone script count)

app by folder
- guides: 27450 lines, 36 files
- tools/on-the-clock: 16762 lines, 59 files
- leagues: 14744 lines, 40 files
- tools/who-should-i-start: 11655 lines, 47 files
- api/og: 11467 lines, 38 files
- tools/faab: 8563 lines, 30 files
- actions: 8546 lines, 27 files
- tools/trade-calculator: 7587 lines, 32 files
- (loose files): 4485 lines, 10 files
- tools/league-pulse: 4035 lines, 20 files
- admin/signal-scout: 3994 lines, 16 files
- games/signal-scout: 3905 lines, 22 files
- my-beacon/draft-tracker: 3660 lines, 14 files
- admin/orders: 3554 lines, 15 files
- admin/faab: 3442 lines, 3 files
- api/on-the-clock: 3412 lines, 19 files
- tools/custom-rankings: 3328 lines, 14 files
- admin/manager-pulse: 3147 lines, 10 files
- my-beacon/rankings: 3026 lines, 11 files
- api/games: 2984 lines, 25 files
- api/cron: 2770 lines, 33 files
- admin/membership: 2651 lines, 16 files
- waiver-wire: 2555 lines, 4 files
- games/would-you-rather: 2489 lines, 10 files
- admin/system: 2312 lines, 20 files
- games/long-shot: 2155 lines, 20 files
- season: 2049 lines, 5 files
- brief: 1974 lines, 19 files
- admin/beacon-brief: 1836 lines, 9 files
- admin/on-the-clock: 1733 lines, 5 files
- admin/league-relay: 1675 lines, 4 files
- login: 1654 lines, 6 files
- admin/beacon: 1590 lines, 11 files
- rankings: 1542 lines, 8 files
- admin/signal-check: 1503 lines, 7 files
- my-beacon/account: 1430 lines, 6 files
- admin/would-you-rather: 1310 lines, 4 files
- api/orders: 1273 lines, 3 files
- tools/manager-pulse: 1201 lines, 8 files
- admin/brief-desk: 1084 lines, 6 files
- tools/free-agent-finder: 1057 lines, 6 files
- admin/power-pulse: 926 lines, 3 files
- admin/site-layout: 917 lines, 3 files
- terms: 905 lines, 1 files
- my-beacon/sleeper-leagues: 891 lines, 3 files
- privacy: 846 lines, 1 files
- admin/signal-guide: 810 lines, 4 files
- admin/long-shot: 802 lines, 4 files
- my-beacon: 772 lines, 7 files
- reset-password: 737 lines, 4 files
- admin/draft-value: 723 lines, 3 files
- admin: 723 lines, 2 files
- my-beacon/profile: 710 lines, 5 files
- admin/beam: 688 lines, 5 files
- api/beam: 642 lines, 4 files
- api/leagues: 620 lines, 5 files
- api/donate: 614 lines, 3 files
- about: 601 lines, 1 files
- my-beacon/bookmarks: 577 lines, 2 files
- author: 532 lines, 1 files
- plus: 529 lines, 5 files
- my-beacon/membership: 518 lines, 2 files
- players: 509 lines, 2 files
- auth: 493 lines, 5 files
- admin/beacon-ranker: 461 lines, 4 files
- admin/league-blueprint: 454 lines, 3 files
- contact: 435 lines, 1 files
- admin/market-signals: 430 lines, 3 files
- api/client-errors: 406 lines, 2 files
- donate: 370 lines, 2 files
- api/guide: 354 lines, 4 files
- api/brief-desk: 346 lines, 2 files
- tools: 324 lines, 1 files
- admin/projections: 293 lines, 1 files
- editorial-policy: 290 lines, 1 files
- api/manager-pulse: 288 lines, 2 files
- my-beacon/orders: 275 lines, 5 files
- games: 209 lines, 1 files
- admin/crons: 179 lines, 1 files
- api/signal-check: 166 lines, 1 files
- api/rankings: 150 lines, 1 files
- api/search: 140 lines, 1 files
- api/players: 109 lines, 1 files
- join: 109 lines, 1 files
- api/breakdown: 82 lines, 1 files
- llms.txt: 63 lines, 2 files
- sitemap.xml: 47 lines, 1 files
- llms-full.txt: 40 lines, 1 files
- sitemaps: 36 lines, 3 files
- api/discord: 27 lines, 1 files

components by folder
- (loose files): 26288 lines, 155 files
- admin: 13107 lines, 81 files
- membership: 8175 lines, 61 files
- trade-ideas: 6170 lines, 26 files
- player-profile: 6020 lines, 34 files
- manager-pulse: 5746 lines, 32 files
- trade-builder: 4303 lines, 42 files
- league-schedule: 4261 lines, 13 files
- league-war: 4231 lines, 16 files
- league-lineups: 4018 lines, 14 files
- commerce: 3912 lines, 36 files
- faab: 3706 lines, 24 files
- league-shell: 3610 lines, 27 files
- app-shell: 3016 lines, 25 files
- waiver-wire: 2950 lines, 12 files
- power-pulse: 2854 lines, 13 files
- cockpit: 2807 lines, 23 files
- brief-desk: 2678 lines, 21 files
- bookmarks: 2319 lines, 14 files
- season-pulse: 2313 lines, 11 files
- sleeper-handle: 2124 lines, 19 files
- league-blueprint: 2107 lines, 24 files
- game-plan-choices: 1907 lines, 14 files
- beam: 1746 lines, 10 files
- manager-ledger: 1640 lines, 7 files
- league-leaderboards: 1387 lines, 11 files
- beacon-brief: 1238 lines, 9 files
- league-activity: 1176 lines, 5 files
- rankings: 1055 lines, 3 files
- signal-guide: 1005 lines, 4 files
- manager-shell: 888 lines, 10 files
- relays: 780 lines, 8 files
- long-shot: 699 lines, 11 files
- donate: 640 lines, 3 files
- league-season: 475 lines, 6 files
- league-overview: 420 lines, 2 files
- guides: 264 lines, 4 files
- ranking-boards: 198 lines, 3 files
- league-rail: 176 lines, 1 files
- edition: 108 lines, 2 files

lib by folder
- (loose files): 93323 lines, 357 files
- membership: 25823 lines, 96 files
- positional-war: 23168 lines, 34 files
- on-the-clock: 22932 lines, 90 files
- faab: 17522 lines, 60 files
- manager-pulse: 17183 lines, 48 files
- power-pulse: 13180 lines, 48 files
- beam: 11842 lines, 47 files
- beacon-brief: 11323 lines, 36 files
- league-relay: 11168 lines, 39 files
- trade-finder: 10139 lines, 28 files
- commerce: 8837 lines, 56 files
- long-shot: 8424 lines, 83 files
- league-blueprint: 8349 lines, 57 files
- signal-scout: 8252 lines, 22 files
- league-lineups: 8223 lines, 26 files
- guides: 7838 lines, 30 files
- brief-desk: 7549 lines, 33 files
- projections: 7123 lines, 26 files
- trade-impact: 7021 lines, 22 files
- league-schedule: 6774 lines, 26 files
- would-you-rather: 5831 lines, 24 files
- relays: 5779 lines, 22 files
- breakdown: 5474 lines, 16 files
- league-activity: 5150 lines, 11 files
- beacon: 4905 lines, 20 files
- manager-ledger: 4900 lines, 22 files
- email: 4823 lines, 27 files
- start-sit: 4802 lines, 16 files
- signal-check: 4797 lines, 34 files
- waiver-wire: 4730 lines, 24 files
- account-tracking: 3746 lines, 20 files
- draft-value: 3623 lines, 11 files
- ranking-boards: 3313 lines, 23 files
- season-pulse: 3217 lines, 12 files
- cockpit: 2268 lines, 21 files
- market-signals: 2155 lines, 14 files
- league-leaderboards: 1975 lines, 13 files
- sleeper-handle: 1859 lines, 10 files
- __fixtures__: 1706 lines, 4 files
- draft-tracker: 1508 lines, 7 files
- rankings: 1446 lines, 6 files
- site-layout: 1437 lines, 6 files
- llms: 1429 lines, 7 files
- trade-builder: 1342 lines, 6 files
- donate: 1309 lines, 11 files
- player-profile: 1285 lines, 10 files
- client-errors: 1281 lines, 8 files
- community-rankings: 1280 lines, 9 files
- idp: 1254 lines, 10 files
- chopped: 1152 lines, 11 files
- og: 1091 lines, 7 files
- supabase: 1029 lines, 12 files
- bookmarks: 956 lines, 9 files
- league-season: 850 lines, 5 files
- sitemap: 849 lines, 2 files
- sleeper-leagues: 802 lines, 6 files
- security: 693 lines, 12 files
- stripe: 600 lines, 4 files
- guide: 587 lines, 6 files
- players: 317 lines, 3 files
- trade-ideas: 274 lines, 2 files
- legal: 266 lines, 2 files
- auth: 251 lines, 4 files
- trade-grading: 202 lines, 2 files
- seo: 141 lines, 2 files
- league-waivers: 75 lines, 3 files

lib loose files grouped by first word of the name
- league*: 31721 lines, 99 files
- database*: 10808 lines, 1 files
- sync*: 6243 lines, 18 files
- trade*: 5063 lines, 16 files
- calculate*: 4169 lines, 9 files
- nfl*: 3912 lines, 14 files
- player*: 3685 lines, 15 files
- sleeper*: 3528 lines, 20 files
- cron*: 2433 lines, 8 files
- beacon*: 1629 lines, 5 files
- rankings*: 1395 lines, 8 files
- build*: 1058 lines, 2 files
- discord*: 1055 lines, 6 files
- pick*: 1051 lines, 5 files
- site*: 925 lines, 2 files
- nav*: 862 lines, 4 files
- ktc*: 748 lines, 8 files
- free*: 710 lines, 6 files
- draft*: 628 lines, 4 files
- data*: 567 lines, 2 files
- user*: 551 lines, 2 files
- backfill*: 527 lines, 1 files
- seed*: 508 lines, 2 files
- json*: 498 lines, 3 files
- ranking*: 484 lines, 2 files
- team*: 475 lines, 4 files
- startup*: 459 lines, 2 files
- projection*: 414 lines, 1 files
- injury*: 410 lines, 4 files
- game*: 409 lines, 6 files
- breadcrumbs*: 367 lines, 2 files
- indexnow*: 346 lines, 2 files
- roster*: 340 lines, 2 files
- analytics*: 311 lines, 2 files
- x*: 308 lines, 1 files
- datetime*: 264 lines, 3 files
- use*: 262 lines, 3 files
- source*: 217 lines, 1 files
- preferences*: 212 lines, 2 files
- memo*: 209 lines, 2 files
- rate*: 207 lines, 3 files
- live*: 205 lines, 2 files
- season*: 203 lines, 2 files
- owned*: 202 lines, 2 files
- page*: 193 lines, 2 files
- client*: 171 lines, 2 files
- tools*: 166 lines, 1 files
- password*: 159 lines, 3 files
- safe*: 154 lines, 2 files
- format*: 147 lines, 5 files
- derived*: 124 lines, 1 files
- security*: 119 lines, 1 files
- market*: 108 lines, 1 files
- keyboard*: 107 lines, 2 files
- csv*: 103 lines, 1 files
- same*: 101 lines, 2 files
- home*: 95 lines, 1 files
- picture*: 94 lines, 2 files
- start*: 94 lines, 2 files
- brief*: 91 lines, 1 files
- who*: 84 lines, 2 files
- manager*: 80 lines, 3 files
- dashboard*: 73 lines, 2 files
- games*: 69 lines, 1 files
- admin*: 64 lines, 1 files
- cache*: 58 lines, 1 files
- device*: 51 lines, 1 files
- edition*: 50 lines, 2 files
- preferred*: 39 lines, 2 files
- http*: 37 lines, 1 files
- decision*: 35 lines, 1 files
- request*: 34 lines, 1 files
- beam*: 32 lines, 1 files
- lookup*: 13 lines, 1 files

30 largest source files (tests excluded)
- 10808 lib/database.types.ts
- 4171 app/tools/on-the-clock/on-the-clock-client.tsx
- 3190 app/admin/faab/faab-settings-manager.tsx
- 2463 lib/beacon-brief/worker.ts
- 2373 lib/league-pulse.ts
- 2035 app/leagues/[league_id]/page.tsx
- 1959 lib/membership/stripe.ts
- 1940 app/leagues/[league_id]/trade-ideas/page.tsx
- 1859 lib/guides/fantasy-football-terms.ts
- 1817 app/page.tsx
- 1806 components/trade-finder.tsx
- 1730 app/globals.css
- 1730 app/guides/chopped-league-strategy/page.tsx
- 1664 lib/beacon-brief/curate.ts
- 1634 lib/faab/league-faab.ts
- 1556 lib/manager-pulse/load.ts
- 1537 lib/trade-finder/engine.ts
- 1526 app/guides/dynasty-strategy/page.tsx
- 1520 app/tools/league-pulse/league-results.tsx
- 1518 lib/membership/maintenance.ts
- 1399 app/admin/orders/actions.ts
- 1391 app/guides/faab-strategy/page.tsx
- 1378 app/guides/fantasy-football-trade-guide/page.tsx
- 1351 app/waiver-wire/page.tsx
- 1346 lib/power-pulse/engine.ts
- 1333 app/admin/on-the-clock/on-the-clock-settings-manager.tsx
- 1323 app/guides/superflex-strategy/page.tsx
- 1318 app/guides/fantasy-football-playoffs/page.tsx
- 1312 app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx
- 1300 app/guides/chopped-league-strategy/chopped-figures.tsx

2. DATA LAYER

Supabase clients
- Browser: lib/supabase/client.ts, publishable key. Used by app/login/login-form.tsx, app/my-beacon/account/identity-manager.tsx, app/my-beacon/profile/avatar-uploader.tsx, app/tools/on-the-clock/on-the-clock-client.tsx (Realtime) and components/admin/attachment-uploader.tsx.
- Session server client: createClient in lib/supabase/server.ts, one per render through React cache, publishable key plus auth cookies, so RLS applies. It reads through lib/league-read-cache.ts.
- Cookieless anonymous client: createCachedReadClient in lib/supabase/server.ts, for reads inside unstable_cache. RLS applies as anon.
- Service role: createAdminClient in lib/supabase/server.ts, bypasses RLS. App code should import it from lib/supabase/admin.ts, which carries the server-only guard; server.ts itself is unguarded so tsx scripts can load it. About 260 non-test files name it: nearly all of app/admin, all cron routes, most OG image routes, league pages, webhooks and game routes. Each such page or route must do its own authorization.
- Direct reads of SUPABASE_SECRET_KEY outside the factories: lib/account-tracking/league-activity.ts:110, record.ts:52, suspension.ts:54, lib/league-view-alerts.ts:130, lib/league-view-gate.ts:106, lib/membership/share-picture-token.ts:38 (derives a signing key), scripts/_supabase.ts and three other scripts.
- Middleware: middleware.ts calls lib/supabase/middleware.ts, which refreshes the session with getClaims. It does not gate any route. Admin is gated in the page, layout or action by lib/admin-auth.ts, reading user_preferences.is_admin.
- lib/supabase/retrying-fetch.ts wraps the session, cookieless and admin clients.

Paging
- lib/supabase/fetch-all.ts: fetchAllRows (offset, 1000 a page), fetchAllRowsInChunks, fetchAllRowsByKeyset, fetchAllRowsInChunksByKeyset. A failed page throws. About 80 app, component and lib files and scripts use it. Reads that can pass 1000 rows and are not on that list are the thing to look for.

Caches
- Next data cache (unstable_cache): about 60 uses, mainly lib/player-profile-cache.ts, season-pulse/load.ts, faab, guides, ranking-boards, rankings-board.ts, waiver-wire, long-shot and signal-scout leaderboards, sleeper-leagues/cached-league-list.ts (per user). It survives a deploy, so keys need a version when a shape changes.
- Tags: lib/cache-tags.ts, plus "home", the site layout tag, a per-user league list tag and discord-guild-stats. Cron routes and admin actions call revalidateTag.
- In process: lib/memo-ttl.ts (shared Map, 60 seconds for sources and formats, never for user data) and lib/league-read-cache.ts (5 minutes, anonymous league views only, 48 million characters at most).
- React cache for one render.
- Database cache tables: league_power_rankings_cache, league_power_pulse_cache, league_positional_war_cache, league_manager_ledger_cache, league_blueprint_cache, manager_pulse_cache, manager_pulse_live_reports, on_the_clock_draft_cache, on_the_clock_pick_cache, on_the_clock_projection_cache, on_the_clock_pulse_cache, beacon_ai_cache, beacon_custom_value_cache.
- Rate limit claims are in the database: try_claim_rate_limit through lib/rate-limit-claim.ts, plus feature-specific claim functions.

Cookies
- ffbeacon.source, ffbeacon.format (preferences, readable by script), ffb-edition, ffbeacon.scout_guest, ffbeacon.wyr_guest, ffbeacon.ranker_guest, ffb_reset_token, ffb_reset_verified, ffb_signup_signals, ff_oauth_return, ff_auth_event, and the Supabase session cookies.

Preferences
- lib/preferences.ts resolves source and format: URL, then user_preferences, then cookie, then default. Formats are checked against active format_configs at each step. A source slug is only shape-checked there; lib/source.ts (resolveSourceForFormat, reconcileFormatWithSource) checks it against the registry. app/actions/preferences.ts writes them.
- A league view takes its format from lib/league-format-resolution.ts. The projection engine source is separate: lib/projections/current-source.ts.

3. DATABASE

The replay ends with 184 tables in public (plus policies on storage.objects). Every public table has RLS enabled and at least one policy. None is missing policies. Every table has a service role policy.
Classes below: PUBLIC is SELECT for anon and authenticated; OWN is limited to the account; SERVICE is service role only.

Reference and values
- PUBLIC: format_configs, source_registry, players, rankings, player_value_history, player_value_trends, player_value_signals, player_value_signal_changes, draft_pick_values, player_stats, player_positional_finishes, player_idp_seasons, player_weekly_projections, player_projection_accuracy, player_market_snapshots, player_market_latest, player_roster_rates, nfl_teams, nfl_stadiums, nfl_defense_vs_position, nfl_game_lines, nfl_game_odds, nfl_game_weather, community_rankings, community_ranking_formats, beacon_format_status, draft_value_targets
- PUBLIC with a filter: faab_market_priors (sample_size at least 5)
- SERVICE: beacon_settings, beacon_signal_weights, beacon_value_bands, beacon_manual_signals, beacon_value_runs, beacon_stat_profiles, beacon_reference_versions, beacon_value_references, beacon_ai_cache, beacon_custom_value_cache, market_signal_runs, market_signal_settings, draft_market_adp, draft_selections, draft_value_settings, draft_pick_observations, player_roster_exposure, positional_war_curves, history_players, history_player_seasons, history_player_season_stats
Leagues
- PUBLIC: leagues, rosters, league_users, league_transactions, league_drafts, league_matchups, league_activity, league_power_rankings_cache, league_power_pulse_cache, league_positional_war_cache, league_manager_ledger_cache, league_roster_age_history
- OWN, select only: league_bulk_sync_requests, league_sync_jobs, game_plan_choices
- SERVICE: league_blueprint_cache, league_blueprint_settings, league_power_pulse_settings, league_refresh_attempts, league_sync_attempts, league_sync_worker_lease, league_view_refusals, league_view_alert_sends, league_view_alert_settings, community_leagues, league_relay_posts, league_relay_settings, game_plan_personal_results
Manager Pulse
- OWN, select only: manager_pulse_runs, manager_pulse_run_leagues
- SERVICE: manager_pulse_cache, manager_pulse_live_reports, manager_pulse_run_errors, manager_pulse_settings, manager_pulse_tendencies
Accounts
- OWN: user_preferences (column grants; is_admin blocked by grant and trigger in 0133, sleeper_league_settings server only since 0323), user_bookmarks, user_ranking_boards, user_ranking_board_players, user_draft_trackers, user_draft_tracker_picks, trade_suggestion_saves, trade_suggestion_declines; ranking_builder_runs (select and delete only)
- SERVICE: account_signup_records, account_login_events, sleeper_account_limits, sleeper_account_resets, ranking_builder_settings, ranking_guest_boards, rate_limit_hits
Money
- PUBLIC with a filter: products (is_active)
- OWN, select only: orders (named columns), order_events (visible_to_customer), order_messages, order_deliverables (published and ready), membership_periods, membership_subscriptions
- SERVICE: order_admin_snapshots, coupons, commerce_settings, payment_webhook_events, donation_receipts, membership_events, membership_settings, stripe_customers
Tools
- OWN, select only: signal_check_analyses
- Any signed-in reader, all rows: on_the_clock_pick_cache (0391, deliberate, for Realtime)
- PUBLIC: waiver_pickup_showcases
- SERVICE: signal_check_rules, signal_check_rulesets, signal_check_regression_cases, signal_check_audit_log, faab_calculator_settings, faab_prior_auctions, faab_prior_build_state, on_the_clock_draft_cache, on_the_clock_draft_snapshots, on_the_clock_pick_snapshots, on_the_clock_projection_cache, on_the_clock_pulse_cache, on_the_clock_settings, on_the_clock_ip_budget, on_the_clock_lookup_attempts
Games
- OWN, select only: long_shot_attempts, long_shot_answers, long_shot_user_stats (named columns), signal_scout_daily_scores, signal_scout_user_stats, would_you_rather_votes
- SERVICE: long_shot_puzzles, long_shot_prompts, long_shot_settings, long_shot_answer_tallies, signal_scout_rounds, signal_scout_round_clues, signal_scout_guesses, signal_scout_player_overrides, signal_scout_activity_counters, signal_scout_settings, would_you_rather_trades, would_you_rather_settings, would_you_rather_discord_polls, would_you_rather_discord_votes
Content and operations
- PUBLIC with a filter: articles (published), relays, relay_players, relay_teams (published), guide_entries (published), news_categories (active)
- PUBLIC: article_players, article_teams, guide_pages, beam_player_aliases, news_items
- SERVICE: article_revisions, legacy_article_redirects, brief_editions, news_sources, news_ingestions, beacon_brief_queue, beacon_brief_moderation, beacon_brief_logs, beacon_brief_health, guide_question_submissions, beam_queries, beam_learning_requests, beam_settings, discord_webhooks, site_layout_settings, cron_runs, client_error_reports
Early tables with no reader in app, lib, components or scripts
- PUBLIC: vote_matchups, news_items. OWN with client writes: votes, beacon_custom_formats. SERVICE: beacon_custom_value_cache, league_refresh_attempts.

The three views, player_market_latest_view (created in 0120_player_market_snapshots.sql:86, renamed in 0272:50), draft_value_board_formats (0193:47) and user_draft_tracker_pick_counts (0221:49), are security invoker.
Suspended accounts: 0393 adds restrictive policies, ANDed with the owner policies, on the client-writable tables. They do not widen access.
Storage: user-avatars is limited to the caller's own folder for authenticated; order-files is private with no client policy (0349:19). The signal-media policies were dropped in 0407.

Access rules that look broader than intended (from migration text, confirm on the live database)
- Medium. Signed-in league pages, publicly readable data. lib/league-locked-pages.ts requires an account for Power Pulse, Positional WAR, Manager Decisions and Matchups because of scraping, but anon can read their tables through the REST API with the publishable key: 0165_league_power_pulse_cache.sql:101, 0211_league_positional_war_cache.sql:93, 0244_league_manager_ledger_cache.sql:138, 0162_league_matchups.sql:56. 0390 closed the same gap for On The Clock. league_roster_age_history (0341_league_blueprint_cache.sql:81) is similar. Some signed-out share images and the overview may read these through the session client, so check readers before tightening.
- Low. article_players (0005_articles.sql:65) and article_teams (0085_article_teams.sql:27) show rows for unpublished articles, while articles itself is limited to published. Ids only.
- Low. news_items (0007_news_items.sql:28) is public with no reader in code. votes and beacon_custom_formats (insert policy 0044_beacon_custom_formats.sql:34) still accept client writes with no feature behind them.
- Low. find_player_trade_transactions (0143) and get_player_positional_finishes (0298:152) keep the default PUBLIC execute grant. Both are security invoker, so RLS still applies.
- Drift. rls_auto_enable is revoked in 0136:33 but no migration creates it.
- Migration numbers: 0028, 0029, 0100, 0101, 0102, 0103, 0118 and 0120 are each used twice, and 0318, 0319, 0324, 0328 and 0329 are unused.

Security definer functions
- Callable by authenticated: account_has_password (0030:11), get_my_active_sessions (0029:12), account_is_active (0393:19). Each uses auth.uid() and takes no user id. None is callable by anon.
- Service role only: account_emails, activate_beacon_reference, add_account_league_activity, backfill_account_signup_records, cast_would_you_rather_guest_vote, claim_on_the_clock_sync, complete_on_the_clock_sync, release_on_the_clock_sync, cleanup_beam_queries, cleanup_on_the_clock_cache, cleanup_on_the_clock_rate_limits, cleanup_rate_limit_hits, enqueue_bulk_league_sync, enqueue_manager_pulse_capture, ensure_account_signup_record, league_sync_tick, long_shot_complete_attempt, long_shot_history_recompute, long_shot_increment_tally, long_shot_insert_puzzle, long_shot_record_completion, long_shot_settle_attempt, long_shot_trade_counts, order_customer_identities, search_order_customers, rebuild_player_roster_exposure, rebuild_positional_finishes, record_account_login, record_league_view_refusal, refresh_player_roster_rates, release_league_sync, release_league_sync_lease, try_acquire_league_sync_lease, set_default_source, try_claim_donation_receipt (0270:144), try_claim_league_refresh, try_claim_league_sync, try_claim_manager_pulse, try_claim_on_the_clock_ip_budget, try_claim_on_the_clock_lookup, try_claim_rate_limit, try_claim_signal_scout_action, try_start_signal_scout_guest_round, try_mark_order_paid
- Definer trigger functions, client execute revoked: would_you_rather_apply_vote, enforce_user_bookmark_limit, user_ranking_board_players_enforce_cap, orders_enforce_coupon_limits
- All of them set search_path.
- Invoker functions callable by anon: beam_search_players, find_player_trade_transactions, get_player_positional_finishes. Other invoker functions, including grant_membership_period, grant_comp_period and save_sleeper_account, are service role only.

4. TESTS

- Vitest in a node environment, tests beside the code, about 1026 test files and 11650 tests. No browser or end to end suite, and no CI workflow in the repo.
- supabase/tests/security has 4 SQL test files (is_admin, league refresh grants, On The Clock limits, Sleeper account limits). Vitest does not run them. Order, membership and most owner policies have no database test.
- Well covered: membership (about 760 in lib), On The Clock (460), FAAB (428), Manager Pulse (310), Positional WAR (293), trade finder (286), commerce (258), Power Pulse (251), Signal Scout (236), plus the Stripe order webhook (41).
- Money gaps: no route test for app/api/donate/checkout/route.ts; app/api/orders/[order_id]/files/[deliverable_id]/route.ts has only a source text check in lib/security/order-pages-auth.test.ts; 3 tests for the donate webhook.
- Auth gaps: no direct test for app/auth/callback/route.ts, lib/admin-auth.ts (other suites mention it) or app/my-beacon/account/actions.ts. lib/cron-auth.ts is covered by lib/security/cron-auth.test.ts.
- Games gaps: no route tests for the 7 Long Shot routes or the 2 Would You Rather routes, apart from suspended-account refusals in lib/account-tracking/suspended-routes.test.ts; app/games has 2 tests.
- League gaps: app/api/leagues/[league_id]/sync/route.ts has only suspended and guest cases (same suite); no test beside the overview, matchups, lineups, leaderboards, power-pulse, positional-war, decisions and waivers pages. The model engines are well covered.
- Cron gaps: 2 of 31 cron routes have a route test (league-view-alerts, order-maintenance).
- Other gaps: nothing beside lib/calculate-beacon-values.ts, lib/sync-ktc.ts, lib/sync-fantasycalc.ts or lib/sync-dynastyprocess.ts; no tests in app/season, app/waiver-wire, app/brief, or in app/admin for signal-scout, faab, beacon, brief-desk and most others. app/api/brief-desk has none.
- "No test beside it" means no colocated test file; another suite may still cover part of it.

5. ZONES

Rule: a file belongs to the zone with the longest matching path prefix. An entry ending in / is a folder; other entries match every file or folder whose path starts with that text. So app/, components/ and lib/league- in one zone are catch-alls that yield to a longer entry in another zone. A script applied this rule to all tracked text files: 0 files unmatched. Splits aim at about 15000 non-test lines per reviewer. Z02 owns the catch-alls for app and components, Z05 for lib/league- and app/leagues, Z11 for scripts.

Z01 Platform core: auth, accounts, Supabase clients, preferences, cron plumbing, system admin
- Size: 40602 lines in 285 files; 30568 without tests; 85 test files, about 628 tests. Recommend: split in 2.
- Owns: lib/supabase/, lib/auth/, lib/security/, lib/account-tracking/, lib/client-errors/, lib/sleeper-handle/, lib/admin-auth*, lib/cron-*, lib/preferences*, lib/source.ts, lib/safe-redirect*, lib/rate-limit*, lib/request-coalesce*, lib/memo-ttl*, lib/cache-tags*, lib/security-headers*, lib/client-ip*, lib/password-*, lib/http-origin*, lib/csv*, lib/json-column*, lib/datetime*, lib/format*, lib/lookup-username*, lib/user-identity*, lib/device*, lib/derived-tables*, components/admin/, components/sleeper-handle/, components/password-*, components/format-*, components/source-toggle*, components/preferences-menu*, components/cron-status-badge*, components/suspended-*, components/header-value-toggles*, components/decision-values*, components/use-value-choices*, app/login/, app/auth/, app/reset-password/, app/my-beacon/account/, app/my-beacon/profile/, app/api/client-errors/, app/api/cron/, app/admin/, app/error*, app/global-error*, app/suspended-actions*, app/actions/preferences*, app/actions/sleeper-handle*, scripts/_supabase*, scripts/eslint/
- Largest: components/admin/brief-desk/edition-review.tsx (973), lib/cron-runs.ts (913), app/admin/page.tsx (689), app/login/login-form.tsx (683), components/admin/brief-desk/relays-manager.tsx (632)

Z02 Design system, site shell, home, static pages, SEO
- Size: 34769 lines in 200 files; 30775 without tests; 38 test files, about 280 tests. Recommend: split in 2.
- Owns: components/, lib/bookmarks/, lib/og/, lib/seo/, lib/sitemap/, lib/site-layout/, lib/__fixtures__/, lib/analytics*, lib/breadcrumbs*, lib/dashboard-rail*, lib/decision-values*, lib/edition*, lib/home-content*, lib/indexnow*, lib/json-ld*, lib/keyboard-navigation*, lib/nav-*, lib/page-*, lib/picture-description*, lib/preferred-source*, lib/site.*, lib/tools-catalog*, lib/use-radio-group*, lib/use-step-scroll*, app/, app/actions/bookmarks*, app/admin/site-layout/, scripts/measure-bundle*, scripts/optimize-brand*, scripts/indexnow*
- Largest: app/page.tsx (1817), app/globals.css (1730), lib/__fixtures__/nfl-weather/met-norway-complete.json (788), lib/site.ts (785), app/admin/site-layout/site-layout-manager.tsx (780)

Z03 Money: Stripe, orders, membership, donations, email, legal
- Size: 71226 lines in 366 files; 44545 without tests; 125 test files, about 1716 tests. Recommend: split in 3.
- Owns: lib/commerce/, lib/membership/, lib/stripe/, lib/donate/, lib/email/, lib/legal/, components/commerce/, components/membership/, components/donate/, components/member-hero-cta*, app/actions/commerce*, app/actions/membership*, app/admin/orders/, app/admin/membership/, app/api/orders/, app/api/donate/, app/api/og/join/, app/api/cron/order-maintenance/, app/donate/, app/join/, app/plus/, app/privacy/, app/terms/, app/my-beacon/orders/, app/my-beacon/membership/, scripts/backfill-order*, scripts/send-pending*, scripts/build-auth-email*
- Largest: lib/membership/stripe.ts (1959), lib/membership/maintenance.ts (1518), app/admin/orders/actions.ts (1399), components/membership/member-state.ts (1187), lib/commerce/orders.ts (1122)

Z04 Sleeper client, league sync, league access gate, relay and Discord
- Size: 51374 lines in 216 files; 36311 without tests; 81 test files, about 838 tests. Recommend: split in 2.
- Owns: lib/sleeper*, lib/sleeper-leagues/, lib/client-sleeper-import*, lib/league-pulse*, lib/league-bulk-sync*, lib/league-on-demand-sync*, lib/league-sync*, lib/league-maintenance*, lib/league-removal*, lib/league-capture-set*, lib/league-footprint-sync*, lib/league-roster-change*, lib/league-read*, lib/league-view*, lib/league-locked-pages*, lib/league-endpoint-limits*, lib/league-format*, lib/league-links*, lib/league-relay/, lib/league-activity/, lib/discord*, lib/owned-rosters*, lib/same-name-leagues*, lib/use-league-refresh*, components/league-activity/, components/league-sync*, components/league-view-refused*, components/league-list-refresh*, components/league-sign-in*, components/league-load-error*, components/league-not-found*, components/league-key*, components/league-choice-list*, components/league-filter*, components/sleeper-unavailable*, components/sleeper-avatar*, components/discord-*, components/transaction-*, app/actions/league-list*, app/actions/current-league*, app/tools/league-pulse/, app/my-beacon/sleeper-leagues/, app/api/leagues/, app/api/discord/, app/api/cron/league-, app/admin/league-relay/, app/admin/system/league-, app/admin/system/webhooks/, app/leagues/[league_id]/transactions/, scripts/pulse-league*, scripts/run-league-sync*, scripts/backfill-league-final*
- Largest: lib/league-pulse.ts (2373), app/tools/league-pulse/league-results.tsx (1520), lib/sleeper.ts (1094), lib/league-relay/relay.ts (1078), lib/league-activity/writeup.ts (1063)

Z05 League view pages: overview, shell, cockpit, matchups, leaderboards, teams
- Size: 46280 lines in 236 files; 33736 without tests; 82 test files, about 799 tests. Recommend: split in 2.
- Owns: app/leagues/, app/api/og/league/, app/api/og/leaderboards/, app/api/og/matchup/, app/api/og/team/, components/league-, components/cockpit/, components/manager-shell/, components/mobile-league-job-tabs*, components/team-, components/roster-badge*, components/picks-toggle*, lib/league-, lib/cockpit/, lib/roster-badges*, lib/team-*
- Largest: app/leagues/[league_id]/page.tsx (2035), app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx (1312), app/leagues/[league_id]/matchups/page.tsx (1207), components/league-schedule/team-season.tsx (1121), app/api/og/matchup/[league_id]/[week]/[roster_id]/share/route.tsx (995)

Z06 League models: Power Pulse, Positional WAR, Manager Ledger, Game Plan
- Size: 80093 lines in 288 files; 59195 without tests; 103 test files, about 1191 tests. Recommend: split in 4.
- Owns: lib/power-pulse/, lib/positional-war/, lib/manager-ledger/, lib/league-blueprint/, lib/chopped/, lib/league-power-*, lib/league-positional-war*, lib/league-manager-ledger*, components/power-pulse/, components/power-rankings-row*, components/manager-ledger/, components/league-blueprint/, components/league-war/, components/game-plan-choices/, components/blueprint-feature-strip*, app/actions/game-plan-choices*, app/admin/power-pulse/, app/admin/league-blueprint/, app/api/og/blueprint/, app/api/og/power-pulse/, app/api/og/war/, app/leagues/[league_id]/game-plan/, app/leagues/[league_id]/positional-war/, app/leagues/[league_id]/power-pulse/, scripts/calculate-league-power*, scripts/calculate-manager-ledger*, scripts/calculate-positional-war*, scripts/prune-power*, scripts/sync-power-pulse*
- Largest: lib/positional-war/golden/war-idp-on.json (5296), lib/positional-war/golden/war-idp.json (3467), lib/positional-war/golden/war-offense.json (3467), lib/power-pulse/engine.ts (1346), lib/power-pulse/load.ts (1190)

Z07 Manager Pulse
- Size: 29126 lines in 106 files; 20242 without tests; 31 test files, about 409 tests. Recommend: split in 2.
- Owns: lib/manager-pulse, components/manager-pulse/, app/admin/manager-pulse/, app/api/manager-pulse/, app/api/og/manager-pulse/, app/tools/manager-pulse/, scripts/measure-manager-pulse*
- Largest: lib/manager-pulse/load.ts (1556), scripts/measure-manager-pulse.ts (1001), app/admin/manager-pulse/manager-pulse-settings-manager.tsx (865), components/manager-pulse/trading-section.tsx (781), lib/manager-pulse/capture.ts (745)

Z08 Trades: finder, ideas, impact, calculator, Signal Check, breakdown
- Size: 63927 lines in 258 files; 46180 without tests; 91 test files, about 1017 tests. Recommend: split in 3.
- Owns: lib/trade-, lib/signal-check/, lib/breakdown/, lib/beacon-breakdown*, lib/league-signal-check*, lib/player-trade-pick*, components/trade-, components/signal-check*, app/actions/trade-, app/admin/signal-check/, app/api/breakdown/, app/api/signal-check/, app/api/og/breakdown/, app/api/og/signal-check/, app/api/og/trade/, app/leagues/[league_id]/trade-ideas/, app/tools/trade-calculator/
- Largest: app/leagues/[league_id]/trade-ideas/page.tsx (1940), components/trade-finder.tsx (1806), lib/trade-finder/engine.ts (1537), components/trade-ideas/trade-builder.tsx (1096), lib/trade-impact/evaluate.ts (1042)

Z09 Drafts: On The Clock, Draft Tracker, Draft Value
- Size: 61540 lines in 245 files; 45537 without tests; 85 test files, about 987 tests. Recommend: split in 3.
- Owns: lib/on-the-clock/, lib/draft-, lib/startup-draft*, lib/league-draft*, lib/league-startup-picks*, lib/league-pick-*, lib/pick-outcomes*, lib/trade-analyzer-startup*, components/pick-outcome*, app/tools/on-the-clock/, app/my-beacon/draft-tracker/, app/admin/on-the-clock/, app/admin/draft-value/, app/api/on-the-clock/, app/api/cron/rebuild-draft-value/, app/leagues/[league_id]/draft/, scripts/backfill-draft*, scripts/calculate-draft-value*, scripts/backfill-rookie-adp*, scripts/sync-rookie-adp*, lib/sync-rookie-adp*
- Largest: app/tools/on-the-clock/on-the-clock-client.tsx (4171), app/admin/on-the-clock/on-the-clock-settings-manager.tsx (1333), lib/on-the-clock/awards.ts (1274), lib/on-the-clock/recommend.ts (1163), app/tools/on-the-clock/draft-pulse-board.tsx (789)

Z10 Weekly decisions: FAAB, waivers, start or sit, lineups, free agents
- Size: 81343 lines in 308 files; 62472 without tests; 103 test files, about 1264 tests. Recommend: split in 4.
- Owns: lib/faab/, lib/waiver-wire/, lib/start-sit, lib/league-lineups/, lib/league-waivers/, lib/free-agent, lib/injury-reserve*, lib/who-should-i-start*, components/faab/, components/waiver-wire/, components/league-lineups/, components/free-agent*, components/start-sit*, components/league-who-should*, app/actions/waivers*, app/admin/faab/, app/api/cron/faab-priors/, app/api/og/faab/, app/api/og/decisions/, app/api/og/start-sit/, app/api/og/waiver-wire/, app/leagues/[league_id]/decisions/, app/leagues/[league_id]/lineups/, app/leagues/[league_id]/waivers/, app/tools/faab/, app/tools/free-agent-finder/, app/tools/who-should-i-start/, app/waiver-wire/, scripts/build-faab*, scripts/faab-*
- Largest: app/admin/faab/faab-settings-manager.tsx (3190), lib/faab/league-faab.ts (1634), app/waiver-wire/page.tsx (1351), app/tools/who-should-i-start/page.tsx (1182), app/tools/faab/league-panel.tsx (1131)

Z11 Player data: values, projections, rankings, ingestion, profiles, season pages
- Size: 83643 lines in 412 files; 66196 without tests; 97 test files, about 1194 tests. Recommend: split in 4.
- Owns: lib/beacon, lib/projections/, lib/projection-scoreboard*, lib/market-, lib/idp/, lib/ranking, lib/community-rankings/, lib/player, lib/season-, lib/backfill-ktc*, lib/build-beacon*, lib/calculate-, lib/ktc-, lib/sync-, lib/nfl-, lib/pick-pric*, lib/data-freshness*, lib/game-day*, lib/live-week*, lib/seed-rankings*, lib/sleeper-stats-map*, lib/sleeper-player-lookup*, components/player-profile/, components/player-exposure*, components/ranking, components/season-pulse/, components/trend-chip*, app/rankings/, app/players/, app/season/, app/tools/custom-rankings/, app/my-beacon/rankings/, app/admin/beacon/, app/admin/beacon-ranker/, app/admin/market-signals/, app/admin/projections/, app/api/players/, app/api/rankings/, app/api/og/player/, app/api/og/rankings/, app/api/cron/beacon-reference, app/api/cron/build-beacon, app/api/cron/community, app/api/cron/market, app/api/cron/ranking, app/api/cron/recalculate, app/api/cron/sync-, scripts/
- Largest: lib/calculate-projection-accuracy.ts (1098), lib/player-profile.ts (1020), app/my-beacon/rankings/[boardId]/board-editor.tsx (1009), lib/beacon/reference.ts (989), components/rankings-table.tsx (947)

Z12 Content and AI: Beacon Brief, Brief Desk, relays, Beam, guides
- Size: 93866 lines in 356 files; 85092 without tests; 54 test files, about 695 tests. Recommend: split in 6.
- Owns: lib/beacon-brief, lib/brief-desk, lib/relays/, lib/beam, lib/guide, lib/llms/, lib/x.ts, components/beacon-brief/, components/brief-, components/relays/, components/beam/, components/guides/, components/signal-guide/, app/brief/, app/guides/, app/llms, app/admin/beacon-brief/, app/admin/brief-desk/, app/admin/beam/, app/admin/signal-guide/, app/api/beam/, app/api/brief-desk/, app/api/guide/, app/api/og/brief/, app/api/og/guide/, app/api/og/relay/, app/api/cron/beacon-brief, scripts/archive-legacy*, scripts/audit-brief*, scripts/backfill-article*, scripts/backfill-relays*, scripts/backtest-brief*, scripts/beacon-brief*, scripts/beam-*, scripts/brief-desk/, scripts/gen-brief*, scripts/optimize-beam*, scripts/relay-*, scripts/remove-brief*
- Largest: lib/beacon-brief/worker.ts (2463), lib/guides/fantasy-football-terms.ts (1859), app/guides/chopped-league-strategy/page.tsx (1730), lib/beacon-brief/curate.ts (1664), app/guides/dynasty-strategy/page.tsx (1526)

Z13 Games: Signal Scout, Long Shot, Would You Rather
- Size: 42223 lines in 255 files; 33310 without tests; 57 test files, about 636 tests. Recommend: split in 2.
- Owns: lib/signal-scout/, lib/long-shot/, lib/would-you-rather/, lib/game-date*, lib/games-catalog*, components/long-shot/, components/player-guess*, components/suspended-game*, app/games/, app/admin/signal-scout/, app/admin/long-shot/, app/admin/would-you-rather/, app/api/games/, app/api/cron/long-shot, app/api/cron/would-you-rather, scripts/long-shot*, scripts/would-you-rather*
- Largest: lib/signal-scout/round-engine.ts (1186), lib/would-you-rather/discord.ts (1186), lib/signal-scout/clues.ts (1069), app/games/signal-scout/signal-scout-client.tsx (827), lib/would-you-rather/round.ts (805)

Z14 Database: migrations, SQL tests, generated types
- Size: 44224 lines in 416 files; 43674 without tests; 4 test files, about 0 tests. Recommend: split in 2 (0001 to 0200, 0201 to 0408); skip the generated types.
- Owns: supabase/, lib/database.types.ts
- Largest: lib/database.types.ts (10808), supabase/migrations/0178_beacon_brief_merge_august_duplicates.sql (683), supabase/migrations/0383_account_tracking.sql (544), supabase/migrations/0398_beacon_plus.sql (414), supabase/migrations/0405_membership_review_fixes.sql (378)

Total assigned: 824236 lines in 3947 files, 0 unassigned.
