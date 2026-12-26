# Build report: M-Z09-2-2 (issues 63, 293, 294, 295, 291)

## 63 Draft Tracker board cached an empty answer after a failed read. Built.

- lib/draft-tracker/board.ts: a failed latest-season read and a failed ADP date
  read now throw. ADP is no longer joined inside the cached board. It is joined
  in loadDraftTrackerBoard, outside both caches, and a failed ADP read is caught
  there (the verifier's point). Cache key bumped to draft-tracker-board-v2.
- lib/draft-tracker/types.ts: DraftTrackerBoard.adpFailed (optional).
- draft-room.tsx and available-players.tsx: the failure is said in words.

New text:
- "Draft position (ADP) numbers could not be loaded, so the ADP column is empty
  and ordering by ADP does not work. Reload the page to try again. Your picks
  are not affected."
- Hidden cell text: "ADP could not be loaded"

## 293 Saved draft looked empty or missing. Built.

- lib/draft-tracker/store.ts: loadPicks, loadTracker and listTrackers throw on a
  failed read. A counts-only failure returns null counts. A malformed or foreign
  id still returns null, so it is still not found.
- app/my-beacon/draft-tracker/page.tsx: null counts are said in words.
- app/my-beacon/draft-tracker/error.tsx (new). It has no main or h1 because the
  My Beacon layout supplies both.

New text:
- "The pick counts could not be loaded."
- "Draft Tracker could not be loaded"
- "This is a loading problem. Your saved drafts and picks have not been deleted.
  Try again in a moment."
- "Reference code:", "Try again", "Go to the home page" (same as app/error.tsx)

## 294 Partly failed market read. Already fixed, no code change.

lib/draft-value/build.ts, loadMarketSnapshots: the date read throws (line 202)
and a failed page throws (line 220), so a partial map cannot reach the 50-row
check and there is no silent switch to the second market. Added a test for the
date read; the failed page already had one. The retry helper the brief mentions
under Risk was not added.

## 295 Draft guide said "no steals" on a failed load. Not edited here.

Another builder (by the batch list, M-Z12-2-1, issue 74) changed
lib/draft-value/guide-data.ts and
app/guides/fantasy-football-draft-guide/page.tsx while I was working, and added
lib/draft-value/guide-data.test.ts. Their change does what 295 asks: a failed
flag from both loaders, the written guide still shows, and the masthead says
"Not loaded". The sentence differs from the brief: "This list could not be
loaded just now. Reload the page to try again." Check it in their review. The
BEAM part is left out.

## 291 Failed pick save reported as success. Built.

- lib/league-draft-selections.ts: new saveFailures count for result.ok false and
  for an unexpected error. Zero rows written is still not a failure.
- lib/league-pulse.ts: one line, saveFailures marks draftSelections failed.
- lib/league-footprint-sync.test.ts: mock gained saveFailures: 0.
- lib/draft-selections.ts needed no change.
- Known limit (verifier): after 3 failed attempts the draft is filtered out and
  the league can still freeze without it.

## Database steps

None.

## Tests and checks

- Added: lib/draft-tracker/board.test.ts, lib/draft-tracker/store.test.ts,
  app/my-beacon/draft-tracker/error.test.tsx; cases in
  lib/league-draft-selections.test.ts and lib/draft-value/build.test.ts.
- vitest on lib/draft-tracker, lib/draft-value, app/my-beacon/draft-tracker and
  the three league capture test files: 241 passed, 2 failed. Both failures are
  in [trackerId]/roster-sheet.test.tsx, another builder's new file.
- eslint on my files: clean.
- tsc: errors only in files I did not touch: how-ff-beacon-works/page.test.ts,
  components/bottom-sheet.tsx, lib/home-content.test.ts,
  lib/lost-connection.test.tsx.
- npm run verify:idp-invariant not run (lib/league-pulse.ts changed, one line).
  Not checked in a browser or with a screen reader.

## Noticed, not fixed

- lib/draft-value/build.ts: the projection season read ignores its error and
  falls back to the current year. The player_value_trends read per format is not
  paged, and the pool is near the 1000-row cap.

## Review fixes (review-M-Z09-2-2.md)

1. lib/league-footprint-sync.test.ts: two cases with saveFailures 1 (past
   season: draftSelections failed, no completed or frozen stamp; footprint
   result ok false). Both fail with the league-pulse condition removed and pass
   with it.
2. draft-tracker/error.tsx: focus moves to the h2 (tabIndex -1) when the page
   appears, and role="alert" is gone. No sentence changed.
3. lib/league-draft-selections.ts: the comment names the MAX_CAPTURE_ATTEMPTS
   limit.
4. draft-room.tsx notice, changed to: "Draft position (ADP) numbers could not be
   loaded. The ADP order shows players by overall rank until they load. Reload
   the page to try again. Your picks are not affected."
5. draft-tracker/error.test.tsx now mounts the page, checks focus, presses Try
   again and expects one refresh and one reset.

Also fixed, from "Noticed, outside this batch": actions.ts ownedTracker ignored
its read error. A failed read now says "That did not save. Try again." (an
existing sentence, now also shown for this case, delete included). A draft that
is not the reader's keeps "That draft is not yours to change." or "That draft is
not yours to delete." New test: draft-tracker/actions.test.ts.

Checks: vitest on the batch folders and league capture files 247 passed; tsc and
eslint clean.

Noticed, not fixed:
- app/error.tsx and the three game error pages have the same missing focus.
- After a successful Try again, focus falls to the body. Needs a site-wide
  answer.
- lib/source.ts getAvailableSources keeps an empty list after a failed read.
- lib/league-draft-selections.ts: ffbeaconFormatCandidates turns a failed read
  into no candidates, so picks are saved with no format and stamped captured.
  Not a Draft Tracker file.
