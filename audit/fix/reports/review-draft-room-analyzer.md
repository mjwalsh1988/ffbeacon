# Review: draft room trade analyzer (#133, #134, #292, assets past 12 a side)

Verdict: CHANGES NEEDED. #134 and #292 do what their briefs ask. #133 works, with one
double-count gap. The "assets past 12 a side" part does not work as reported: a side of 13
or more still gets no grade.

## Findings

1. HIGH. app/tools/on-the-clock/actions.ts:45 and 152-157, with lib/signal-check/pipeline.ts:61-69.
   The new limit of 60 is never reached. analyzeManualTrade runs runPipeline, which
   refuses a side longer than settings.maxAssetsPerSide. The live row
   signal_check_max_assets_per_side in beacon_settings is 12 (read from the database during
   this review), and the code default is also 12.
   - Failure: 13 picks on one side. The action accepts them, uses a rate limit slot, and
     the answer is "Each side is limited to 12 assets." At 61 the same button says "A side
     can hold up to 60 assets." The two sentences contradict each other.
   - Nothing is silently dropped any more, so the wrong grade is gone. But the report's
     "every asset up to it is graded" is false.
   - The test "grades every asset on a side longer than twelve" (actions.test.ts:123) mocks
     both the parser and the pipeline, so it cannot see this. It only shows 20 assets reach
     the parser.
   - The comment removed from actions.ts said the pipeline enforces the limit again.
   - Fix, either: (a) keep the admin setting as the one limit, read it after the free
     checks, refuse in one sentence that uses that number, and show the limit before Run
     is pressed; or (b) if 60 is wanted here, pass a limit into analyzeManualTrade and
     runPipeline for this caller only. (a) is the smaller change and matches the public
     calculator. Add a test that runs the real pipeline with 13 assets. Correct the report
     and do not put "up to 60 are graded" in the commit message.

2. MEDIUM. lib/on-the-clock/placed-assets.ts:30-34 (refKey), used at trade-analyzer.tsx:246-250.
   One player can be counted twice. In a rookie draft a player can be placed as a player
   and also as the pick that took him. The keys are player-X and pick-N, so nothing
   matches them.
   - Failure 1: add rookie Alpha to side A as a player. Alpha is then drafted at 1.04. Add
     1.04 from "Made picks" to side A. Side A totals and grades Alpha twice.
   - Failure 2, with no action by the reader: side A holds player Alpha, side B holds
     upcoming 1.02 projected as Bravo. 1.02 is used on Alpha. The refresh correctly turns
     B into Alpha, so Alpha is on both sides.
   - Alpha placed as a player also keeps showing as an available rookie after he is
     drafted, because the player branch reads the full board.
   - Part of this existed before (a player plus the pick projected as him). It is the same
     fault as the duplicate half of #133, and the refresh now makes it happen by itself.
   - Fix: treat two placed assets with the same signalCheck.playerId as the same player.
     Refuse the second on add, with a sentence. When a refresh causes it, keep both rows
     and say in words that the player is in the trade twice, and block Run until one goes.

3. MEDIUM. app/tools/on-the-clock/trade-analyzer.tsx:473-476.
   The new "Trade updated" live region has empty:hidden, which is display:none while it is
   empty. A display:none element is not in the accessibility tree, so the region appears
   at the same moment as its text. That is the case this file's own comments say usually
   does not announce. The comment on line 473 says the opposite. This is the announcement
   the #133 verifiers asked for, and this is the only empty:hidden in app or components.
   - Failure: a placed pick changes player and the grade disappears, and a screen reader
     may say nothing about why. The totals region may speak, but it does not name the
     change.
   - Fix: remove empty:hidden and keep the region rendered at all times. Handle the gap
     with layout, for example by putting it inside the header block or giving it a
     minimum height. Do not add a second sr-only copy of the text. The fake DOM test
     cannot catch this, because it has no CSS.

4. MEDIUM. app/tools/on-the-clock/trade-analyzer.tsx:752-757.
   The dropdown still shows an unpriced pick as zero: "1.05 - Deep Sleeper (0, est.)". The
   same pick reads "No market value" once added. lib/on-the-clock/trade-analyzer.ts:314 and
   344 give value 0 for both the made and the upcoming case. It existed before this piece,
   but it breaks the null value rule in the component this piece changed for that reason.
   - Fix: carry an unpriced marker on TradeItemOption and print "no market value" in place
     of the figure.

5. LOW. lib/on-the-clock/placed-assets.ts:43-45.
   When an upcoming pick is used on a player with no value, the notice names only the new
   player: "1.01, Deep Sleeper can no longer be priced, so it is not counted." The reader
   placed "1.01, Alpha", never heard of Deep Sleeper, and he was never priced.
   - Fix: when the label also changed, say "1.01, Alpha is now 1.01, Deep Sleeper, which
     has no market value and is not counted."

6. LOW. app/tools/on-the-clock/trade-analyzer.tsx:154, 358 and 660.
   The add dialog keeps a finished copy of the asset, the same pattern #133 removes from
   the trade. If the pick is made while the dialog is open, it offers the old player and
   value, and can add a pick that the dialog itself would refuse as unpriced. The trade
   corrects it after adding, as the builder says.
   - Fix: store the overall number and resolve it from resolveContext on render.

7. LOW. app/tools/on-the-clock/signal-check-report.tsx:54-62.
   "Run Signal Check again" shows for every error, including ones a retry cannot fix: the
   asset limit, signed out, suspended, feature off. Each asset limit retry also uses a
   rate limit slot.
   - Fix: show the button only for a timeout, a lost connection and the "try again"
     refusals.

8. LOW. app/tools/on-the-clock/trade-analyzer.tsx:396.
   notCountedNote is called with an invented sum ({ total: 0, priced: 1, unpriced }),
   which turns off its own rule that a side with no price at all is not mentioned again.
   The announcement can be "Side A no market value ... 1 asset with no market value is not
   counted." The import and the output text are otherwise correct, and the module adds only
   a small URL helper to this chunk.
   - Fix: pass one real sum per side. Also show the note beside the side totals: before a
     grade it is only in a hidden region, though each unpriced row does say so on screen.

9. LOW. Test gaps in trade-analyzer.test.tsx and placed-assets.test.ts.
   - The dropdown duplicate check has no test. The harness passes options: [], while the
     report says the dropdown is covered.
   - No test for a value-only change ("is now valued at"), for a player or future pick
     through a refresh, or for a change made while another view was open.

10. LOW. Leftovers.
    - lib/on-the-clock/trade-analyzer.ts:392 and its test at line 344 still describe
      usedIds, which is gone.
    - resolveSide in trade-assets.ts still has no caller outside its test, and it is the
      function both verifiers warned against. Remove it or say so in its comment.

## Checked and correct
- #133: each reference is resolved again on every refresh. A lost asset stays, with a
  reason. An unchanged refresh keeps the grade, and changes made while the view was closed
  are applied when the reader comes back. The effect settles and does not loop.
- #134: every add, remove, reset, run and draft change raises the request number and clears
  the loading flag. The finally block clears it only for the current request.
- #292: rejection and a 30 second timeout both end the loading state. The server action
  queue limit the builder describes is real, and it also applies after an edit: a new run
  waits behind the old request, and its 30 seconds include that wait. A route handler is
  the full cure. I would not hold this piece for it.
- Pick value: a made pick is the player taken, an unmade pick is the shared ADP simulation,
  a future pick is the published value. Trade History pricing is untouched.
- Format: resolved on the server from the cached league by detectLeagueFormat, not
  resolveLeagueContext by name. That was so before this piece.
  lib/league-value-format-rule.test.ts exists to hold the two to the same board. A failed
  read stays "unread".
- No Sleeper request was added and nothing new is cached.
- Names on controls, focus on retry, and 48 px and 44 px targets are right in the code. No
  new color is hardcoded.
- ASCII only in the seven files. No guard test or allow list is in this piece's files. No
  existing test was removed or weakened.

## Checks run
- npx tsc --noEmit -p . : clean.
- npx eslint on the seven files: clean.
- npx vitest run, six files in two runs: 34 passed and 15 passed.
- One read-only database query, for the asset limit setting.

## Not completed
- No browser or screen reader check. Finding 3 is from the CSS and how live regions
  behave, not from a listening test.
- Findings 1 and 2 are code traces (1 with the live setting). I did not run a real 13
  asset trade or a live draft.
