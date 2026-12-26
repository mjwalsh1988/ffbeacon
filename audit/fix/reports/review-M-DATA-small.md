# Review M-DATA-small: #90, #91, #92

## Verdicts

- #90: not safe until finding 1 is fixed. The label itself is right; one new sentence is not true.
- #91: not safe until findings 2 and 3 are fixed. The new copy says projections refresh in the playoffs, and they do not.
- #92: safe to ship as built. Findings 6 to 8 are minor.

## Findings

1. #90, should fix. components/league-war/positional-war-panel.tsx:315.
   "it does not use scores from games played" is false. lib/positional-war/load.ts:1021-1025 runs every
   player through projectPlayerWeek with the reliability multiplier (built from actual scores against
   projections) and the opponent multiplier (built from played games). What is true is that the curve is not
   updated with how those weeks turned out.
   Replace the string with:
   " The regular season is over. This is the last projection calculated for those weeks. It does not show how they turned out."
   The comment at components/league-war/summary.ts:190 has the same error ("the model never reads played
   results"). Replace with: Nothing here is ever "final": it is a projection, never the result of those weeks.

2. #91, should fix. lib/start-sit/copy.ts:47, written-sections.tsx:362-363, how-ff-beacon-works/page.tsx:481-488.
   All three say Sleeper projections refresh every day, with extra runs through February. The cron entries do
   fire through February, but the run writes nothing once week 18 is over: firstUnplayedWeek returns "all
   played" for season_type "post" (lib/projection-run-window.ts:124) or once the calendar is past week 18,
   and runWeeklyProjectionsSync then returns skipped (lib/sync-weekly-projections.ts:328-331, 381).
   Only the injury sync really runs through February. The FF Beacon build uses the same rule and also stops.
   The verifier's note names September through February from the schedule alone, so this narrows it for
   projections. Exact text:
   - FAQ: "Injury designations refresh every day, and several more times on Sundays, Mondays and Thursdays from September through February. Sleeper projections refresh on the same schedule until the NFL regular season ends. A game on any other day gets only the daily refresh. FF Beacon's own projections are built once a day during the season. The timestamp shown above the board is the exact time the numbers below it were last pulled."
   - Written section: "Injury designations refresh every day, with more runs on Sundays, Mondays and Thursdays from September through February. Sleeper projections follow the same schedule until the NFL regular season ends. FF Beacon's own projections are built once a day during the season. The timestamp above the board is the exact time the numbers you are looking at were last pulled."
   - Guide: see finding 3.

3. #91, should fix. app/guides/how-ff-beacon-works/page.tsx:485.
   "Sleeper's projections are refreshed on the same days" can be read as Sundays, Mondays and Thursdays only,
   straight after a sentence about "any other day". Replace that sentence with:
   "Sleeper's projections follow the same schedule until the NFL regular season ends, and the extra runs cover the current week and the next one."
   and change "are built once a day, so" to "are built once a day during the season, so".

4. #90, minor. Stale comments that still say the old thing.
   - lib/league-positional-war-data.ts:71-72: "a finished regular season is not stale, it is final."
     Use: "a finished regular season has no newer projection to wait for."
   - components/league-war/war-rail-summary.tsx:127: "its last curve (the regular season's final weeks)".
     Use: "its last curve, whichever weeks it covers".
   - lib/league-positional-war.ts:733-734: "built for the season's final weeks" is the false assumption behind
     this issue. Use: "built whenever the league was last opened in season".

5. #90 and #91, minor. Test gaps. Removing the closedNote change fails no test, and removing any of the #91
   copy fails no test. If one is wanted, assert in a start-sit copy test that the "How often is it updated?"
   answer names Sundays, Mondays and Thursdays and does not say projections and injuries both refresh once a day.

6. #92, minor. app/my-beacon/orders/page.tsx:52. role="alert" is not the right pattern for a message that is
   part of the page. With no loading screen it would be in the first HTML and usually would not be announced.
   This route has loading.tsx, so the message normally replaces the skeleton and may be announced, possibly
   over the reading of the new page. Recommended: a plain paragraph under the Orders heading, with no role,
   found in reading order. If the role goes, change the toContain('role="alert"') line in
   lib/account-tracking/suspended-pages.test.tsx. It is announced at most once either way, and it matches
   app/my-beacon/profile/page.tsx:94, so leaving it is not a failure.

7. #92, minor. app/my-beacon/orders/page.tsx:80-85. A failed "Reviews delivered" shows "Not available" in the
   green positive tone. Use tone={figures.delivered === null ? "ink" : "positive"}.

8. #92, minor. No test covers the pager showing the page actually read (list.page), so putting back
   currentPage={page} fails nothing. Add one with searchParams page 9 and a list whose page is 2.

## Checked and found right

#90
- "Final result" appeared only when the stored status was "settled", through warHeadingWeeks. Its two callers
  are the panel (dashboard and preview) and the rail card, and both now get the new label. No other
  Positional WAR surface says final. projected-champion.tsx is untouched, as the note asks.
- Production now: 125 settled leagues for 2026. 80 hold a curve from before week 14, 5 of them starting at
  week 1. All are covered.
- Leagues past their season with status "ok" or "error" show plain "Weeks X to Y", with the calculation time in
  the footnote. They take the new label when they next settle.
- The time is generated_at, written with the curve. No league has positions with different times. For a curve
  shared from another league it is the copy time, but the copy happens only when the inputs match, so it is a
  fair "calculated" time. It goes through formatEastern with the zone label and is one text node.
- Leaving the stored curve and model version alone is right. The view reads the rows live, and no cached
  shape changed, so no key or version bump is needed.

#91
- Schedules match vercel.json and lib/cron-runs.ts. Players and projections: daily, plus extra runs on Sunday,
  Monday and Thursday in January, February and September to December. Every extra run falls on the same day in
  Eastern time. Wednesday, Friday and Saturday games, playoff Saturdays included, get the daily run only, and
  the copy says so.
- The current week and the next one: true (lib/game-day-sync.ts). A started game keeps its projection: true
  for both engines.
- FF Beacon built once a day: true (14:30 UTC). A later designation does not move that figure: true, because
  its rows carry Sleeper's "projected" status and the read-time injury discount is skipped for those.
- Days and months are spelled out, with no abbreviations for a screen reader to misread.
- No stale "once a day" sentence about injuries or Sleeper projections is left in app, components, lib, data
  or public. app/rankings/idp/page.tsx:75 says projections "refresh daily", which is not wrong.
- start-sit-board.tsx:151 is fine in season.

#92
- Failed and empty are kept apart from the query to the page, for the list and for each of the three figures.
  Spent is null if any page of it fails.
- The fall back to the last page is in the brief (verifier note) and matches member-data.ts. It always moves to
  an earlier page, so it ends. A failed count is reported as a failed read.
- Every read uses the session client. orders_select_own (auth.uid() = user_id) is the only policy that lets a
  signed-in reader select orders, so nothing from the request decides whose orders are read.
- The empty state for an active account keeps its League Pulse link. The "orders" suffix is dropped when a
  figure is not available.

Other reads in lib/commerce/orders.ts. None is in #92, which names only listOrdersForOwner and loadOwnerFigures:
- loadDetail (order, events, messages, deliverables): #266, also #1172.
- readOrder: #1172 and #1181.
- listOrdersForAdmin and loadAdminFigures: #1175.
- findOpenDuplicate and findReviewsInProgress: #1179, also #1308.
- None is new.

## New, outside these issues

- app/api/og/war/[league_id]: the share card shows the stored curve with the league name and season but no
  weeks and no calculation date, so a September curve shared in December carries no hint of its age. It does
  not say final. I did not look for an existing issue on it.
- components/membership/member-orders-summary.tsx:70-73: a failed membership read leaves the Beacon Plus block
  off the orders page with no message. This is deliberate per its header comment. #1178 is related, not the same.

## Checks run

- vitest on the league-war, positional-war, orders-owner-reads, suspended-pages and game-day-sync tests:
  8 files, 94 tests passed.
- eslint on this change's files: clean.
- tsc: one error, outside this change: lib/calculate-projection-accuracy.ts:451, 'unfinishedFrom' is possibly
  null (another builder's file).
- Whether tests fail without each fix was judged by reading, since the code was read-only. The #90 label test
  and the #92 list and figure tests would fail. The gaps are findings 5 and 8.
- Not checked in a browser.
