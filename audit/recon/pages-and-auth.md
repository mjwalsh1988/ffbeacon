# Page routes and auth model

Phase 0 recon, 2026-12-24. Read from code only; nothing was run and no query was made. Render modes are what the code states, not what a build reported.

Total pages: 166 page.tsx files.

Access levels:
- Public: 68
- Logged-in only: 25
- Plus member only once the paywall is on: 1 (Game Plan; needs a login today)
- Admin only: 72 (71 under /admin, plus /brief/preview/[id])

Abbreviations: FD = `export const dynamic = "force-dynamic"`. ISR n = `export const revalidate = n`. "None stated" = no render export in the file.

## 0. Warnings for later audit phases

- Opening pages can write to production, even as a plain GET:
  - A league page can sync the league from Sleeper and save it (getSyncedLeague, for example app/leagues/[league_id]/review/page.tsx:129), and claims rate limit counters (lib/league-view-gate.ts:104).
  - An owner's order page can reconcile an unpaid card order with Stripe (app/my-beacon/orders/[order_id]/page.tsx:55).
  - /donate/thanks with a well-formed session id claims a rate limit slot and calls Stripe (app/donate/thanks/page.tsx:81-88).
- League pages have shared budgets per 5 minutes: signed out, 20 per address, 30 per league, 50 for the whole site; signed in, 150 per account and 900 for all accounts (lib/league-view-gate.ts:70-80). A signed-out crawl of 50 league pages would shut out real signed-out readers.
- The root layout reads the edition cookie on every request (app/layout.tsx:182 and :161, lib/edition-server.ts:11). See section 7, item 1.

## 1. Page inventory

### 1A. Marketing, legal and contact (8, all public)

- / : app/page.tsx. FD (:112). Marketing home. When the memberHome switch is on, a signed-in reader gets the cockpit home at the same URL (:262-278).
- /about : app/about/page.tsx. None stated; uses the session client (:87). Who builds the site and why.
- /author/michael : app/author/michael/page.tsx. None stated. Founder biography page.
- /contact : app/contact/page.tsx. ISR 3600 (:48). Contact routes and what to include.
- /editorial-policy : app/editorial-policy/page.tsx. None stated. How content is written and corrected.
- /privacy : app/privacy/page.tsx. ISR 3600 (:15). Privacy policy.
- /terms : app/terms/page.tsx. ISR 3600 (:19). Terms of service.
- /join : app/join/page.tsx. None stated, noindex. Sends the browser to the Discord invite by meta refresh and script.

### 1B. Guides (14, all public)

- /guides : app/guides/page.tsx. None stated. Index of all guides.
- /guides/chopped-league-strategy : FD (:173). Chopped and guillotine league strategy.
- /guides/dynasty-rookie-draft : none stated; reads searchParams and session (:277-278). Rookie pick values and draft advice.
- /guides/dynasty-strategy : FD (:145). When to contend or rebuild.
- /guides/faab-settings-by-platform : FD (:103). Waiver settings on each platform.
- /guides/faab-strategy : FD (:137). How much to bid on waivers.
- /guides/fantasy-football-draft-guide : FD (:104). Drafting from start to finish.
- /guides/fantasy-football-playoffs : FD (:150). Preparing for the fantasy playoffs.
- /guides/fantasy-football-terms : none stated. Searchable glossary of fantasy terms.
- /guides/fantasy-football-trade-guide : FD (:126). How to judge a trade.
- /guides/how-ff-beacon-works : FD (:116). How the site calculates its numbers.
- /guides/idp-fantasy-football : FD (:96). Playing with individual defenders.
- /guides/positional-war-explained : FD (:124). Positional WAR for beginners.
- /guides/superflex-strategy : FD (:141). Quarterback strategy in superflex leagues.

Each file is app/guides/<slug>/page.tsx.

### 1C. Rankings and players (5, all public)

- /rankings : app/rankings/page.tsx. FD (:69). Hub of format boards. Can redirect to the reader's saved format board (:107).
- /rankings/[format] : app/rankings/(board)/[format]/page.tsx. FD (:31), and also generateStaticParams (:64). Player values for one format. Unknown format is a 404 in the layout (:27).
- /rankings/community : app/rankings/community/page.tsx. FD (:52). Community consensus board; format from ?format=, position from ?pos=.
- /rankings/idp : app/rankings/idp/page.tsx. ISR 3600 (:35). Defenders ranked by projected points.
- /players/[slug] : app/players/[slug]/page.tsx. FD (:36). Player profile: value, projections, stats, trades, news.

### 1D. Season Pulse and Waiver Wire (7, all public)

- /season : app/season/page.tsx. FD (:76). Overview of the current fantasy season.
- /season/[week] : app/season/[week]/page.tsx. FD (:60). One week's report. 404 for a week not publishable (:130-133).
- /season/leaders : app/season/leaders/page.tsx. FD (:39). Top fantasy players by position.
- /season/stats : app/season/stats/page.tsx. FD (:47). Season stat leaders.
- /season/weather : app/season/weather/page.tsx. FD (:57). Forecasts for this week's games.
- /waiver-wire : app/waiver-wire/page.tsx. FD (:121). Best pickups and FAAB bids hub.
- /waiver-wire/[week] : app/waiver-wire/[week]/page.tsx. FD (:95). One week's waiver board. 404 when not publishable (:251-261).

### 1E. Tools (13: 12 public, 1 logged-in only)

- /tools : app/tools/page.tsx. None stated; makes a Discord membership check (:51). Public. Index of all tools.
- /tools/custom-rankings : FD (:46). Public, guests included. Build your own rankings board (Beacon Ranker).
- /tools/faab : FD (:44). Public. FAAB bid calculator.
- /tools/faab/guillotine : FD (:50). Public. FAAB calculator opened in chopped mode.
- /tools/free-agent-finder : FD (:81). Public page; signed out gets a sign-in card and a sample (:59). Free agents across your leagues.
- /tools/league-pulse : FD (:69). Public. Sleeper username lookup listing leagues.
- /tools/manager-pulse : FD (:40). Public; signed out gets a sales view, signed in gets the search form (:82). Manager scouting entry page.
- /tools/manager-pulse/[handle] : FD (:69). LOGGED-IN ONLY: redirect to /login (:131). One manager's scouting report.
- /tools/on-the-clock : FD (:50). Public page; the draft room itself needs an account (:54, :95). Live Sleeper draft helper.
- /tools/trade-calculator : FD (:31). Public. Signal Check trade grader.
- /tools/trade-calculator/review : FD (:18). Public shell; signed out sees a sign-in panel (:92). Needs ?trade=<share uuid> or 404 (:42). Trade Review order form.
- /tools/trade-calculator/v/[shareId] : FD (:18). Public, noindex. One shared trade grade.
- /tools/who-should-i-start : FD (:126). Public. Start or sit comparison.

Each file is app/tools/<path>/page.tsx.

### 1F. League views (15: 4 public, 10 logged-in only, 1 Plus)

All are FD and noindex. Files are app/leagues/[league_id]/<path>/page.tsx.

How access is enforced: each page body starts with refuseLeagueView (components/league-view-refused.tsx:108). When the page passes a `locked` entry from lib/league-locked-pages.ts and the reader has no verified claims, a sign-in notice renders in place of the page (:118). This is a notice, not a redirect. "Logged in" means any account, not membership in that league. The budget check follows (:132). A suspended account is refused on every league page (:37). The layout answers 404 for a league known to be missing (app/leagues/[league_id]/layout.tsx:42).

Public:
- /leagues/[league_id] : gate :196. League overview, standings, activity.
- /leagues/[league_id]/teams/[roster_id] : gate :147. One team's roster.
- /leagues/[league_id]/transactions : gate :142. League trades, waivers and moves.
- /leagues/[league_id]/review : gate :124. Personal Team Review sales and order page; ordering needs sign-in.

Logged-in only:
- /leagues/[league_id]/decisions : lock :156-158. How well managers played their rosters.
- /leagues/[league_id]/draft : lock :138-140. 404 unless the draftTab switch is on (:136). League draft room and grades.
- /leagues/[league_id]/leaderboards : lock :132-134. Top scorers and best weeks.
- /leagues/[league_id]/lineups : lock :186-188. Best lineup per team, with projections.
- /leagues/[league_id]/matchups : lock :151-153. Every week's matchups, schedule strength, luck.
- /leagues/[league_id]/matchups/[week]/[roster_id] : lock :289-291. One matchup, both lineups, win probability.
- /leagues/[league_id]/positional-war : lock :129-131. Position scarcity and upgrade worth.
- /leagues/[league_id]/power-pulse : lock :125-127. Projected standings and playoff odds.
- /leagues/[league_id]/trade-ideas : lock :289-291. Suggested trades and a trade builder.
- /leagues/[league_id]/waivers : lock :128-130. 404 unless the leagueJobs switch is on (:126). League free agents and FAAB bids.

Plus member only when the paywall is on:
- /leagues/[league_id]/game-plan : login lock :204-206, member check canOpenGamePlan :306. One-team report card and moves. Before the paywall date any signed-in reader opens every team.

### 1G. Games (4, all public)

- /games : app/games/page.tsx. None stated. Index of free games.
- /games/long-shot : FD (:38). Daily puzzle game. Suspended accounts get a panel (:76).
- /games/signal-scout : FD (:53). Guess the hidden player, with leaderboards. Suspended panel (:239).
- /games/would-you-rather : FD (:60). Vote on trade choices. Suspended branch (:96).

### 1H. The Beacon Brief (9: 8 public, 1 admin)

- /brief : app/brief/(feed)/(index)/page.tsx. None stated; dynamic by searchParams and session client (:81-83). News feed with search.
- /brief/category/[slug] : app/brief/(feed)/category/[slug]/page.tsx. None stated; dynamic the same way (:57-62). 404 in layout :23. News by category.
- /brief/player/[slug] : app/brief/(feed)/player/[slug]/page.tsx. Same (:58-63). 404 in layout :23. News about one player.
- /brief/tag/[tag] : app/brief/(feed)/tag/[tag]/page.tsx. Same (:55-61). News by tag.
- /brief/team/[abbr] : app/brief/(feed)/team/[abbr]/page.tsx. Same (:62-69). 404 in layout :24-26. News about one NFL team.
- /brief/[slug] : app/brief/[slug]/page.tsx. ISR 300 (:68) with generateStaticParams (:75). One edition or article. Old slugs move to their Relay (:312).
- /brief/editions : app/brief/editions/page.tsx. ISR 300 (:37). All published editions by week.
- /brief/relay/[slug] : app/brief/relay/[slug]/page.tsx. None stated; uses the session client (:71). Noindex. One short news report.
- /brief/preview/[id] : app/brief/preview/[id]/page.tsx. FD (:24). ADMIN ONLY by requireAdmin (:43), with a local development exception (section 7, item 2). Any edition in any status.

### 1I. My Beacon and account entry (15: 2 public, 13 logged-in only)

Public:
- /login : app/login/page.tsx. None stated; reads searchParams in the client form. Sign in, register, ask for a reset.
- /reset-password : app/reset-password/page.tsx. None stated; reads cookies (:24). Noindex, no-referrer. Choose a new password. The form works only with the reset cookie.

Logged-in only. The guard is app/my-beacon/layout.tsx:64-65 (getUser, then redirect to /login?next=/my-beacon). FD for the whole space from the layout (:52). Any extra check in the page is named.
- /my-beacon : app/my-beacon/page.tsx. Signed-in dashboard.
- /my-beacon/account : app/my-beacon/account/page.tsx. Email, password, linked sign-ins.
- /my-beacon/bookmarks : app/my-beacon/bookmarks/page.tsx. Saved pages.
- /my-beacon/draft-tracker : own redirect :40. List of tracked drafts.
- /my-beacon/draft-tracker/new : own redirect :37. Set up a manual draft.
- /my-beacon/draft-tracker/[trackerId] : own redirect :51; not found :56. One manual draft board.
- /my-beacon/membership : own redirect :79. Plus plan, dates and payments.
- /my-beacon/orders : open to suspended accounts. Order history.
- /my-beacon/orders/[order_id] : open to suspended accounts. Owner scoped read, else 404 (:47-48). One order, its payment and files.
- /my-beacon/profile : name and site defaults.
- /my-beacon/rankings : the reader's ranking boards.
- /my-beacon/rankings/[boardId] : owner scoped by RLS, else 404 (:50-60). Edit one board.
- /my-beacon/sleeper-leagues : saved Sleeper username and leagues.

### 1J. Beacon Plus and donate (5: 4 public, 1 logged-in only)

- /plus : app/plus/page.tsx. None stated. Public. Beacon Plus sales page.
- /plus/example : app/plus/example/page.tsx. None stated. Public. Made-up example Game Plan.
- /plus/checkout : app/plus/checkout/page.tsx. FD (:19). LOGGED-IN ONLY: redirect :72. Pick a plan and pay.
- /donate : app/donate/page.tsx. None stated. Public. Donation form to Stripe Checkout.
- /donate/thanks : app/donate/thanks/page.tsx. FD (:32). Public, noindex. Donation result as Stripe reports it.

Order pages for customers are under My Beacon. The two review order forms are under Tools and League views.

### 1K. Admin (71, all admin only)

Two checks on every page: app/admin/layout.tsx:25, and requireAdmin in the page body at the line given. All 71 have the page check. All are dynamic: the layout is FD (:16), and every page also states it except /admin and /admin/crons, which inherit it. Noindex from the layout (:11).

Files are app/admin/<path>/page.tsx.

Overview and site (9):
- /admin : :56. Admin overview.
- /admin/crons : :36. Log of scheduled job runs.
- /admin/site-layout : :24. Menu order, homepage cards, cockpit switches.
- /admin/projections : :29. Accuracy of each projection source.
- /admin/system : :39. System settings index.
- /admin/system/accounts : :59. Accounts, sign-up signals, suspension.
- /admin/system/league-health : :35. League sync health.
- /admin/system/league-view-alerts : :14. League page budget alert settings.
- /admin/system/webhooks : :13. Discord webhook settings.

Values, rankings and sources (10):
- /admin/beacon : :14. Section index.
- /admin/beacon/bands : :12. Position value ranges.
- /admin/beacon/calibration : :61. Calibration against reference values.
- /admin/beacon/manual : :17. Manual value nudges.
- /admin/beacon/rankings : :33. Rankings and values table.
- /admin/beacon/runs : :20. Recompute run history.
- /admin/beacon/settings : :23. Value engine settings.
- /admin/beacon/sources : :13. Turn value sources on or off, set default.
- /admin/beacon/weights : :12. Weight of each signal.
- /admin/market-signals : :29. Value bands and nightly runs.

Beacon Desk, older URLs (8):
- /admin/beacon-brief : :37. Pipeline health.
- /admin/beacon-brief/articles : :24. Article list.
- /admin/beacon-brief/categories : :14. Category editor.
- /admin/beacon-brief/filtered : :86. Posts the filter held back.
- /admin/beacon-brief/logs : :36. Event log with AI calls.
- /admin/beacon-brief/moderation : :64. Moderation queue.
- /admin/beacon-brief/settings : :70. Curation toggles and prompts.
- /admin/beacon-brief/sources : :14. Accounts the job watches.

Beacon Desk, newer URLs (5):
- /admin/brief-desk : :41. Desk overview.
- /admin/brief-desk/editions : :25. Edition list.
- /admin/brief-desk/editions/[id] : :40. Review one edition.
- /admin/brief-desk/relays : :52. Relay management.
- /admin/brief-desk/settings : :19. Desk settings and instructions.

Ask BEAM (4):
- /admin/beam : :20. Assistant settings.
- /admin/beam/aliases : :19. Player nicknames.
- /admin/beam/gaps : :41. Unanswered questions.
- /admin/beam/requests : :21. Learning requests.

Manager Pulse (5):
- /admin/manager-pulse : :13. Limits and sample floors.
- /admin/manager-pulse/cache : :104. Stored reports, with clearing.
- /admin/manager-pulse/observations : :69. Draft clock measurements.
- /admin/manager-pulse/queue : :205. Work queue.
- /admin/manager-pulse/runs : :218. Recent lookups.

Commerce and membership (10):
- /admin/orders : :54. Order list.
- /admin/orders/[order_id] : :120. One order.
- /admin/orders/coupons : :32. Coupons.
- /admin/orders/new : :13. Create an order.
- /admin/orders/products : :13. Products and prices.
- /admin/orders/settings : :13. Store settings.
- /admin/membership : :36. Plus members.
- /admin/membership/[user_id] : :88. One member.
- /admin/membership/analytics : :71. Membership figures.
- /admin/membership/settings : :20. Paywall switch, start date, prices.

Tool models and settings (10):
- /admin/beacon-ranker : :12. Rankings builder settings.
- /admin/draft-value : :59. Beacon Steals model settings.
- /admin/faab : :55. FAAB calculator settings.
- /admin/league-blueprint : :12. Game Plan grading settings.
- /admin/league-relay : :23. League posts to Discord.
- /admin/on-the-clock : :13. Draft helper settings.
- /admin/power-pulse : :12. Season forecast settings.
- /admin/signal-check : :21. Trade grading settings.
- /admin/signal-check/regression : :11. Trade grading regression checks.
- /admin/signal-check/rules : :11. Trade grading rules.

Signal Guide (3):
- /admin/signal-guide : :17. Per-page help list.
- /admin/signal-guide/[pageKey] : :73. Edit one page's help.
- /admin/signal-guide/submissions : :22. Reader questions to review.

Games (7):
- /admin/long-shot : :45. Daily puzzles and settings.
- /admin/signal-scout : :44. Game overview.
- /admin/signal-scout/integrity : :114. Cheating and data checks.
- /admin/signal-scout/players : :211. Player pool.
- /admin/signal-scout/settings : :14. Game settings.
- /admin/signal-scout/users : :75. Player accounts in the game.
- /admin/would-you-rather : :36. Voting game and Discord poll.

## 2. Layouts, route groups and special files

Layouts (9):
- app/layout.tsx : root. Fonts, edition, header, footer, navigation.
- app/admin/layout.tsx : admin guard, noindex.
- app/admin/membership/layout.tsx : sub navigation only.
- app/brief/(feed)/category/[slug]/layout.tsx, app/brief/(feed)/player/[slug]/layout.tsx, app/brief/(feed)/team/[abbr]/layout.tsx : real 404 ahead of the loading file.
- app/leagues/[league_id]/layout.tsx : real 404 for a missing league.
- app/my-beacon/layout.tsx : login guard, suspension, account rail.
- app/rankings/(board)/[format]/layout.tsx : real 404 for an unknown format.

Route groups (3): app/brief/(feed), app/brief/(feed)/(index), app/rankings/(board).

Loading files (22):
- app/admin/orders
- app/brief/(feed): (index), category/[slug], player/[slug], tag/[tag], team/[abbr]
- app/games: long-shot, signal-scout, would-you-rather
- app/leagues/[league_id] and app/leagues/[league_id]/review
- app/my-beacon/orders and app/my-beacon/orders/[order_id]
- app/rankings/(board)/[format]
- app/tools: custom-rankings, faab, free-agent-finder, league-pulse, manager-pulse, manager-pulse/[handle], on-the-clock, who-should-i-start

Error files (5): app/error.tsx, app/global-error.tsx, and one each for app/games/long-shot, signal-scout and would-you-rather.

Not-found files (3): app/not-found.tsx, app/leagues/not-found.tsx, app/leagues/[league_id]/not-found.tsx.

Metadata and feed routes:
- app/manifest.ts, app/robots.ts
- app/sitemap.xml/route.ts, app/sitemaps/core.xml, articles.xml and players.xml
- app/llms.txt/route.ts, app/llms-full.txt/route.ts
- app/brief/rss.xml/route.ts, app/brief/relays.xml/route.ts
- No opengraph-image, twitter-image or icon files. Share images are 25 routes under app/api/og. Icons are in public/img.

Page redirects in next.config.ts (:124-520): /leagues/x/blueprint to game-plan, /leagues/x/trade-finder to trade-ideas, /leagues/x/schedules to matchups, /leagues/x/activity to the overview, /tools/league-sync to league-pulse, /tools/signal-check to trade-calculator, /tools/beacon-breakdown to who-should-i-start, /dashboard to /my-beacon/sleeper-leagues, /my-beacon/signal and /my-beacon/beacon-profile to /my-beacon, /games/signal-scout/leaderboards to the game, and many retired Brief slugs.

## 3. Auth model

### Sessions
- Supabase Auth with @supabase/ssr, held in cookies.
- lib/supabase/server.ts: createClient is the session client, one per request (:31). createCachedReadClient is anonymous with no cookies (:65). createAdminClient is service role and bypasses RLS (:87).
- Two ways to identify a reader:
  - auth.getUser(), checked with the auth server. Used by requireAdmin, the My Beacon layout and checkout.
  - auth.getClaims(), signature checked locally. Used by leagueReaderId (lib/league-reader.ts:26), so by the league locks and the suspension check. A revoked but unexpired token would still pass this one.

### middleware.ts
- Does no authorization. No route is protected by middleware.
- Any matched URL carrying ?code= goes to /auth/callback (:12-20).
- /rankings?format=X and /rankings/Y?format=X get a 308 to /rankings/X (:25, lib/rankings-format-redirect.ts).
- Otherwise it refreshes the session with getClaims (lib/supabase/middleware.ts:51).
- Skipped: both Stripe webhooks, /api/cron, /api/client-errors, /api/og except breakdown, sitemaps, the RSS feed, the llms files, Next static files and image extensions (:72).

### Sign-in methods
- OAuth: Google and Discord (app/login/login-form.tsx:133-144). The same two can be linked in My Beacon (app/my-beacon/account/identity-manager.tsx:32-109).
- Email and password: signInWithPassword (:263), signUp (:283).
- Email link: signInWithOtp (:179). Creates the account on first use.

### Auth routes
- GET /auth/callback (app/auth/callback/route.ts): trades the code for a session (:52). Lands on ?next=, then the ff_oauth_return cookie, then /. The path goes through safeRedirectPath (:62). Failures go to /login?error=<fixed code> (:57). Copies the saved source and format into cookies and records the sign-in.
- GET /auth/reset (app/auth/reset/route.ts): moves the emailed token into an httpOnly cookie scoped to /reset-password, then 303 there. Does not spend the token. Only a page navigation gets the cookie (:35).
- /reset-password: the form's server action spends the token with verifyOtp (app/reset-password/actions.ts:91), which signs the reader in, then saves the password. Token cookie lasts 1 hour; retry marker 15 minutes (lib/password-reset.ts:42-45).
- POST /auth/signout (app/auth/signout/route.ts): same-origin only (:22). Returns to the page signed out from when it is public, otherwise home (lib/auth/sign-out-landing.ts).

### Admin
- user_preferences.is_admin, read by requireAdmin and getIsAdmin (lib/admin-auth.ts:24, :47).
- Signed out goes to /login?next=...; signed in without the flag goes to /my-beacon.
- Migration 0133 removes the column grant from anon and authenticated and adds a trigger, so a user cannot set it. Confirm on the live database in a later phase.
- The navigation tree is cut on the server, so admin links are not sent to other readers (lib/nav-tree.ts:545).

### Beacon Plus membership
- getMembershipAccess (lib/membership/access.ts:135). A member has an active paid period, a renewal payment under way, or is in the grace days after a declined card.
- A failed read denies access and sets checkFailed, so the page does not sell to someone who may have paid.
- One premium feature exists: "game-plan" (lib/membership/features.ts:22). It is gated only when its switch is on AND the program start date has come (:36). The code default is 2027-02-01 (lib/membership/default-settings.ts:47). The live value is in the database and was not checked.
- With the paywall on, a member opens only their own team's Game Plan; an admin opens every team (lib/membership/game-plan-reader.ts:41).

### Suspended accounts
- An admin sets this at /admin/system/accounts. The ids are held in server memory and refreshed about every minute (lib/account-tracking/suspension.ts:37). It fails open by design.
- Refused: league pages, My Beacon, games, League Pulse, Manager Pulse reports, checkout. Still open: public reading pages and the account's own orders.
- My Beacon pages each call suspendedPage(); the layout only drops the account data.

### Guests
- Beacon Ranker gives a signed-out visitor a guest cookie (lib/ranking-boards/guest.ts:46), so guest boards exist.

## 4. Theming and display preferences

### Edition (night or day)
- Cookie ffb-edition, one year. Only the exact value "day" gives day; anything else is night (lib/edition.ts:25).
- The server writes data-edition on the html element (app/layout.tsx:189). All color tokens follow it.
- Switched by EditionSwitch in the header (components/site-header-controls.tsx:215) and the phone menu (components/app-shell/app-mobile-nav.tsx:240). No request is made; the change is announced in a live region.
- Not saved to the account. The device's light or dark setting is ignored. Share images and emails are always night.
- To audit day without the switch: set the cookie ffb-edition=day.

### Value source and league format
- Order for both: URL (?source=, ?format=), saved preference, cookie (ffbeacon.source, ffbeacon.format), default (lib/preferences.ts:70, :101).
- Default source is the source_registry.is_default row. Default format is redraft-ppr-std (lib/site.ts:781).
- Switched in the header preferences popover (components/preferences-menu.tsx) and the phone menu. Saved by app/actions/preferences.ts, which writes the cookie, and the account row when signed in.
- League pages use the league's own format and ignore the global one. Game Plan and the team review always price on FF Beacon values.

### Other state that changes many pages
- Bookmark bar: account setting bookmarks_bar_enabled, plus open or minimized in the browser.
- Admin site layout: menu order, tool order, homepage cards.
- Five cockpit switches, all off by default in code (lib/site-layout/default-settings.ts:303): memberHome, leagueJobs, draftTab, oneBuilder, attentionList. Live values were not checked. They change the home page, league navigation, and whether /draft and /waivers exist.

## 5. Dynamic parameters

Known from code:
- [format] : redraft-ppr-std, redraft-half-std, redraft-std-std, redraft-ppr-sflex, redraft-ppr-tep, redraft-ppr-tep-sflex, dynasty-ppr-std, dynasty-ppr-sflex, dynasty-ppr-tep, dynasty-ppr-tep-sflex, bestball-dynasty-ppr-sflex. From migrations 0001, 0035 and 0158. A code comment says 13 are active; the other two were not looked up.
- [week] in /season : week-4 style only, 1 or 2 digits, no leading zero (lib/season-pulse/weeks.ts:21). Must be publishable against the current week.
- [week] in /waiver-wire : week-4, and the parser also accepts a bare 4 (lib/waiver-wire/weeks.ts:44).
- [week] in matchups : a plain number from 1 up to MAX_MATCHUP_WEEK, for example 4.
- [abbr] : 2 to 4 letters, an NFL team code, for example BUF.
- [pageKey] : home, rankings, tools, league-pulse, faab (seeded in migration 0078).
- [slug] in /brief/relay : laremy-tunsil-torn-triceps-commanders. next.config.ts:501 redirects to it as a published Relay.
- Guide pages are fixed folders, not parameters.

Needs data:
- [league_id] : Sleeper league id, digits only, up to 20 on most pages.
- [roster_id] : small whole number, usually from 1. Needs the league to confirm.
- [handle] : a Sleeper username, up to 32 characters.
- [slug] in /players and /brief/player : player slug.
- [slug] in /brief : edition slug. /brief/category : category slug; no seed was found in the migrations. [tag] : article tag.
- [shareId] : uuid of a saved trade.
- [trackerId], [boardId], [order_id], [user_id], [id] in brief-desk editions and brief preview : uuids, some private to one account.

## 6. Feature areas

- Marketing, legal and contact: 8
- Guides: 14
- Rankings and players: 5
- Season Pulse and Waiver Wire: 7
- Tools: 13
- League views: 15
- Games: 4
- The Beacon Brief: 9
- My Beacon and account entry: 15
- Beacon Plus and donate: 5
- Admin: 71
- Total: 166

Admin is large enough to split: values and sources (10), Beacon Desk (13), commerce and membership (10), tools, BEAM, Manager Pulse and guide (22), games (7), overview and system (9).

## 7. Things worth a closer look

1. Stated ISR may not be happening. The root layout awaits cookies() for the edition (app/layout.tsx:182) and generateViewport does too (:161). In Next 15 that normally makes every route under it dynamic, so revalidate on /brief/[slug], /brief/editions, /contact, /privacy, /terms and /rankings/idp may have no effect. The comment at app/brief/[slug]/page.tsx:55-66 says articles are served from the edge cache. Not verified: needs a build output or live response headers.
2. /brief/preview/[id] skips the admin check when NODE_ENV is development and the host is localhost (app/brief/preview/[id]/page.tsx:43). Deliberate and documented there. The local copy reads the production database, so any unpublished edition opens locally with no login, given its id.
3. The My Beacon layout always sends a signed-out reader to /login?next=/my-beacon (app/my-beacon/layout.tsx:65), so a link to bookmarks, account, profile, rankings or an order can lose its destination. Draft Tracker and Membership pages carry their own deep-link redirect, but the layout redirect may win.
4. Bookmarks, account, profile, rankings, sleeper-leagues and orders have no redirect of their own and rely on the layout, plus owner scoping. Admin repeats its check in every page for exactly this reason (lib/admin-auth.ts:43). No leak was seen.
5. requireAdmin does not check suspension (lib/admin-auth.ts:47), so a suspended admin account keeps /admin.
6. The league draft and waivers pages exist but are 404 while their switches are off (draft/page.tsx:136, waivers/page.tsx:126).
7. /brief/relays.xml is not in the middleware exclusions while /brief/rss.xml is (middleware.ts:72). Small cost only.
8. /waiver-wire/4 parses as well as /waiver-wire/week-4, which may be a duplicate URL. Not checked whether the page redirects.

No admin page is missing its guard. No accidental orphan was found in a targeted link search, which was not a full crawl. Unlinked on purpose: /brief/preview/[id] and /donate/thanks (Stripe returns there).
