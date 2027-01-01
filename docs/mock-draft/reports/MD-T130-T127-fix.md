# MD-T130 and MD-T127 fixes

All 13 findings handled: 12 fixed in code or copy, 1 (L3) left for the owner. No database change,
no migration, no guard or naming test edited, no guard list entry added.

## Findings

- M1. Fixed. A finished room with nothing stored is left out of the grade map, so the list says
  nothing. Results stored with no grades read "This draft was not graded."
- M2. Fixed. The sample button is w-28.
- L1. Fixed. `listedGrade` in lib/on-the-clock/draft-grade.ts does the picking and returns
  `{ mark, rank }`. finish-room.ts calls it. room-row.tsx never names a letter: it passes `mark`
  to GradeLetter. It takes one grade, not (grades, rosterId) as the review had it, so the tie can be
  read from the same row.
- L2. Fixed. `tied` is set with `isTied`, and the line is drawn with `placeOf`.
- L3. Not fixed. See below.
- L4. Fixed on the server. create-room.ts refuses before the call when any setting the function
  reads is missing (`SENT_SETTINGS`, tested against the 0485 file). Null still counts as a value.
- L5. Fixed. The words are a paragraph that names the figure with aria-labelledby, and the button
  sits beside it. There is no figcaption now.
- L6. Fixed. The loading sentence is sr-only while loading, and held rows are 149 px under sm,
  101 px from sm. Some movement stays, since the number of rooms is not known.
- L7. Fixed. The words come first in the code. The square is placed in column 1.
- L8, L9, L10. Rewritten as the review gave them.
- L11. Fixed. On load and on each replay, if no animation on the stamp is still running or waiting,
  the button says "Play again". Skipped with reduced motion.

## L3, for the owner

What can happen: you can have one more open mock draft than the setting allows. It needs someone to
hand their room to you in the same instant that you create a room (or that a second person hands
you another). The server already counts before a hand-over, so only actions that overlap within
a fraction of a second get through. Very unlikely. The result is one extra open room, nothing is lost,
and the next create is refused as usual.

The fix needs a database function change: the hand-over function has to take the same lock on the
receiving member that create takes, count their open rooms, and answer that they are at the limit.
The limit would be passed in from the server. This cannot be done from server code.

Also still true: mock_draft_create_room itself does not raise when a setting is missing. The server
check closes that for the site's only caller. Adding the check to the function can wait for the next
migration on it.

## Files

New: lib/mock-draft/server/create-room.test.ts.

Changed: lib/on-the-clock/draft-grade.ts; lib/mock-draft/server/ create-room.ts, finish-room.ts,
my-rooms.test.ts; app/tools/mock-draft/ room-row.tsx, my-drafts.tsx, my-drafts.test.tsx,
sample-board.tsx, sample-board.test.tsx, room-features.tsx.

The other agent's room and results files were not touched. The "Likely gone" picture in
room-features.tsx was not touched either.

## Checks

- New tests failed before the fixes (5 server, 7 page), and pass now.
- vitest on lib/mock-draft/server, lib/on-the-clock, app/api/mock-draft, app/tools/mock-draft,
  app/mock-draft/new, components/mock-draft/setup and the guard, naming and migration tests:
  99 files, 1771 passed, 8 skipped.
- eslint on the touched files and app/tools/mock-draft: clean.
- npm run typecheck: no errors in these files. Two errors in
  components/mock-draft/teams/teams-view.test.tsx (lines 84 and 85), not touched here.

## Not verified

No browser or screen reader pass. To check: the sample caption row at 360 and 375 px, the My drafts
list as it loads on a phone, and a finished row with a grade (square still at the left).
