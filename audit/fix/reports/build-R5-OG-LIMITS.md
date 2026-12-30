Build report R5-OG-LIMITS (request limits on the 17 unlimited picture routes)

Built. All 25 picture routes under app/api/og now have a request limit. No
opengraph-image or twitter-image route exists.

Already limited, not touched: league, team, matchup, matchup share (shared helper
in lib/og/picture-request.ts), trade (its own claim), breakdown, faab,
start-sit.

Limited in this piece, through refuseOverPictureLimit (bucket
og_league_pictures, 60 draws per 60 seconds, keyed by resolveRateLimitActorKey:
salted hash of the network address, or the user id when signed in; over the limit
or an unchecked limit answers 429 "Too many requests" with cache-control no-store
and retry-after 60):
join, guide/[slug], page/[key], waiver-wire/[week], brief/[slug], relay/[slug],
player/[slug], rankings/[format], signal-check/[shareId], manager-pulse/[handle],
decisions/[league_id], power-pulse/[league_id], war/[league_id],
leaderboards/[league_id], leaderboards/[league_id]/[board],
blueprint/[league_id]/[roster_id], blueprint/[league_id]/[roster_id]/share.

Order: a bad address is refused and a canonical redirect sent without a claim,
then the claim, then reads and drawing. Relay, rankings and Manager Pulse draw a
generic card for a bad address, so the claim comes before that draw. The two
Blueprint routes claim inside loadBlueprintImage (card.tsx). Success caching
headers and what each picture draws are unchanged.

Static pictures: none of the 25 is static or built ahead. join, guide, page and
waiver-wire draw from fixed content but still draw on every edge cache miss, so
they are limited too.

One limit is shared by every picture that uses the helper, so one address gets 60
fresh draws a minute across all of them. Pictures served from the edge cache do
not count.

No new visitor-facing sentences. No DATABASE STEP (existing
try_claim_rate_limit).

DASHBOARD STEP (Vercel, project ffbeacon, Firewall, Rules), after the deploy
1. Edit the custom rule "Allow share images". Change only the Request Path
   expression (Matches expression); keep the action Bypass, any other condition
   the rule has and its place at the end of the custom rules. Paste:
^/api/og/(faab|start-sit|join|trade/[^/]+|breakdown/[^/]+/[^/]+|brief/[^/]+|relay/[^/]+|player/[^/]+|rankings/[^/]+|signal-check/[^/]+|manager-pulse/[^/]+|guide/[^/]+|page/[^/]+|waiver-wire/[^/]+|league/[0-9]+|team/[0-9]+/[0-9]+|matchup/[0-9]+/[0-9]+/[0-9]+(/share)?|war/[0-9]+|decisions/[0-9]+|power-pulse/[0-9]+|leaderboards/[0-9]+(/[^/]+)?|blueprint/[0-9]+/[0-9]+(/share)?)$
2. Verify: curl one picture of each new family gets 200, a page still gets 429,
   then paste a home page, guide, article and player link into Discord and X.
3. The "Picture routes with no request limit" list in build-M-SEO-04-1.md is then
   done.

Files
- app/api/og: the 17 routes above (blueprint through card.tsx)
- lib/og/picture-request.ts (header comment only)
- lib/og/picture-limit.test.ts (new)
- Limit stubbed in: war, power-pulse, decisions route.test.ts, blueprint
  route.test.ts and card.gate.test.ts, lib/relays/previous-slugs.test.ts (their
  database mocks have no rpc)

Tests
- lib/og/picture-limit.test.ts: 36 cases. Over the limit for all 17 routes (same
  status and headers, same bucket and numbers, nothing read or drawn) and no
  claim for bad addresses and canonical redirects.
- lib/og, app/api/og, previous-slugs: 17 files, 254 tests passed. An earlier
  wider run (guides, account-tracking, leaderboards, llms, middleware) failed
  only in the new test file, since fixed.
- tsc clean. eslint clean on app/api/og, lib/og and previous-slugs.test.ts.
- Not checked: live firewall, live previews, the full suite, the build.

Noticed, not fixed
- join, guide, page, waiver-wire, brief, relay, player, rankings, signal-check,
  manager-pulse and war do not redirect junk query strings to one address, unlike
  the league, team and matchup cards. Each junk query is a fresh draw, bounded
  now by the limit.
- isValidLeagueId in app/api/og/war/[league_id]/card.tsx accepts any string up to
  64 characters, not only digits.

Review fixes

1. War: the route accepts digit ids only (isLeagueIdSegment) and redirects any
   query to the bare path before the claim. isValidLeagueId is gone with its
   tests; the ?source= test now expects the redirect.
2. join, guide, page, waiver-wire, brief, relay, player, rankings, signal-check
   and manager-pulse redirect junk queries to one address before the claim.
   Brief keeps ?ratio=4x3 and ?ratio=1x1 (the article page asks for both);
   ?ratio=16x9 goes to the bare path. No path changed, so the DASHBOARD STEP is
   as above.
5. Comment only: middleware.ts and the header of lib/og/picture-request.ts.
6. A failed read is now no-store. Rankings (format list, source list, rankings)
   and Manager Pulse draw their generic card at 200. Brief, player, Signal
   Check, war (league read) and Game Plan (league read) answer 503, as the team
   picture does. Nothing there keeps its old status and cache. Successful
   pictures are unchanged.

New visitor-facing sentences, drawn on the 503 pictures:
"This article could not be loaded. Try again shortly."
"This player could not be loaded. Try again shortly."
"This verdict could not be loaded. Try again shortly."
"This league could not be loaded. Try again shortly."
The Game Plan one also has the headline "League" / "not loaded".

This replaces "No new visitor-facing sentences" and the two "Noticed" items
above, which are fixed.

Still noticed, not fixed (older, outside the routes' named reads)
- decisions, power-pulse and both leaderboards cards keep a failed load for 300
  seconds. Their league reads ignore the error too.
- Game Plan: a failed read of the stored plan, grade or team name still draws
  the placeholder with a short cache.

Tests: new lib/og/picture-failed-read.test.ts (15 cases), redirect cases added
to lib/og/picture-limit.test.ts, war route.test.ts updated. 44 files, 616 tests
passed (lib/og, app/api/og, relays previous-slugs, middleware, llms,
account-tracking, guides, defense chart). tsc clean, eslint clean on changed
files.

Second review fixes

1. Decisions, Power Pulse and both leaderboards: a failed league read and the
   catch answer 503, no-store, "League" / "not loaded". A view that is null
   without a throw, a missing league and an unsettled week are unchanged.
   loadLeagueReadiness returns readFailed, used only by the Power Pulse picture.
2. Game Plan: a failed list, plan, grade, roster or team name read answers the
   same 503 card. New readCachedBlueprintStrict and
   loadBlueprintCtaFigureStrict; the old names wrap them and behave as before.
   Settings fallback accepted, as the review says.
3. War: a failed curve read is the 503 picture. notReadyImage lost its cache
   argument.
4. Brief (plain address), player and Signal Check answer 200 with a generic card
   and no-store. Brief ?ratio=4x3 and ?ratio=1x1 keep the 503. The rule is in
   lib/og/picture-request.ts.
5. Brief and war cache headers test for 404. Player and Signal Check no longer
   draw a 503, so their not-found helper is back to its original form.

New visitor-facing copy: the player card says "Player profile", "Fantasy
outlook," / "stats and value trends", "Player pages on FF Beacon have rankings,
weekly game logs and market value." The Brief and Signal Check cards reuse the
existing section card wording. The sentences "This player could not be loaded.
Try again shortly." and the same for "verdict" are gone again. "This league
could not be loaded. Try again shortly." now also covers the four league cards.
The "Still noticed" items above are fixed.

Tests: failed-read cases added for every route changed. The decisions and
power-pulse "never caches a failed read" tests now expect 503 no-store;
blueprint tests mock the strict readers. 55 files, 622 tests passed (lib/og,
app/api/og, previous-slugs, league-blueprint, account-tracking, defense chart).
tsc clean, eslint clean on changed files. npm run verify:idp-invariant exit 0.

Third review fixes

1. League picture: a failed league, ranking, roster, team name, format list or
   source list read answers 503, no-store. Matchup and tall matchup: a failed
   league read answers 503, no-store. A missing league or empty result keeps its
   status and cache. The comment in lib/og/picture-request.ts is now true for
   these routes and needed no edit.
2. Player fallback card: "Fantasy stats," / "game logs and news", "Player pages
   on FF Beacon have fantasy stats, weekly game logs and news."
3. Both leaderboards pictures: when the view's week is not the week asked for,
   they answer "Week N is not final" with the short cache. isWeekSettled is
   unchanged.
4. Comment fixed in lib/league-leaderboards/load.ts.

The sentence "This league could not be loaded. Try again shortly." now also
covers the league and matchup pictures. No file that another builder holds was
needed.

Tests: failed-read cases added for the league, matchup, tall matchup and both
leaderboards pictures. 60 files, 670 tests passed (lib/og, app/api/og,
previous-slugs, leaderboards, league-blueprint, account-tracking). tsc clean,
eslint clean on changed files.
