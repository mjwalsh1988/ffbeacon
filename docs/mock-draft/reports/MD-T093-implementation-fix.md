# MD-T093 implementation review: fixes

All ten findings are fixed. No engine behavior changed: cpu.ts was not edited, and the edit to
starter-need.ts only replaces two hand written counts with heldBySeat.

## Applied to the database

Migration 0480_mock_draft_forget_member_names_no_mode, project cilvpyivysjxpxbudkfa.
- Replaces one trigger function, mock_draft_seats_forget_member. No table, check or policy changed,
  and no row was written.
- Before: a live or paused room with no takeoverMode in its frozen weights gave a left team the mode
  'balanced'. Now cpu_plan becomes 'mix' (the word for no mode chosen) and resolved_cpu_plan stays
  empty, which choose-pick.ts already reads as the draft kind's own takeover mode.
- Different from the review in one point. It asked to leave both plan columns as they are. That
  breaks mock_draft_seats_plan_check, which needs a cpu_plan on every computer team, so a member who
  left, or whose account was deleted, would have got an error.
- Read-only checks after: the new body is live, search_path is empty, execute is held by postgres
  and service_role only, and no mock_draft function in the database names a mode now. The one paused
  room has a takeoverMode, and no room is live.
- Rolled back tests: the new function before it was applied (paused with a mode, paused without,
  lobby, closed), and the live one after (with and without a mode). All as expected.
- lib/database.types.ts was not regenerated: no signature changed.

## Finding 1: a test for each auto pick rule

New file lib/mock-draft/cpu-rules.test.ts, built boards through chooseCpuPick with the expected pick
named and a twin where the rule does not apply. More direct tests in starter-need.test.ts.
Each rule was then broken on its own in a scratch copy and those two files run. Unchanged copy: 31
of 31 pass.

- Spare hoarding off: 1 fails, "passes on a second spare tight end while another team has no starter".
- Hoarding rule that ignores the other teams: 1 fails, "takes him once every team has one".
- Late settle off: 1 fails, "takes a starter worth less by the round that could have filled every required spot".
- Late settle always on: 1 fails, "holds out for a better one a round before that".
- Same NFL team check off: 1 fails, "is not taken only because his position is running out".
- Format head start off: 2 fail, the superflex one and the tight end premium one. Each one off alone
  fails its own test. Ignored inside runningOutOf: 3 fail.
- Team leans not handed over: 1 fails, "keeps a team with little interest in tight ends to one, and only such a team".
- Running-out step off: 5 fail, first "comes before a better player elsewhere when he is the last good one".
- Count of good players ignored: 8 fail. Half of the league's starters limit off: 6 fail.
- Last call off in the score: 1 fails, "lifts a tight end over a slightly better back when the top
  fifteen are nearly gone". Last call never closing: 4 fail.
- NONE_YET set to 1: 2 fail, first "comes sooner for a team with nobody where two start".

## Findings 2 to 10

2. start-room.ts runs lineupProblem against the numbers it is about to freeze, before the pool is
   built, and answers invalid_input with its message. The lobby already shows that message. The
   service test failed before the fix. A second test in cpu-lineups.test.ts reproduces the 12 short
   teams in a whole draft with the lineup the start now refuses.
3. Tight end gap over 200 drafts: 2.46 by pick 96, 1.51 by 144, 4.39 by 168. The test averages 24
   drafts, whose standard error is 0.15, 0.19 and 0.24. Bounds are now 2, 1 and 3.5 (were 2, 1.5
   and 4). The third was not in the review, but one group of 24 measured exactly 4.00, so it had the
   same fault. The figures are in the comment.
4. Drift over 200 drafts a format, highest of the formats (median, 90th percentile, worst): random
   3.8, 10.8, 24.0; competitor 8.6, 19.2, 36.5; balanced 2.8, 8.7, 23.9; rebuilder 8.1, 15.0, 23.9.
   The comment has these. Four bounds were looser than the comment claims and are tighter now:
   competitor median 11 to 10.5 and p90 26 to 23.5, rebuilder median 10.5 to 10 and p90 18.5 to 18.
   No bound was raised.
5. See the database part.
6. The start reads the teams again right before it looks for modes that are not offered, on both
   tries. The new test failed before the fix.
7. readPublicCard uses readMockDraftSettingsForEdit and throws when it fails: the pictures answer
   503 with no-store and the page goes to the error page. Nothing is cached. The new test failed
   before the fix and also checks that the card opens on the next read.
8. Lost results are counted in every run (resultsLost) and fail the run only for 48 hours after the
   draft finished. The new test failed before the fix.
9. Removed with their tests: pruneQueue, firstAvailableQueued, nextRookiePickNumber,
   rookiePickOverallRank, formatEntryId, listKindSlugs.
10. draftCardDescription has its line break, and heldBySeat does both counts. Renamed in
    components/mock-draft, imports updated:
    - md-t066-068-card-load.tsx to card-load.tsx
    - md-t066-068-lost-focus.ts to lost-focus.ts
    - md-t093-accessibility.test.tsx to accessibility.test.tsx
    - board/md-t055-fixtures.ts to board/board-fixtures.ts
    - draft/md-t054-fixtures.ts to draft/draft-fixtures.ts
    - room/md-t053-test-dom.ts to room/room-test-dom.ts

## Files touched

Created: supabase/migrations/0480_mock_draft_forget_member_names_no_mode.sql,
lib/mock-draft/cpu-rules.test.ts, and the six new names above (the old six are deleted).

Changed in lib/mock-draft: cpu-lineups.test.ts, draft-card.ts, kinds/dynasty-startup.test.ts,
kinds/index.ts, orderings.ts, orderings.test.ts, rookie-picks.ts, rookie-picks.test.ts,
simulation.test.ts, starter-need.ts, starter-need.test.ts, types.ts, types.test.ts,
server/cleanup.ts, server/cleanup.test.ts, server/room-service.test.ts, server/share-card.ts,
server/share-card.test.ts, server/start-room.ts.

Changed elsewhere: app/draft-card/[token]/joined.test.tsx (its stand-in for the settings read).

Import lines only: lib/mock-draft/cpu-modes/new-mode.test.tsx,
app/mock-draft/new/new-room-form.test.tsx, and in components/mock-draft: member-card.tsx,
player-card.tsx, room/room-cards.tsx, results/results-fixtures.ts, member-card.test.tsx,
member-name-button.test.tsx, player-card.test.tsx, player-parts.test.tsx,
use-row-focus-keeper.test.tsx, board/board-view.test.tsx, board/draft-tray.test.tsx,
chat/chat-panel.test.tsx, chat/chat-tabs.test.tsx, chat/log-panel.test.tsx,
draft/board-picker.test.tsx, draft/draft-view.test.tsx, draft/order-control.test.tsx,
draft/parts.test.tsx, draft/phone-sheets.test.tsx, draft/plus-order-offer.test.tsx,
draft/roster-panel.test.tsx, lobby/lobby.test.tsx, lobby/name-dialog.test.tsx,
lobby/plan-select.test.tsx, lobby/seat-row.test.tsx, owner/acting-banner.test.tsx,
owner/fix-pick-dialog.test.tsx, owner/owner-controls.test.tsx, results/lineup-chart.test.tsx,
results/results-chat.test.tsx, room/autopick-notice.test.tsx, room/clock-band.test.tsx,
room/room-client.test.tsx, room/room-header.test.tsx, room/room-tab-bar.test.tsx,
room/room-wiring.test.tsx, room/take-team-dialog.test.tsx, room/use-countdown.test.tsx,
room/view-links.test.tsx, setup/choice-tiles.test.tsx, setup/lineup-stepper.test.tsx,
setup/order-failed-notice.test.tsx, setup/room-summary.test.tsx, setup/setup-form.test.tsx,
setup/step-rail.test.tsx, share/share-card-control.test.tsx, teams/teams-view.test.tsx.

## Checks

- npx tsc --noEmit -p . exit 0. npx eslint on lib/mock-draft, components/mock-draft and the two app
  test files, no warnings allowed: exit 0.
- npx vitest run on the folders in the brief, app/api/og, and the guard, naming and migration tests:
  178 files, 3,167 passed, 8 skipped, 0 failed, 100 seconds.
- The dev server answers 404 for a wrong card address, so the page compiles there. No browser pass.
- The reviewer's scratch copies mut and mut2 are deleted, and so is the one made here.

## Left open

- A finished draft that still has its pool but cannot be graded fails the cleanup every day until it
  can. Left as it is: unlike lost results, that can be fixed, and the pool is kept for it.
- The room and results pages under app/mock-draft also answer 404 when the settings read fails. That
  includes the preview of an invite link fetched at that moment. They were not in the review and
  were not changed. The same fix would work there.
