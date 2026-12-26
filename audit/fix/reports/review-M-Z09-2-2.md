# Review: M-Z09-2-2 (issues 63, 293, 294, 295, 291)

Verdict: PASS WITH FIXES. All built issues do what their briefs ask and nothing
high was found. Two medium findings should be fixed before the commit.
0 high, 2 medium, 3 low.

## Findings

1. MEDIUM. lib/league-pulse.ts:1603-1604. The changed line has no test.
   lib/league-footprint-sync.test.ts only gained saveFailures: 0 in its mock.
   Failure case: delete "|| captured.saveFailures > 0" and every test still
   passes, while a past season is again frozen without its draft picks. The tests
   in lib/league-draft-selections.test.ts prove the count, not that the league
   sync acts on it.
   Fix: in league-footprint-sync.test.ts, add a past-season case with
   saveFailures: 1 and fetchFailures: 0. Expect capture_error to contain
   draftSelections, no capture_completed_at and no frozen_at in the update, and
   an ok: false footprint result.

2. MEDIUM (accessibility). app/my-beacon/draft-tracker/error.tsx:35-55. Try again
   is wired correctly (router.refresh and reset in one transition), and there is
   a heading, but there is no focus handling.
   Failure case (from reading the code, not run in a browser): the reader presses
   Try again and the read works. The error page, and the button holding focus,
   are removed, so focus falls to the page body with nothing announced. If the
   read fails again, I expect React to mount the error page again, which speaks
   the alert but also drops focus.
   app/error.tsx and the three game error pages have the same gap, so this is the
   site pattern and not a regression.
   Fix here: give the h2 a ref and tabIndex -1, focus it on mount, and remove
   role="alert" so the heading is not spoken twice. That covers the first load
   and a repeat failure. The success case needs a site-wide answer; list it.

3. LOW. lib/league-draft-selections.ts:220-221. The comment says a failed write
   is reported "so the league is not stamped complete or frozen without these
   picks". That is true for the first 3 attempts only. After MAX_CAPTURE_ATTEMPTS
   the draft is filtered out at line 142, the run returns no failures, and a past
   season freezes without it. The brief accepts this limit, and the build report
   states it, but the comment does not. Footprint retries wait 30 s, then 60 s,
   so the 3 attempts can be used within minutes.
   Fix: add "until MAX_CAPTURE_ATTEMPTS is reached" to the comment.

4. LOW. draft-room.tsx:591-597 and lib/draft-tracker/order.ts:99-107. When ADP
   fails and the saved order is ADP, the list is really in overall rank order,
   but the caption, the summary line and the spoken "Board ordered by Sleeper
   ADP." still say ADP. The new notice says ADP ordering does not work, and does
   not say what order is shown. It also names an "ADP column", which a phone
   layout does not have.
   Fix, notice text only: "Draft position (ADP) numbers could not be loaded. The
   ADP order shows players by overall rank until they load. Reload the page to
   try again. Your picks are not affected."

5. LOW. app/my-beacon/draft-tracker/error.test.tsx only checks static text. It
   does not press Try again.
   Fix: with the in-repo DOM harness, press it and expect refresh and reset to be
   called once each, plus the focus check from finding 2.

## Confirmed

- 291, the league-pulse line. It only adds a second way to be "failed".
  result.complete needs draftSelections "ok" (line 1677), and both
  capture_completed_at and frozen_at are written only when complete (1690-1696).
  The core rows are stamped elsewhere and are not touched. A failed Sleeper
  request (null) still counts as fetchFailures; an empty list is still a real
  answer.
- 291, a partly captured draft. If one upsert chunk fails, recordDraftSelections
  returns ok false even with rows written, so picks_captured_at stays null and
  the draft is selected again. The upsert key (draft, pick number) makes the
  repeat safe. This agrees with f012c838, which replaced the "has any ledger
  rows" test with the picks_captured_at stamp.
- 291, the retry happens. An older capture_completed_at is not cleared on a
  failure, but captureIsOwed compares it with last_pulsed_at, so the league is
  still owed a capture after the 15 minute gap. The footprint job returns
  ok: false and the worker retries it.
- 291, zero rows written still counts as an attempt and not a failure, as the
  verifier asked. No other caller builds or reads this result type.
- 63. Both lookups throw inside unstable_cache, so nothing is stored. ADP is
  joined and its failure caught in loadDraftTrackerBoard, outside both caches, as
  the verifier required. A read that worked and found nothing still gives the
  empty answer. The board key moved to v2. The one caller is
  [trackerId]/page.tsx, whose throw reaches the new error page.
- 293. listTrackers and loadTracker have one page caller each, both under the new
  error page. A malformed id returns null before any read, and another reader's
  id returns null through RLS, so both are still not found. Picks and drafts are
  never cached. Null counts are said in words, and zero stays zero when the
  counts were read. In-draft actions do not revalidate the page, so recording a
  pick does not trigger a re-read that could replace the room.
- Error page heading: the layout supplies main and the h1, so h2 is right. The
  text is true for a failed read. It does not claim a pick in flight was saved.
- 294 is already fixed. lib/draft-value/build.ts:202 throws on the date read and
  220 throws on a failed page, before the 50-player check at 260. A thrown read
  also cannot fall through to the second market. New date-read test is real.
- No migration, no guard test or allow list touched, no test weakened. Plain
  ASCII, American English, theme tokens only.
- tsc: clean for the whole project. eslint on the batch files: clean. vitest on
  12 files (draft tracker, draft value build, draft selections, footprint sync,
  capture set): 174 passed. The 2 roster-sheet failures in the build report no
  longer occur.

## Issue 295, what it asks (for checking the other builder's text)

- Both loaders in lib/draft-value/guide-data.ts (loadBoardBuckets and
  loadFormatsWithBoards) return a failed flag.
- When it is set, the page says "The board could not be loaded. Try again in a
  moment." in place of the "no steals" text, and never "That is a real answer,
  not a missing one."
- The guide's written content still shows.
- The BEAM part is left out.

The other builder's uncommitted code meets this. Its flag is per list, its
sentence is "This list could not be loaded just now. Reload the page to try
again.", and the masthead counts say "Not loaded". The wording differs from the
brief and the meaning is the same. The article sections still render. I read only
its diff and the page, not its tests; its own review should cover those.

## Noticed, outside this batch

- lib/source.ts:41-48. getAvailableSources ignores its read error and keeps the
  empty list in process memory. A failed read then makes the draft board page say
  "No source publishes player values for <format> right now", which is false.
- app/my-beacon/draft-tracker/actions.ts:92-98. ownedTracker ignores its error,
  so a failed read during a draft says "That draft is not yours to change."
- lib/league-draft-selections.ts:156. ffbeaconFormatCandidates turns a failed
  read into no candidates, so the picks are saved with no format and the draft is
  stamped captured. For a frozen past season that is permanent.
  ffbeaconFormatCandidatesOrNull now exists and tells the two apart.

## Not checked

- No browser or screen reader check. The focus behavior in finding 2 is read from
  the code.
- npm run verify:idp-invariant was not run. It is owed because
  lib/league-pulse.ts changed.
- No database query was needed or run.
- roster-sheet.tsx and team-rosters.tsx changes belong to another builder and
  were not reviewed. Keep them out of this batch's commit.
