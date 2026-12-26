# Build report: M-Z08-2-1 (issues 120, 286, 121, 124, 284)

None of the briefs is about the removed trade builder. All five were still open.

## 120 Removing a saved trade before the Saved list loaded
- components/trade-finder.tsx: the saved list is updated only when it has been
  fetched; otherwise it stays null and the Saved tab still loads it. The
  announcement is chosen from what is left (list, or saved keys).
- Tests: two in components/trade-finder.choices.test.tsx.
- No new sentences.

## 286 Busy message promised a rerun
- components/trade-ideas/evaluation-states.tsx: "You have run a lot of
  evaluations in the last minute. Wait a minute, then press Try again."
- The only caller that shows the default body passes retryHref, so the button
  is there. Test in components/same-page-controls.test.tsx.

## 121 Wrong reason for missing playoff odds
- 3a9edf08 had already replaced the season-over sentence with "We could not
  simulate the season.", which gave no reason.
- components/trade-ideas/trade-verdict.tsx now uses simulationGapSentence from
  lib/trade-impact/reasons.ts on the season and their-side odds tiles.
- reasons.ts has a chopped case. It also changes the chopped league caveat in
  the Reasons list, which said the league had no remaining games.
- Sentences: "A chopped league has no playoffs, so there are no playoff odds to
  show." and, on a chopped survival tile with no figure, "We could not work out
  survival odds for this week."
- components/trade-ideas/trade-outcome.tsx keeps its own wording (unchanged).
- Tests in trade-verdict-gaps.test.tsx. One old assertion that pinned "We could
  not simulate the season." now expects the not-built reason.

## 124 Two value gap percentages
- trade-verdict.tsx: the Gap tile takes percentage and direction from the call's
  own outcome (share of both sides, adjusted totals). 6000 for 4000 now reads
  20% in both places.
- Tile sub lines: "Your way", "Their way", "About level" (was "Dead level", now
  used under the call's 3% even margin).
- Shown only when the totals were adjusted: "The gap includes an adjustment for
  package size, so it does not come straight from Value in and Value out."
- Tests in trade-verdict-gaps.test.tsx.

## 284 Failed comparison reads
- lib/beacon-breakdown.ts: a failed players read throws. Failed value, trend,
  rank and finish reads are returned in failedReads.
- lib/breakdown/load-extras.ts: projections, reliability, draft position and
  value history failures go to a new optional onReadFailed argument. A failed
  half of the reliability weeks read draws no weeks.
- lib/breakdown/types.ts: BreakdownRead, its labels, affectsEdge.
- lib/breakdown/league-mode.ts: a failed league read returns a notice, no
  throw, and claims no rate limit slot.
- app/tools/who-should-i-start/page.tsx: catches the comparison load so the
  start or sit board stays. Names what failed. Withholds the head to head when
  any figure it weighs failed. Replaces the Projections or Reliability tab when
  its read failed. Leaves market figures and recent form off the cards when
  their reads failed.
- app/api/og/breakdown/[a]/[b]/route.tsx: draws "Comparison unavailable" in
  place of naming a leader from partial figures.
- Verifier checks: BEAM is removed. The page was the one uncaught caller.
- Sentences:
  - "We could not load that league just now. The general comparison is below.
    Reload the page to try again."
  - "The player comparison could not be loaded. Reload the page to try again."
  - "Some figures could not be loaded: <list>. A blank here does not mean we
    have no data. Reload the page to try again." (list words: values, value
    trends, rankings, season finishes, projections, reliability, draft position,
    value history)
  - "The head to head is not worked out because some figures did not load.
    Reload the page to try again."
  - "Projections could not be loaded. Reload the page to try again."
  - "Reliability could not be loaded. Reload the page to try again."
- Tests: new lib/breakdown/read-failures.test.ts, plus cases in
  league-mode.test.ts and who-should-i-start/page-reader.test.tsx.

## Files outside the batch list
load-extras.ts (M-Z08-2-2), reasons.ts (M-Z08-3-1) and the Who Should I Start
page (M-Z10-2-1) are starting files of batches the handoff lists as not started.
Their builders should start from these changes.

## Checks
- vitest: components/trade-ideas, trade-finder, same-page-controls,
  lib/trade-impact, lib/league-relay (560 passed); lib/breakdown,
  app/tools/who-should-i-start, app/api/og (438 passed).
- eslint on the changed files: clean.
- tsc: no errors in these files. Errors from other builders' unfinished work
  were present elsewhere (admin would-you-rather page, bottom-sheet.tsx,
  ranking-boards/settings.ts and several tests).
- Not checked in a browser or with a screen reader.

No DATABASE STEP. No DASHBOARD STEP.

## Noticed, not fixed
- Who Should I Start also reads trade history, the stats tab and (on the start
  or sit board) players and values through other loaders that this brief does
  not cover.
- lib/league-relay/trade-writeup.ts has a third copy of the odds reason wording.
- loadDefenseSplits was not checked for how it treats a failed read.

## Review fixes (review-M-Z08-2-1.md, findings 1 to 8, all applied)

1. A load failure on the share image is 503 with no-store. Other refusals keep
   404 and the short cache. New route.test.tsx beside the route.
2. An empty source or format list counts as failed values, trends, ranks and
   value history. A clock with no season or graded season reports projections or
   reliability. lib/source.ts is untouched.
3. A failed reliability read, or a comparison that did not load, hands the cards
   a failed form. The Market tab is told which reads failed. New sentences:
   - "Recent form could not be loaded."
   - "Value history could not be loaded. Reload the page to try again."
   - "Could not be loaded" (a Market tab figure whose read failed)
4. The saved list is filtered with a functional update. Test added.
5. A failed matchup read (loadDefenseSplits) is caught and reported as
   projections; the rest of the comparison stays. The comment is now true.
6. trade-outcome.tsx uses simulationGapSentence. Its season strip now says one of:
   - "The projections for the rest of this league are being rebuilt on a new
     projection source, so the odds figures are unavailable for now."
   - "The projections for the rest of this league are out of date, so the odds
     figures are unavailable for now."
   - "Projections for every team in this league are not built yet, so the odds
     figures are unavailable for now."
   - "This league has no remaining games, so the odds figures are unavailable."
7. The package note now reads: "The gap includes an adjustment for package size,
   so it does not come straight from Value in and Value out. The value totals at
   the top of the page include the same adjustment."
8. affectsEdge has a direct test.

Checks: vitest on the batch areas 72 files, 1013 tests passed; eslint clean; tsc
has one error, in lib/signal-scout/route-helpers.ts (another batch).
