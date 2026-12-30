Third review R5-OG-LIMITS (second review fixes and the three shared files)

Verdict: pass for the fixes. Findings 1 to 5 of the second review are fixed and no caller
of the shared files regressed. 0 high, 1 medium, 3 low. The medium one is older code in
two sibling routes, not something this change caused, but the new rule comment in
lib/og/picture-request.ts now says it cannot happen.

Findings

1. MEDIUM (older code, not a regression). The league and matchup pictures still store a
   failed read.
   - app/api/og/league/[league_id]/route.tsx:62-67 drops the league read error and answers
     404 "not found", kept 300 seconds at the edge.
   - Same file, lines 77-90, drops the errors of the power rankings, rosters and league
     users reads. The result is a 200 kept for 3600 seconds, then served stale for up to
     86400 more (CACHE, line 16).
   - app/api/og/matchup/[league_id]/[week]/[roster_id]/route.tsx:102-110 and its
     share/route.tsx:182-192 drop the league read error and answer 404 "That league is not
     on FF Beacon yet". Both are kept 60 seconds.
   Case: league_users times out once while the league picture is drawn. The top three teams
   are drawn with the unnamed-team label in place of their names, for an hour or more. The
   overview's image button (app/leagues/[league_id]/page.tsx:435) gets a 200, so it copies
   that picture. If league_power_rankings_cache fails, the ranking is missing instead.
   lib/og/picture-request.ts:7 says "A failed read is never stored" and names "the picture
   routes", and both routes import that file.
   Fix: in the league route, check the error of all four reads and answer 503 with
   no-store, and await getActiveFormatsStrict and getAvailableSourcesStrict before
   resolveLeagueContext, as the Game Plan card does. In the two matchup routes, answer 503
   with no-store on the league read error. The team route already does this
   (route.tsx:142-164, 788) and is the pattern to copy. Add the three to CASES in
   lib/og/picture-failed-read.test.ts.

2. LOW. The player fallback card is not true for a defender.
   app/api/og/player/[slug]/route.tsx:231-244. It says "stats and value trends" and
   "Player pages on FF Beacon have rankings, weekly game logs and market value." A defender
   page has no market value and no value trend (app/players/[slug]/page.tsx:83-87;
   components/player-profile/defender-tabs.tsx:115 prints "No market value").
   Case: the read for a linebacker's page fails, and the link preview promises a market
   value that page does not have. The route cannot know the position at that point.
   Fix: headline "Fantasy stats," / "game logs and news", subhead "Player pages on FF
   Beacon have fantasy stats, weekly game logs and news." All of that holds for both kinds.

3. LOW (older code). A failed week check can store the season's leaders under a week.
   lib/league-leaderboards/load.ts:203: isWeekSettled answers true on a failed count.
   Case: ?week=20 is requested before week 20 is final and that one count fails. The
   builder falls back to the whole season, and the picture is kept ten minutes at the edge,
   with the view stored ten minutes under week 20. It takes a failed count and an unsettled
   week together, so it is rare.
   Fix, in the two leaderboards picture routes only: when week is not null and the returned
   view.week is not that week, answer "Week N is not final" with the short cache. Do not
   change isWeekSettled, which the page depends on.

4. LOW, accept. Comments at lib/league-leaderboards/load.ts:224-228 say loadLeague and
   loadRosters answer null and [] on a read error. Both throw now
   (lib/power-pulse/load.ts:323, 441-442). The code is right and the comment is old.

Confirmed: the shared files

- lib/league-readiness.ts. The rule and the values are the same. readFailed is an added
  optional field, set only when one of the two reads fails, and only the Power Pulse
  picture reads it (route.tsx:112). The other callers are app/leagues/[league_id]/
  page.tsx:1372 and 1569, power-pulse/page.tsx:631 and teams/[roster_id]/page.tsx:200.
  They read preDraft and the older fields, so they show what they showed before, and none
  can newly throw. A league past its draft still makes no read.
- lib/league-blueprint/cache.ts. readCachedBlueprint keeps its name, arguments and result:
  null on a failed read and null for no row. Callers: game-plan/page.tsx:389,
  lib/commerce/context.ts:153, lib/league-blueprint/data.ts:138 and
  lib/membership/locked-grade.ts:46. All unchanged.
- lib/league-blueprint/cta-data.ts. The same shape. Callers: app/leagues/[league_id]/
  page.tsx:2062 and lib/membership/locked-grade.ts:37. Unchanged.
- One difference in both wrappers: anything thrown inside is now null too. The Supabase
  client returns network errors and does not throw them, so no page changes. If it did
  happen, the page would show less and not an error.
- The strict readers are used only by the Game Plan card. No cron and no Discord bot file
  calls any of the changed functions.
- Nothing in the diff writes a cache row, so no failed or degenerate Blueprint is stored.
- lib/og/picture-request.ts: the diff is comment lines only. See finding 1 on the wording.

Confirmed: the second review's findings

1. Fixed. Failed league read: decisions/route.tsx:92-95, power-pulse 89-92, leaderboards
   150-153, board 525-528. Catch: decisions 114-117, power-pulse 114-117, leaderboards
   166-169, board 541-544. Each returns notLoaded(), a 503 with no-store. A missing league,
   a null view and an unsettled week keep their 200 and short cache. The loaders under them
   throw on a failed read, checked in lib/league-manager-ledger-data.ts:208-210,
   lib/league-power-pulse-data.ts:218-226 and lib/power-pulse/load.ts:323, 382, 441-442.
   Power Pulse also refuses a failed readiness read.
2. Fixed. blueprint/[league_id]/[roster_id]/card.tsx: lists 173, grade 186, plan 217, roster
   278, team name 286, all caught at 116-121 and answered by the 503 card. "none is stored
   yet" (233) is now reached only when no plan is stored, or when the league has no
   matching format. The share picture uses the same loader, so it is covered. The list
   reads are memoized, so the later call reuses them.
3. Fixed. war/[league_id]/route.tsx:128-132 is a 503 with no-store.
4. Fixed. brief/[slug]/route.tsx:70-77 (200 for the plain address, 503 for the two ratios),
   player 61-65, signal-check 47-51. All three generic cards are no-store.
5. Fixed. brief notFoundImage and war card.tsx:262 store only a 404. Player and Signal
   Check draw nothing but a 404 through that helper.

Confirmed: the cards and the tests

- Brief's card has the wording of Relay's card, and Signal Check's has the wording of the
  fixed trade calculator picture. All new copy is plain ASCII, American English and FF
  Beacon brand only. No non-ASCII character in app/api/og, lib/og or the shared files.
- The two older tests, "never caches a failed read as a real card" in the decisions and
  power-pulse route tests, went from 200 with the short cache to 503 with no-store. That is
  the new rule and a stricter one. Their inputs did not change. The war curve test changed
  the same way.
- lib/og/picture-failed-read.test.ts runs the real route handlers, with a failed-read and a
  nothing-there case for each route in its list. The Game Plan plan, grade, roster and team
  name cases go through the real strict readers.
- Ran: vitest on lib/og, app/api/og, lib/league-blueprint, app/leagues, lib/membership and
  lib/commerce, 140 files, 2209 passed. tsc clean. eslint clean on app/api/og, lib/og and
  the three shared files.

Could not check

- Live previews, the edge cache, the build and the full suite.
