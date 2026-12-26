# Build M-DATA-small: #90, #91, #92

## #90 Positional WAR "Final result" label

Files: components/league-war/summary.ts, summary.test.ts, positional-war-panel.tsx.
Comment or test-title wording only: lib/league-positional-war.ts, league-positional-war-data.ts, league-positional-war.test.ts.

warHeadingWeeks now takes generatedAt and formats it with formatEastern (verifier's version).
The stored curve is kept. No cached shape or model version change. projected-champion.tsx untouched.

Visitor text:
- "Last projection, weeks 1 to 15, calculated Sep 9, 2026, 11:00 AM EDT" (example; "Last projection, week 14" when no time is stored)
- "The regular season is over. This is the last projection calculated, and it does not use scores from games played."

## #91 Refresh frequency copy

Checked: vercel.json has, for players and projections, one daily run plus extra runs on Sunday,
Monday and Thursday UTC in January, February and September to December. The FF Beacon projection
build runs once a day. lib/game-day-sync.ts: extra projection runs cover the live and next week,
and a game that has kicked off keeps its projection. No schedule changed.

Files: lib/start-sit/copy.ts, app/tools/who-should-i-start/written-sections.tsx, start-sit-board.tsx,
app/guides/how-ff-beacon-works/page.tsx. The tool's page.tsx reads the FAQ and needed no edit.

Visitor text:
- FAQ: "Injury designations and Sleeper projections refresh every day, and several more times on Sundays, Mondays and Thursdays from September through February. A game on any other day gets only the daily refresh. FF Beacon's own projections are built once a day. The timestamp shown above the board is the exact time the numbers below it were last pulled."
- Written section: "Injury designations and Sleeper projections refresh every day, with more runs on Sundays, Mondays and Thursdays from September through February. FF Beacon's own projections are built once a day. The timestamp above the board is the exact time the numbers you are looking at were last pulled."
- Board: "No projections for Week {week} yet. Projections refresh every day, so check back soon."
- Guide, Timing: "Sleeper's injury designation, the only place the site learns a player is questionable, doubtful, or out, is synced every day, and several more times on Sundays, Mondays and Thursdays from September through February, around kickoff times. A game on any other day gets only the daily sync, so an inactive list published shortly before that kickoff is not picked up in time. Sleeper's projections are refreshed on the same days, and the extra runs cover the current week and the next one. A game that has kicked off keeps the projection it had. FF Beacon's own projections are built once a day, so a designation that changes after that build does not move that engine's figure until the next one."

## #92 Failed order read

Files: lib/commerce/orders.ts, app/my-beacon/orders/page.tsx, lib/commerce/orders-owner-reads.test.ts (new),
lib/account-tracking/suspended-pages.test.tsx.

- listOrdersForOwner returns failed and page. A page past the end (PGRST103 or no rows) reads the last
  page, as member-data.ts does; if that count fails it is a failed read.
- loadOwnerFigures returns null for a figure whose read failed (spent is never a part sum).
- The page shows the failure with role="alert"; a null figure shows words with no "orders" suffix.

Visitor text:
- "We could not load your orders. Reload the page to try again."
- "Not available"

No DATABASE STEP.

## Checks

- npx tsc --noEmit -p . : clean.
- eslint on changed files: clean.
- vitest (league-war, positional-war, commerce, start-sit, who-should-i-start, guides, suspended-pages):
  71 files, 963 tests passed.
- Not checked in a browser. Full suite and build not run (builder rules).

## Skipped

Nothing.

## Noticed, not fixed

- lib/commerce/orders.ts loadDetail: a failed read of an order, its events, messages or deliverables
  is shown as not found or empty. loadAdminFigures and listOrdersForAdmin turn failed reads into 0 or
  an empty list. findOpenDuplicate and findReviewsInProgress do the same with their failures.
