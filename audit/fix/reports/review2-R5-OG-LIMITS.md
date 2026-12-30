Second review R5-OG-LIMITS (the review fixes only)

Verdict: pass. The fixes are right and nothing regressed. 0 high, 1 medium, 5 low. The
medium one is older than this piece: it is the place the builder named as still cached on
a failure, and it is worth fixing now.

Findings

1. MEDIUM. Decisions, Power Pulse and both leaderboards pictures keep a failed read, with
   a false sentence, and Copy image announces the real figures over it.
   Two paths in each route:
   a. The league read drops its error and draws "League not found" at 200:
      app/api/og/decisions/[league_id]/route.tsx:81-88
      app/api/og/power-pulse/[league_id]/route.tsx:78-85
      app/api/og/leaderboards/[league_id]/route.tsx:138-143
      app/api/og/leaderboards/[league_id]/[board]/route.tsx:514-519
   b. The catch sets view to null and falls into the waiting card:
      decisions 104-112, power-pulse 103-109, leaderboards 155-161, board 531-537.
   Both use SHORT_CACHE (s-maxage=300, stale-while-revalidate=600), so one failed read can
   be served for up to 15 minutes.
   Case: league_manager_ledger_cache times out once for a graded league. The picture says
   "This league has not been graded yet." Power Pulse says it fills in "once this league
   has drafted", leaderboards "once week 1 is final". The page loaded fine, so the manager
   presses Copy image, the 200 is copied, and the button says "Image copied to the
   clipboard" and then reads the real league figures (components/copy-image-button.tsx:240,
   these routes send no picture description). A screen reader user pastes the wrong picture
   and cannot tell.
   The loaders do throw on a failed read (ledger view 208-210, power pulse view 226-228,
   loadLeague, loadRosters, loadSettledWeeks), so the catch is the right place.
   Fix, in each route:
   - take { data: league, error } and, on error, log and return a failed card
   - in the catch, return the same failed card in place of view = null
   - the failed card is the route's placeholder with status 503 and "no-store", headline
     "League" / "not loaded" and "This league could not be loaded. Try again shortly.",
     the same as Game Plan. Give placeholder() cache and status arguments. Status must be
     503 so Copy image falls back to the link (lib/picture-description.ts:41).
   - keep a null view with no throw, a missing league and an unsettled week as they are
   - correct the header comments that say a failed read gets a short cache (decisions
     40-42, power-pulse 37-39, leaderboards 28-29)
   - add the four routes to CASES in lib/og/picture-failed-read.test.ts, for the league
     read and for one table inside the view.
   One more read on Power Pulse: lib/league-readiness.ts:111-112 ignores both errors, so a
   league still marked pre_draft or drafting that has full rosters and a schedule reads as
   not drafted. Small risk. Fix: add readFailed (rosterRes.error or matchupRes.error) to
   the loadLeagueReadiness result and use it only in this route. Do not make it throw:
   three league pages call it too.

2. LOW. Game Plan secondary reads are cached on failure.
   app/api/og/blueprint/[league_id]/[roster_id]/card.tsx
   - Line 197, readCachedBlueprint answers null on an error (lib/league-blueprint/
     cache.ts:260). The card says to open the page to build it and its spoken description
     says "none is stored yet" (line 213). Kept 300 seconds. This is a false statement read
     aloud, so it is the one to fix first.
   - Line 166, loadBlueprintCtaFigure answers null on an error (cta-data.ts:51). "no
     grade", kept 300 seconds.
   - Lines 252-265, rosterTeamName ignores both errors and answers "This team". With a
     grade beside it, GRADE_ONLY_CACHE keeps it for an hour, the longest of the four.
   - Line 154, resolveLeagueContext uses the lists that turn a failure into []
     (lib/league-format-resolution.ts:124-125), so coverage is "none" and the no-plan
     card is kept 300 seconds. Needs a failure on a server with no last good list, so rare.
   - Line 216, settings fall back to the default bands (settings.ts:181), kept up to 10
     minutes, and memoized 60 seconds. Only an admin-changed gauge would differ. Accept.
   Fix: do not change the shared readers, since readCachedBlueprint has four other callers
   and loadBlueprintCtaFigure two. In card.tsx, before line 154 await
   getActiveFormatsStrict and getAvailableSourcesStrict in a try (React cache makes the
   later call free). Give the two cache readers a strict variant that throws and that the
   old name wraps, and make rosterTeamName throw on an error. Wrap the reads in one catch
   that returns the existing 503 "League / not loaded" card. Move that card into a helper.

3. LOW. War answers its two failures in two ways.
   app/api/og/war/[league_id]/route.tsx:129-131. A failed league read is a 503. A failed
   curve read is a 200 not-ready picture with no-store. No-store is right, but Copy image
   takes the 200 and announces "The Positional WAR chart for <league>: one line per
   position". Fix: return the 503 picture there too, and change the assertion at
   route.test.ts:206 and its status with it.

4. LOW. The 503 or 200 split has no stated rule, and three routes are on the weaker side.
   See the table below. Brief, player and Signal Check are only ever link previews: no
   Copy image button points at them. A preview service that gets a 503 is likely to post
   the link with no picture, and a Discord Brief post (lib/beacon-brief/worker.ts:964)
   is sent once. Relay, in the same section as Brief, already answers the same failure
   with the Brief card at 200 and no-store.
   Fix: for these three return a generic card through renderHeadlineCard at 200 with
   "no-store" (Brief: Relay's briefCard wording; player and Signal Check: a card naming
   the section). For ?ratio=4x3 and ?ratio=1x1 keep the 503: those are the
   second and third share images an edition lists (app/brief/[slug]/page.tsx:49-50, 151),
   and the generic card is the wrong shape for them.
   Not a blocker: before this piece the same failure was a 404 kept for 5 minutes, so the
   503 is already better. Write the rule in lib/og/picture-request.ts.

5. LOW. app/api/og/brief/[slug]/route.tsx:334, player:226, signal-check:229 and war
   card.tsx:264 pick the cache from "status === 503". It works, but a later 500 or 502
   would be stored for 5 minutes. Fix: test status === 404 for the stored header.

6. LOW, accept. lib/og/picture-failed-read.test.ts covers one table a route and does not
   cover the source list alone or a thrown network error. The thrown case is a plain 500
   from Next with no stored copy. No change needed beyond the cases in 1 and 2.

503 or 200, route by route
Rule I recommend: an address that a Copy image button fetches answers 503, so the button
offers the link in place of a wrong picture. An address used only for link previews
answers 200 with a generic card and no-store.

- rankings: 200 generic. Right as built.
- manager-pulse: 200 generic. Right as built.
- relay: 200 generic (already so). Right.
- brief: 200 generic is better for the plain address, 503 for the two ratios. Now 503.
- player: 200 generic is better. Now 503.
- signal-check: 200 generic is better. Now 503.
- war: 503. League read right, curve read should follow (finding 3).
- blueprint and its share picture: 503. Right for the league read; extend to finding 2.
- decisions, power-pulse, leaderboards, one leaderboard: 503. Now 200 and cached
  (finding 1).
- join, guide, page, waiver-wire: read no content, so no failure case.
So the present split is not consistent, but every choice in it is no-store and safe.

Confirmed

- middleware.ts: the diff is comment lines only. The matcher and function are the same as
  HEAD. The new comment is true: lib/rate-limit-actor.ts reads the session and falls back
  to the network address.
- Redirects do not loop. Each target is the bare path (or one exact ratio), and the check
  on that address returns null. ?ratio=4x3&x=1 goes to ?ratio=4x3, ?ratio=16x9 and an
  unknown ratio go to the bare path. An unknown ?source= gets 307, the rest 308.
- Not an open redirect: the target is built from the request's own origin and a path that
  must already start with /api/og/. Nothing from the query reaches the host or path.
- No parameter a picture uses is lost. None of the eleven reads source or format from the
  query. Rankings takes its format from the path and always used the default source. WAR
  varies by neither. Brief keeps its ratios. Game Plan keeps ?t= and ?source= as before,
  and still uses resolveLeagueContext.
- Order in all eleven: path check where there is one, redirect, claim, then reads.
  Manager Pulse, rankings and relay redirect before the claim as well.
- The site emits only canonical addresses, so a real preview never meets a redirect:
  join app/join/page.tsx:49,60; guides OG_IMAGE in each app/guides page; fixed pages
  lib/page-og.ts:36 and app/layout.tsx:115,126; waiver-wire app/waiver-wire/[week]/
  page.tsx:181,192; brief app/brief/[slug]/page.tsx:46-50,118,403 and worker.ts:964;
  relay app/brief/relay/[slug]/page.tsx:62; player app/players/[slug]/page.tsx:187;
  rankings app/rankings/(board)/[format]/page.tsx:87; signal-check app/tools/
  trade-calculator/v/[shareId]/page.tsx:50; manager-pulse app/tools/manager-pulse/
  [handle]/page.tsx:106; war positional-war/page.tsx:59,70,216 and
  lib/league-locked-pages.ts:122. Only the two Brief ratios carry a query, spelled exactly
  as the route expects. A search of git history found no older query form for these.
- An empty result is still separate from a failed read and still stored: 404 with 5
  minutes for brief, player, signal-check and war, the Game Plan 404 with 60 seconds, and
  the generic card with its long cache for rankings and Manager Pulse. Rankings now uses
  the strict lists, which serve the last good list and throw only with none.
- A malformed address does not turn into a false "could not be loaded": public_share_id
  and sleeper_league_id are text columns.
- War takes digits only, 1 to 20, the same as the other league pictures and the firewall
  expression. isValidLeagueId has no caller left in the WAR files.
- The four new sentences and the "League" / "not loaded" headline are true on the branch
  that draws them, plain ASCII, American English, FF Beacon brand only. No page uses them
  as alt text. The one page that shows a WAR picture (components/league-sign-in-notice.tsx)
  says "Share image for ...", which stays true.
- Tests: the failed-read and limit tests import the real route handlers and mock only the
  database, the limit and the drawing. The removed WAR tests covered the removed function
  and the old rule that a query is ignored; the replacements assert 400, 308 and 307. No
  test was weakened and no guard test was touched.
- Ran: vitest on lib/og, app/api/og and previous-slugs, 18 files, 281 passed. tsc clean.
  eslint clean on app/api/og, lib/og, middleware.ts and previous-slugs.test.ts.

Could not check

- How Discord, X and others treat a 503, and how long each remembers it. The advice in 4
  is a judgment, not a measurement.
- Whether the Vercel edge keeps the old copy when a background refresh gets a 503 or a
  no-store 200.
- Live previews, the build and the full suite.
