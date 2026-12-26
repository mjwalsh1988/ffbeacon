Review: M-Z08-3-1 (issues 287, 128, 289, 126, 288, 127, plus the unread grade fix)

Verdict: fix findings 1 to 3 before commit. No high finding. 126, 127, 289 and the
unread grade fix do what their briefs ask. 287, 128 and 288 are built but each leaves
one untrue or unsound case.
Count: 0 high, 3 medium, 8 low.

## Findings

1. MEDIUM. A league in its playoffs is told it has no remaining games (288).
   lib/trade-impact/evaluate.ts:732 and lib/trade-impact/reasons.ts:813.
   `upcoming` holds regular-season weeks only, so "schedule stored and upcoming empty" is
   true from the first playoff week. The brief allows end-of-season wording only when the
   league is finished or its stored weeks are all played.
   Case: UpHung Beast FF (1398139014199918592): post_season, playoffs start week 15,
   week 16 stored with 12 paired rows and not final. The cause is "season-over", so the
   caveat, the three odds tiles and the season strip say "This league has no remaining
   games, so the odds figures are unavailable." The same sentence reaches Discord through
   impact.caveats. 218 stored 2026 leagues are in post_season now. The wording predates
   the batch, but it is what 288 asks to correct.
   Fix: keep "season-over" for seasonComplete or no unplayed stored week at all. For the
   playoffs add a cause, or change only the last sentence of simulationGapSentence to
   "No regular season games are left, so the odds figures are unavailable." Keep the
   "there is no season left to measure" text, which trade-verdict.tsx strips by match,
   for a season that is over.

2. MEDIUM. When every league fails, the page says "No trade found in the leagues that
   loaded." although none loaded (287). components/trade-finder.tsx:599-601 and 1817.
   Case: Sleeper is down, getNflState answers null, and all four leagues throw at
   lib/trade-finder-data.ts:396. This is the outage the issue describes. The new
   component test pins it (examined 2, failed 2).
   Fix: when failed equals examined, say only the failed sentence, with a heading such as
   "Your leagues could not be loaded." Correct the test and add a partly failed one.

3. MEDIUM. The projection window ignores the league's own last week (128).
   lib/trade-finder-data.ts:404-407 and 602, and loadProjectedPoints at 164.
   The cap is the constant 18 and the window always runs six weeks. Nothing reads the
   league's playoff field, round type or final week, although playoffWeekCount
   (lib/power-pulse/simulate.ts:173) and loadLeague hold them.
   - Playoffs ending in week 18: right. "Fun" (1314529016186687488) starts in week 16 with
     5 teams, three rounds, weeks 16 to 18. It has no Power Pulse row, so the old code
     started at week 1 and the new code starts at 16.
   - Playoffs ending in week 17: wrong at the end. UpHung Beast FF starts in week 15 with
     6 teams, weeks 15 to 17. Its window is 16 to 21, and stored projections exist for 16,
     17 and 18, so week 18 is averaged in although the league never plays it. Raw PPR
     projections, roster 1: Joe Burrow is 23.63, 24.02, 20.39. The page's window gives
     22.68, his real two weeks give 23.83. Croskey-Merritt is 9.50 against 8.58.
     After week 17 the cap makes the whole figure week 18 (Burrow 20.39) until the league
     is marked complete.
   The week 18 tail predates the batch. The start cap is new, and it was reported as a
   deliberate choice without this case.
   Fix: work out the final week once from the league's settings (playoffWeekStart plus
   playoffWeekCount minus 1, at most 18) and cap both ends of the window with it. Decide
   what a week 17 league shows in week 18: no lineup figure is the honest answer. A
   chopped league needs its own final week. Test both league shapes.

4. LOW. Discord says the same thing twice. lib/league-relay/trade-writeup.ts:386-403 adds
   its own odds caveat and then all of impact.caveats, which holds simulationGapSentence.
   Case "not-started": "This league has no schedule yet, so the odds are not modeled yet.
   This league has no schedule yet, so the odds figures are unavailable for now." The
   doubling predates the batch; the new sentences are close to word for word. Fix: leave
   the shared sentence out of the carried caveats.

5. LOW. No test covers the changed Discord wording or the new weeks note in
   trade-verdict.tsx:276-284. Neither test file was changed. Add one case per new cause
   and one for chopped.

6. LOW. Failed leagues from an earlier part of the walk are forgotten.
   components/trade-finder.tsx:595-604. Eight leagues: the first search has one failure,
   the second has none and finds nothing. The page then says "No trade to suggest across
   your leagues right now." and the retry button is gone. Fix: hold the failed count
   until the walk wraps, or soften the last sentence.

7. LOW. Focus after removing the last readable bookmark when others were skipped.
   components/trade-finder.tsx:821 asks for focus on the empty block, which line 1632 no
   longer renders when savedSkipped is above 0. The safety net at 475 sends focus up to
   the filters heading. It is not lost, but it leaves the saved list. Fix: put the ref and
   tabIndex -1 on the skipped notice.

8. LOW. An empty paragraph is rendered for a chopped league with no weeks left.
   components/trade-ideas/trade-verdict.tsx:275-284. Fix: skip the paragraph.

9. LOW, predates the batch. saveSuggestion and removeSavedSuggestion claim no rate limit
   slot (app/actions/trade-finder.ts:694, 724), and saveTrade ignores a failed count
   (lib/trade-finder-saves.ts:315), so the limit of 100 is skipped when that read fails.
   Not in the six briefs. Separate item.

10. LOW, predates the batch. The Power Pulse age check runs after the evaluation slot is
    claimed, not before. app/actions/trade-impact.ts:149 claims, then
    evaluateValidatedTrade reaches readCachedWeekly (lib/trade-impact/load.ts:220). A
    reader told to reload has spent a slot. The expected order in the review task does not
    match the code, and no brief here asks for it. Separate item if wanted.

11. LOW, predates the batch. lineupSpan (lib/trade-impact/evaluate.ts:950-955) cuts the
    printed weeks at the regular season while the average does not stop there. In week 14
    with playoffs from week 15 the page says "averaged over week 14" for a figure built
    from weeks 14 to 18. Best fixed with finding 3.

## Answers to the special points

1. Retry page: holds. app/leagues/[league_id]/trade-ideas/page.tsx:156 returns "failed"
   for any sync failure except not found, and line 299 shows LeagueLoadError.
2. Week cap: finding 3. The season simulation itself takes the shared rules through
   leagueSimOptions(world.league), and projected wins, playoff odds and title odds start
   from Power Pulse's cached figures. Neither is recomputed for the "before" value.
3. The out-of-date sentence still tells the reader to reload the Power Pulse page. The age
   check order is finding 10. I ran buildTradeReasons, buildTradeCaveats and
   buildTradeOutcome in a scratch script with an unread grade and all eight cause values:
   no Signal Check reason, no blank, and no 0 for a missing figure. Nothing calls a
   team figure WAR.
4. Saves: the user id comes from the session. Live policies are own rows only, and the
   three account_is_active policies are restrictive, so they narrow access. Reads stop at
   100 rows. A failed save is announced and the card stays. No limit slot: finding 9.
5. Sleeper calls all go through lib/sleeper.ts. One press reads at most 4 leagues out of
   at most 60. Fresh leagues cost at most one shared NFL state call. From reading the
   code, a stale league costs about 15 calls and a first full history about 45, so a press
   is roughly 60 and at worst about 180, against a burst of 120 and 600 a minute.
   These are estimates, not measured. A failed league read is counted and logged, and
   this path caches nothing.
6. trade-writeup.ts: two new causes get their own sentence and a chopped league gets no
   odds caveat. Nothing blank can post. The untrue playoff sentence (finding 1) and the
   doubled one (finding 4) can.
7. The retry button has a name, keeps focus while pending, and uses the shared button
   class. New sentences go through the existing live region and are visible at every
   width. trade-verdict.tsx: the simulationCause line in offseasonOutcome and the
   weeksConsidered note are this batch's. The `impact.grade?.unread` branch in ValueBody
   is M-Z08-2-2's. The file is coherent and the two do not overlap.
8. Both chopped items are separate. Brief 127 covers only the odds note and its Discord
   and page copies. Brief 128 mentions an old Power Pulse row only for the window start.
   Neither covers survival odds from an old row or a two-team cut. The two-team cut
   concerns few leagues: 16 of 638 live chopped leagues have 30 or more teams. I did not
   count leagues by their actual cuts per week.

## Confirmed

- 126: value, direction and their-side reasons all use the call's figure. valueDelta
  stays plain for the Value tab and Discord. The roster share is dropped when adjusted.
- 127: no caveat for a chopped league on the page or in Discord.
- 128: the start is the later of the current week and the week after the last scored one,
  and lineupWindow uses the same start.
- 289: a failed read is null, logged, and answered as an error. Skipped bookmarks are
  counted. loadSavedKeys still fails softly.
- 287: `failed` is separate from `unreadable`, and the component accepts its absence.
- The evaluate-grade fixture change is sound: a league with no schedule rows is no longer
  "over", so the fixture had to say it is finished. No pinned value was weakened, and no
  guard test was touched.
- npx tsc --noEmit -p . is clean. vitest for the six named areas: 60 files, 923 tests
  passed.

## Not checked

- Browser, screen reader, rendered target sizes, full suite, build and lint.
- The worked example uses raw stored PPR projections, not the league's own scoring or the
  adjusted model.
- Live Sleeper call counts.
