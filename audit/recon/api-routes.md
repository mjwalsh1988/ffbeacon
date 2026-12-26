# API and route handler inventory

Static reading only. Nothing was run, called or queried. Paths are relative to the repo root. A bare ":NN" is a line in the route file named in that entry.

## Totals

- 116 route files under app/. 85 are not cron, 31 are cron.
- The 85 files export 86 method handlers (leagues/bulk-sync has POST and GET).
- Classification by file (each file counted once, by its strongest effect):
  - Read only: 53
  - Writes logs or analytics only: 3
  - Writes the caller's own private data: 14
  - Writes shared or public data: 8
  - Sends something other people see (or an email): 4
  - Money (Stripe): 3
- Counted by handler, read only is 54, because GET /api/leagues/bulk-sync is read only.

## Terms used below

- "Header check": the route requires x-requested-with: ff-beacon. This is a cross-site request filter, not authentication. Any script can send it.
- "Suspended check": lib/account-tracking/reader-access.ts. Refuses suspended signed-in accounts only. Guests pass.
- "Signed in": lib/league-reader.ts leagueReaderSignedIn, or a session read in the route. 401 for guests.
- "Actor": user id, or a salted IP hash for guests (lib/rate-limit-actor.ts:45).
- Rate limits normally go through lib/rate-limit-claim.ts (database function try_claim_rate_limit), which fails closed. Every claim writes a limiter row, including on routes classed read only.
- middleware.ts does no route authorization. Its matcher (:72) skips session refresh for donate/webhook, orders/webhook, cron, client-errors, og (except og/breakdown), sitemaps, brief/rss.xml and the llms files.

## Money (3)

- POST /api/donate/checkout
  - File: app/api/donate/checkout/route.ts
  - Who: public, guests allowed. Same origin check :71. Stripe configured check :75. Amount check :94.
  - Rate limit: 8 per 60s per actor, bucket donate-checkout :113.
  - Writes: creates a Stripe Checkout Session :150. No table write apart from the limiter. Reads the session email :140.
  - Caller: components/donate/donate-form.tsx:148 (donate page and header dialog).
- POST /api/donate/webhook
  - File: app/api/donate/webhook/route.ts
  - Who: Stripe. Signature verified :108 before parsing.
  - Rate limit: none.
  - Writes: donation_receipts upsert :194, claim through try_claim_donation_receipt :228, updates :286 and :319. Emails the donor a receipt :278.
  - Caller: Stripe only.
- POST /api/orders/webhook
  - File: app/api/orders/webhook/route.ts
  - Who: Stripe. Signature verified :476 with a separate secret. Handles 14 event types.
  - Rate limit: none.
  - Writes: payment_webhook_events insert :129 and update :155; orders :264, :277, :389 and try_mark_order_paid (lib/commerce/orders.ts:879); order_events (lib/commerce/orders.ts:162); refunds, disputes (lib/commerce/disputes.ts), expiry and mismatch (lib/commerce/reconcile.ts); membership_subscriptions, membership_periods and membership_events (lib/membership/renewals.ts, stripe.ts, grants.ts).
  - Emails: customer and admin, in after() :247, :290, :343, :420, :452, :528.
  - Outbound Stripe writes: can cancel a renewal (lib/membership/chargeback-hold.ts:125, lib/membership/renewals.ts:830) and change a renewal's card (:462, lib/membership/stripe.ts:1292).
  - Caller: Stripe only.

## Sends something other people see, or an email (4)

- POST /api/beam/learn
  - File: app/api/beam/learn/route.ts
  - Who: public, guests allowed. Master switch :102, same origin :109, honeypot :129, suspended check :145.
  - Rate limit: per actor, numbers from admin settings, bucket beam_learn :152.
  - Writes: beam_learning_requests insert :210. In after() :240, emails the admin and sends a confirmation to whatever address was submitted.
  - Caller: components/beam/beam-learn-form.tsx:70.
- POST /api/guide/submit
  - File: app/api/guide/submit/route.ts
  - Who: public, guests allowed. Same origin :71, honeypot :86. Suspended check is skipped for contact messages :102.
  - Rate limit: 5 per 10 minutes per IP hash, by counting stored rows :111-128.
  - Limit weaknesses: the count's error is discarded :113, so a failed count reads as zero and the limit fails open. No IP hash means no limit :111. Count and insert are separate steps, so parallel requests can pass together.
  - Privacy: the IP hash is unsalted SHA-256 :43 and is stored in the same row as the submitted name and email. IPv4 hashes without a salt can be reversed by trying every address.
  - No request body size cap found in the route.
  - Writes: guide_question_submissions insert :142. In after() :178, emails the admin and the submitted address.
  - Callers: components/contact-panel.tsx:67, components/signal-guide/submit-question-form.tsx:87.
- POST /api/on-the-clock/report-format
  - File: app/api/on-the-clock/report-format/route.ts
  - Who: signed in :104. Same origin :65, honeypot :79, suspended check :110.
  - Rate limit: 4 per 10 minutes per IP (unsalted hash :39), bucket otc_report_format :117.
  - Writes: no table. Emails the admin :142.
  - Caller: app/tools/on-the-clock/report-format-dialog.tsx:153.
- POST /api/brief-desk/drafts
  - File: app/api/brief-desk/drafts/route.ts
  - Who: bearer token :56 (constant time, fails closed, lib/brief-desk/auth.ts). Another period also needs an admin session :93.
  - Rate limit: 10 per hour, bucket brief-desk :80.
  - Writes: articles with status in_review :177, brief_editions :197, article_players :225, article_teams :234, beacon_brief_moderation :245, beacon_brief_logs. Rolls back with deletes. Emails the owner :128. Publishing still needs admin approval.
  - Caller: the external desk run (path given in lib/brief-desk/bundle.ts:745). No UI caller.

## Writes logs or analytics only (3)

- POST /api/beam/ask
  - File: app/api/beam/ask/route.ts
  - Who: public, guests allowed. Master switch :79, header check :86, 8 KB cap on the declared content-length only :95, suspended check :118.
  - Rate limit: per actor :148, then separate site-wide pools for guests and members :169. Numbers from admin settings.
  - Writes: the question goes to beam_queries (lib/beam/log.ts:76), through ask() :219. No AI provider reference found in lib/beam.
  - Caller: components/beam/beam-chat.tsx:121.
- POST /api/client-errors
  - File: app/api/client-errors/route.ts
  - Who: public, guests allowed. Same origin :79, size cap :81, strict schema :84, suspended check :89.
  - Rate limit: 10 per 10 minutes and 30 per day per network :103-113; 1000 per day site-wide :116.
  - Writes: client_error_reports :131. May email the owner :163, capped at 10 a day (lib/client-errors/alert.ts). Always answers 204.
  - Caller: instrumentation-client.ts, through lib/client-errors/diagnostics.ts:35.
- GET /api/brief-desk/bundle
  - File: app/api/brief-desk/bundle/route.ts
  - Who: bearer token :45. Override also needs an admin session :58.
  - Rate limit: 10 per hour, bucket brief-desk, shared with drafts :63.
  - Writes: beacon_brief_logs :64, :70, :81. This is a GET that writes.
  - Caller: the external desk run. No UI caller.

## Writes the caller's own private data (14)

### Long Shot

All use guardRequest in lib/long-shot/route-helpers.ts: header check, signed in, suspended check, game enabled. Browser client: lib/long-shot/client.ts, used by app/games/long-shot/long-shot-client.tsx. Results also feed the public leaderboards.

- POST /api/games/long-shot/attempt
  - File: app/api/games/long-shot/attempt/route.ts. Guard :28. Limit 6 per 60s :32.
  - Writes: long_shot_attempts (lib/long-shot/attempt.ts:500), long_shot_answers (:423 in the same lib file).
- POST /api/games/long-shot/attempt/[id]/answer
  - File: app/api/games/long-shot/attempt/[id]/answer/route.ts. Guard :31, ownership :38, limit 30 per 60s inside submitAnswer :39.
  - Writes: long_shot_answers (lib/long-shot/attempt.ts:600), long_shot_attempts (:281), long_shot_complete_attempt (:299).
- POST /api/games/long-shot/attempt/[id]/next
  - File: app/api/games/long-shot/attempt/[id]/next/route.ts. Guard :22, limit 30 per 60s :26, ownership :28.
  - Writes: long_shot_answers (lib/long-shot/attempt.ts:423), may record a timeout (:324).
- POST /api/games/long-shot/attempt/[id]/end
  - File: app/api/games/long-shot/attempt/[id]/end/route.ts. Guard :22, limit shared with next :26, ownership :28.
  - Writes: long_shot_attempts status abandoned (lib/long-shot/attempt.ts:537).
- GET /api/games/long-shot/state
  - File: app/api/games/long-shot/state/route.ts. Guard :15, limit 30 per 60s :17.
  - Writes: a GET that writes. healStats (lib/long-shot/page-state.ts:48) records finished attempts whose stats were never recorded.

### Signal Scout

Guests allowed through a guest cookie. Round ownership is checked in the engine. Limits use try_claim_signal_scout_action, keyed on the user id or the guest cookie id, so a guest who drops the cookie gets a new key. Starting a round has an extra daily guest cap that also uses a salted IP hash. Browser client: lib/signal-scout/client.ts, used by app/games/signal-scout/signal-scout-client.tsx.

- POST /api/games/signal-scout/round
  - File: app/api/games/signal-scout/round/route.ts. Header check :46, suspended check :51. Limit 1 per 5s :85, guest daily cap :96.
  - Writes: signal_scout_rounds and signal_scout_round_clues (lib/signal-scout/round-engine.ts:854, :904). Sets the guest cookie :60.
- POST /api/games/signal-scout/round/[id]/guess
  - File: app/api/games/signal-scout/round/[id]/guess/route.ts. Header check :43, suspended check :69. Limit 1 per 2s :77.
  - Writes: signal_scout_guesses (round-engine.ts:1054), rounds, and for members signal_scout_user_stats (:792) and signal_scout_daily_scores (:814), which feed the public leaderboard.
- POST /api/games/signal-scout/round/[id]/hint
  - File: app/api/games/signal-scout/round/[id]/hint/route.ts. Header check :53, suspended check :78. Limit 1 per 6s :86.
  - Writes: signal_scout_round_clues (round-engine.ts:998) and rounds.
- POST /api/games/signal-scout/round/[id]/skip
  - File: app/api/games/signal-scout/round/[id]/skip/route.ts. Header check :37, suspended check :48.
  - Rate limit: NONE.
  - Writes: completes the round; updates rounds and stats.

### Auth

- GET /auth/callback
  - File: app/auth/callback/route.ts. Public; needs a valid OAuth or email code :47-52. No app rate limit.
  - Writes: the session; the sign-up and sign-in records in after() :100-117 (ensure_account_signup_record and record_account_login, lib/account-tracking/record.ts); preference and analytics cookies.
  - Callers: app/login/login-form.tsx:131, app/my-beacon/account/identity-manager.tsx:85, middleware.ts:14, Supabase email links.
- GET /auth/reset
  - File: app/auth/reset/route.ts. Public; only a token pattern check :44 and a sec-fetch-mode check :35. No rate limit.
  - Writes: no table. Moves the reset token into an httpOnly cookie :45.
  - Caller: the password reset email (scripts/build-auth-email-templates.ts:53).
- POST /auth/signout
  - File: app/auth/signout/route.ts. Same origin check :22. No rate limit.
  - Writes: ends the caller's session :31.
  - Callers: app/my-beacon/page.tsx:216, components/app-shell/app-mobile-nav.tsx:242, components/site-header-controls.tsx:249, components/suspended-notice.tsx:27.

### Leagues

- POST and GET /api/leagues/bulk-sync
  - File: app/api/leagues/bulk-sync/route.ts
  - POST who: header check :49, signed in :57, suspended check :63. Limit: 12 hours per account :84, checked again in enqueue_bulk_league_sync (lib/league-bulk-sync.ts:128).
  - POST writes: league_bulk_sync_requests and league_sync_jobs :141, clears the member's league list cache :125, may backfill the saved Sleeper id :103, wakes the sync worker :167. The worker then writes shared league tables.
  - GET who: signed in :188, suspended check :191. Read only. No limit.
  - Caller: components/league-sync-all.tsx:100 and :140.
- GET /api/on-the-clock/leagues
  - File: app/api/on-the-clock/leagues/route.ts. Header check :96, signed in :112, suspended check :115.
  - Rate limit: 40 per 60s per IP, plus one per 10s per IP and username :162-167.
  - Writes: a GET that can write. With saved=1 it may backfill the caller's saved Sleeper id :186. Calls Sleeper.
  - Caller: lib/on-the-clock/client.ts:172.

## Writes shared or public data (8)

- POST /api/leagues/[league_id]/refresh
  - File: app/api/leagues/[league_id]/refresh/route.ts
  - Who: public, NO sign-in, by design (header comment :9-33). Header check :62, suspended check :68. The league must already be stored :84.
  - Rate limit: 4 per 60s per actor :96, then one per 60s per league :110.
  - Writes: forced sync :135 of leagues, rosters, league_users, league_transactions, league_drafts, league_matchups and the league model caches (lib/league-pulse.ts).
  - Caller: lib/use-league-refresh.ts:36, from components/league-shell/league-rail-sections.tsx:158.
- POST /api/leagues/[league_id]/sync
  - File: app/api/leagues/[league_id]/sync/route.ts
  - Who: public, NO sign-in. Header check :51, suspended check :57.
  - Rate limit: one in flight and a 5s cooldown per actor (lib/league-on-demand-sync.ts:228).
  - Writes: the same league tables. Can import a league the site does not hold yet (lib/league-on-demand-sync.ts:275).
  - Caller: lib/league-sync-queue.tsx:125.
- GET /api/games/would-you-rather/next
  - File: app/api/games/would-you-rather/next/route.ts
  - Who: public, guests allowed. Header check :56, suspended check :59, guest vote cap :91. Limit 60 per 60s :95.
  - Writes: a GET that writes would_you_rather_trades. May add trades to the pool :102 (lib/would-you-rather/pool.ts:376), counts the serve :121 (lib/would-you-rather/round.ts:235), may store a grade (round.ts:367). Sets a guest cookie.
  - Caller: lib/would-you-rather/client.ts:25.
- POST /api/games/would-you-rather/vote
  - File: app/api/games/would-you-rather/vote/route.ts
  - Who: public, guests allowed. Header check :65, suspended check :68, guest cap :105. Limit 30 per 60s :109.
  - Writes: would_you_rather_votes (lib/would-you-rather/vote.ts:49, guests :104). Moves the public tally.
  - Caller: lib/would-you-rather/client.ts:46.
- GET /api/on-the-clock/draft
  - File: app/api/on-the-clock/draft/route.ts
  - Who: header check :51, signed in :60, suspended check :63. Limit 40 per 60s per IP, plus a per-draft lock :81.
  - Writes: a GET that writes on_the_clock_draft_cache and on_the_clock_pick_cache, including deletes of reverted picks (lib/on-the-clock/sleeper-sync.ts:335, :379, :395).
  - Caller: lib/on-the-clock/client.ts:280.
- POST /api/on-the-clock/draft/sync
  - File: app/api/on-the-clock/draft/sync/route.ts
  - Who: header check :64, signed in :89, suspended check :92. Limit 300 per 60s per IP :123, plus a per-draft cooldown.
  - Writes: the same two tables.
  - Caller: lib/on-the-clock/client.ts:332.
- GET /api/on-the-clock/draft/snapshot
  - File: app/api/on-the-clock/draft/snapshot/route.ts
  - Who: header check :60, signed in :69, suspended check :72. IP budget only when no snapshot exists :94-106.
  - Writes: a GET that writes on_the_clock_draft_snapshots and on_the_clock_pick_snapshots (lib/on-the-clock/draft-snapshot.ts:675, :685).
  - Trust problem: the caller's league_name (sanitized, 100 characters) is read :76, passed :116, preferred over Sleeper's own league name (draft-snapshot.ts:251-255) and stored in the shared snapshot row (:627). The member who first saves a draft can therefore choose the league name stored for everyone.
  - Caller: lib/on-the-clock/client.ts:241.
- POST /api/on-the-clock/pulse
  - File: app/api/on-the-clock/pulse/route.ts
  - Who: header check :75, signed in :96, suspended check :99. Limit 120 per 60s per IP :111.
  - Writes: on_the_clock_pulse_cache (lib/on-the-clock/pulse-service.ts:341).
  - Caller: lib/on-the-clock/client.ts:382.

## Read only (53)

### Search and account reads

- GET /api/search. File app/api/search/route.ts. Public, header check :67. NO rate limit (stated as deliberate in the header comment). Caller components/site-search.tsx:131.
- GET /api/signal-check/search. File app/api/signal-check/search/route.ts. Public, header check :115. NO rate limit. Caller app/tools/trade-calculator/asset-autocomplete.tsx:97.
- GET /api/breakdown/search. File app/api/breakdown/search/route.ts. Public, header check :37. NO rate limit. Caller app/tools/who-should-i-start/start-sit-picker.tsx:389.
- GET /api/players/search. File app/api/players/search/route.ts. Header check :36, signed in :44, suspended check :50. No limit. Callers app/my-beacon/rankings/[boardId]/add-player-combobox.tsx:63, components/free-agent-finder-panel.tsx:387.
- GET /api/rankings/import. File app/api/rankings/import/route.ts. Header check :35, signed in :43, suspended check :49. No limit. Caller app/my-beacon/rankings/[boardId]/import-from-rankings.tsx:121.
- GET /api/discord/membership. File app/api/discord/membership/route.ts :20. Answers about the session's own account; guests get false. No limit. May call Discord (lib/discord-membership.ts:76). Caller components/discord-cta.tsx:97.
- GET /api/guide/viewer. File app/api/guide/viewer/route.ts :12. Returns the session's own name and email; nulls for guests. No limit. Caller components/signal-guide/submit-question-form.tsx:51.
- GET /api/guide/[pageKey]. File app/api/guide/[pageKey]/route.ts :19. Public, no check, no limit, CDN cached. Caller components/signal-guide/signal-guide-mount.tsx:96.
- GET /api/orders/[order_id]/files/[deliverable_id]. File app/api/orders/[order_id]/files/[deliverable_id]/route.ts. Signed in :35, then the owner of a published file or an admin :50-52. Every refusal is 404. No limit. Creates a 60 second signed storage link :56. No suspended check. Callers components/commerce/order-sheet.tsx:156, components/admin/deliverable-editor.tsx:269.

### Games

- GET /api/games/long-shot/leaderboards. File app/api/games/long-shot/leaderboards/route.ts. Guard :22, limit 60 per 60s :34. Caller app/games/long-shot/leaderboard-panel.tsx.
- GET /api/games/long-shot/search. File app/api/games/long-shot/search/route.ts. Guard :28, limit 20 per 10s :36. Caller app/games/long-shot/player-combobox.tsx.
- GET /api/games/signal-scout/leaderboards. File app/api/games/signal-scout/leaderboards/route.ts. Header check :48, sign-in only when the setting asks for it :88, limit 1 per second :99. Caller app/games/signal-scout/leaderboard-rail.tsx.
- GET /api/games/signal-scout/me/stats. File app/api/games/signal-scout/me/stats/route.ts. Header check :16, signed in :25, suspended check :28. No limit. NOTHING CALLS IT: only a comment (app/games/signal-scout/signal-scout-client.tsx:76) and its own test.
- GET /api/games/signal-scout/round/[id]. File app/api/games/signal-scout/round/[id]/route.ts. Header check :31, suspended check :42, owner check in the engine :49. No limit. Caller app/games/signal-scout/signal-scout-client.tsx.
- GET /api/games/signal-scout/search. File app/api/games/signal-scout/search/route.ts. Header check :54, suspended check :70, limit 1 per second :89. Caller app/games/signal-scout/guess-combobox.tsx.

### Manager Pulse

- GET /api/manager-pulse/runs/[run_id]. File app/api/manager-pulse/runs/[run_id]/route.ts. Signed in :66, suspended check :72, owner :91, limit :97. Callers components/manager-pulse/use-capture-progress.ts:172, scripts/measure-manager-pulse.ts:539.
- GET /api/manager-pulse/runs/[run_id]/report. File app/api/manager-pulse/runs/[run_id]/report/route.ts. Signed in :70, suspended check :76, owner :95, limit :101. Caller components/manager-pulse/live-manager-report.tsx:163.

### On The Clock

- GET /api/on-the-clock/board. File app/api/on-the-clock/board/route.ts. Header check :45, signed in :54, suspended check :57. NO limit. Caller lib/on-the-clock/client.ts:191.
- GET /api/on-the-clock/player-brief. File app/api/on-the-clock/player-brief/route.ts. Header check :49, signed in :76, suspended check :79. NO limit. Caller lib/on-the-clock/client.ts:215.
- GET /api/on-the-clock/transactions. File app/api/on-the-clock/transactions/route.ts. Header check :78, signed in :89, suspended check :92, IP budget :108. Calls Sleeper. Caller lib/on-the-clock/client.ts:260.

### Feeds and crawler files

All public, no check, no limit, cached. Linked from the brief pages, app/layout.tsx:213, app/robots.ts:119 and lib/sitemap/sections.ts:104.

- GET /brief/relays.xml, app/brief/relays.xml/route.ts
- GET /brief/rss.xml, app/brief/rss.xml/route.ts
- GET /llms.txt, app/llms.txt/route.ts (service role client for membership settings :33)
- GET /llms-full.txt, app/llms-full.txt/route.ts
- GET /sitemap.xml, app/sitemap.xml/route.ts
- GET /sitemaps/core.xml, app/sitemaps/core.xml/route.ts
- GET /sitemaps/articles.xml, app/sitemaps/articles.xml/route.ts
- GET /sitemaps/players.xml, app/sitemaps/players.xml/route.ts

### Share images (25)

All are GET under app/api/og/, file route.tsx in the folder named. All are public with no auth check. Most read through the service role client. No table writes found apart from limiter rows. Only breakdown, faab and start-sit are rate limited (20 per 60s per actor each); the other 22 have no limit and rely on CDN caching. League cards can be read by anyone who has the league id, although several matching pages need sign-in; comments in lib/league-reader.ts say previews are public on purpose.

- blueprint/[league_id]/[roster_id]. Behind the paywall only the overall grade shows unless a signed token passes (card.tsx:99, :139 in the same folder). Caller app/leagues/[league_id]/game-plan/page.tsx:169.
- blueprint/[league_id]/[roster_id]/share. Same rule. Callers app/leagues/[league_id]/game-plan/page.tsx:594, lib/membership/share-picture-token.ts:89.
- breakdown/[a]/[b]. Limit :97. NOTHING IN THE REPO LINKS TO IT: only comments, middleware and tests. Old shared links may still request it.
- brief/[slug]. Published articles only :62. Callers app/brief/[slug]/page.tsx:46, lib/beacon-brief/worker.ts:905.
- decisions/[league_id]. Caller the league decisions page :122.
- faab. Limit :114. Caller components/faab/bid-view.ts:222.
- guide/[slug]. Caller the guide pages.
- join. Caller app/join/page.tsx:49.
- leaderboards/[league_id]. Caller the league leaderboards page :105. Fills a 10 minute data cache.
- leaderboards/[league_id]/[board]. Caller lib/league-leaderboards/board-share.ts:127. Same cache.
- league/[league_id]. Caller app/leagues/[league_id]/page.tsx:139 and other league pages.
- manager-pulse/[handle]. Prints a handle only when a stored report exists. Caller app/tools/manager-pulse/[handle]/page.tsx:93.
- matchup/[league_id]/[week]/[roster_id]. Caller the matchup page :243.
- matchup/[league_id]/[week]/[roster_id]/share. Caller the matchup page :686.
- page/[key]. Callers lib/page-og.ts:36, app/layout.tsx:114.
- player/[slug]. Caller app/players/[slug]/page.tsx:182.
- power-pulse/[league_id]. Caller the power pulse page :91.
- rankings/[format]. Caller the rankings format page :86.
- relay/[slug]. Caller app/brief/relay/[slug]/page.tsx:58.
- signal-check/[shareId]. Public shares only :41. Caller app/tools/trade-calculator/v/[shareId]/page.tsx:50.
- start-sit. Limit :222. Callers app/tools/who-should-i-start/page-helpers.ts:208, start-sit-board.tsx:116.
- team/[league_id]/[roster_id]. Callers the team page :116, components/team-card.tsx:198.
- trade/[transaction_id]. Computes a trade grade on each uncached request, with no limit. Callers components/signal-check-trade-card.tsx:92, components/transaction-row.tsx:78.
- waiver-wire/[week]. Caller app/waiver-wire/[week]/page.tsx:171.
- war/[league_id]. Caller the positional WAR page :87.

## Handlers that write or send with no sign-in requirement

- /api/beam/ask, /api/beam/learn, /api/client-errors, /api/guide/submit
- /api/donate/checkout (Stripe session)
- /api/leagues/[league_id]/refresh and /sync
- /api/games/signal-scout/round, guess, hint and skip
- /api/games/would-you-rather/next and vote
- /auth/reset (cookie only), /auth/callback (needs a valid code), /auth/signout (own session)
- The two Stripe webhooks need a valid signature. The two brief-desk routes need a bearer token.

Every one has a header, origin, signature, token or code check except /auth/reset, which has only a token pattern and a sec-fetch-mode check. Of the unsigned-in game, form, league and checkout routes, only signal-scout skip has no rate limit.

## GET handlers that write

- /api/brief-desk/bundle, /api/games/long-shot/state, /api/games/would-you-rather/next, /api/on-the-clock/draft, /api/on-the-clock/draft/snapshot, /api/on-the-clock/leagues, /auth/callback, /auth/reset (cookie)

## Handlers nothing in the repo calls

- GET /api/games/signal-scout/me/stats: no caller.
- GET /api/og/breakdown/[a]/[b]: no link; old shared links possible.
- Called from outside by design: donate/webhook, orders/webhook, brief-desk/bundle, brief-desk/drafts, auth/reset.

## Cron routes (31, paths only)

Each is app/api/cron/NAME/route.ts:

- beacon-brief
- beacon-brief-worker
- beacon-reference-drift
- beacon-reference-rebuild
- build-beacon-projections
- community-rankings
- cron-health
- faab-priors
- league-maintenance
- league-relay
- league-sync-worker
- league-view-alerts
- long-shot-generate
- long-shot-history
- long-shot-settle
- market-signals
- order-maintenance
- ranking-guest-cleanup
- rebuild-draft-value
- recalculate-beacon
- recalculate-derived
- sync-dynastyprocess
- sync-fantasycalc
- sync-ktc
- sync-nfl-odds
- sync-nfl-weather
- sync-sleeper-market
- sync-sleeper-players
- sync-sleeper-stats
- sync-weekly-projections
- would-you-rather-discord

## Not verified

- Whether production settings, row level security or Vercel firewall rules change any of this. Only code was read.
- Real rate limit numbers for the two beam routes, which come from the database.
- Callers outside the repo, such as old links.
- "No caller" rests on text search; a URL assembled from parts could be missed.
