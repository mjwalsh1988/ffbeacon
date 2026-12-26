# Second review: draft room trade analyzer (#133, #134, #292)

Verdict: SMALL CHANGES NEEDED. All ten first-review findings are fixed. The fixes brought in
one medium and four low problems. Nothing high. No third review is needed if only these are changed.

## Findings

1. MEDIUM. app/tools/on-the-clock/trade-analyzer.tsx:93-95 (shownTotal), shown at 854-860 and
   spoken at 485. A side whose only asset is marked "Not counted" shows a board value of 0.
   - Failure: Side A holds only the player Alpha. The other side holds upcoming 1.02,
     projected as Bravo. 1.02 is used on Alpha. Alpha's row on Side A becomes the duplicate,
     so sideSum gives priced 0 and unpriced 0, and shownTotal returns 0. The side shows "0"
     and the region says "Board value: Side A 0, the other side 900."
     This is failure 2 of the first review's finding 2, so it is the case the fix was for.
   - Fix: have sideSum also return how many rows were left out as duplicates. When a side has
     rows and none is counted, show and speak "Not counted" in place of a figure. Keep "No
     market value" for sides that are only unpriced. Add a test with the two rows on opposite
     sides; the present one has both on Side A.

2. LOW. trade-analyzer.tsx:254-266, with lib/signal-check/settings.ts:208. The limit is read
   once, when the room mounts, and is kept for the whole visit. The analyzer stays mounted on
   every view (on-the-clock-client.tsx:3952), so that can be hours.
   - Failure: the admin raises the limit from 12 to 20 during a draft, or the setting is 20
     and that one read fails, which loadSignalCheckSettings turns into its default of 12. A
     member with 15 assets is told "Signal Check grades up to 12" and Run stays blocked until
     the page is reloaded. The server would accept the trade, but is never asked. With the
     live value at 12, equal to the default, a failed read is harmless today.
   - It also sends a server action on every room load, for readers who never open this view.
     Next.js runs actions one at a time, so other room actions wait behind it.
   - Fix: read it when the view is shown (`showing` turns true), and again each time it is
     shown. Keep the last number if a later read fails.

3. LOW. trade-analyzer.tsx:279-293. The change notice can say things that are not true.
   - "The earlier grade was cleared" is also said when there was only an error on screen, or
     a run still in progress, and so no grade.
   - It always ends "Run Signal Check again.", even when Run is now blocked. In a duplicate
     case the notice reads "Remove one to run Signal Check. The earlier grade was cleared. Run
     Signal Check again." The same happens when a side loses its last priced asset.
   - Fix: say "The earlier grade was cleared." only when `report` was set. For a run in
     progress say "The check in progress was stopped." Add "Run Signal Check again." only
     when the refreshed trade can be run.

4. LOW. trade-analyzer.tsx:281 and signal-check-report.tsx:58-62. Focus can be lost when the
   draft moves. The reader is on "Run Signal Check again" after a timeout, another manager
   picks, and a placed pick changes player. dropGrade clears the error, the button goes, and
   focus falls to the page body.
   - Fix: before clearing, if focus is inside the report, move it to runButtonRef, as the
     retry press already does.

5. LOW. Wording and test gaps.
   - trade-analyzer.tsx:548 and actions.ts:178 say "up to 1 assets" at a limit of 1, and
     trade-analyzer.test.tsx:332 asserts it. Use "asset" for 1.
   - No test covers first-review finding 6 (the open dialog following a pick that is made).
     The dialog mock ignores its asset, so storing the finished copy again would pass.
   - No test covers a failed or null limit read. It should leave Run open and state no number.

## The six questions

1. Ten findings: all fixed in the code. The real test gap is finding 6, above.
2. Limit rule. The server uses loadSignalCheckSettings, the same function and the same one
   minute memo as the pipeline. No number is written in this piece; the only 12 is the shared
   default in lib/signal-check/settings.ts.
   - Order: input validation, sign-in, suspension, limit, rate limit slot, then the other
     reads. Right.
   - A failed setting read becomes 12, in the check and in the pipeline alike, never 0 and
     never no limit. A failed loadDraftTradeLimit call states no number, leaves Run open, and
     the server still refuses.
   - loadDraftTradeLimit answers null to signed-out and suspended callers before it reads the
     setting. It takes no input and returns one number that is not private.
3. One player once. Counting twice is closed on add (list and board) and after a refresh.
   - Generic future picks never match, so two 2027 firsts still work. Unpriced assets never
     match each other. A player taken by a pick outside the trade counts once.
   - Blocked member: the sentence beside Run names both rows and says to remove one. Both rows
     have a Remove button, and the pick can also be removed on the board. Always recoverable.
   - Known effect, no change asked: an unmade pick that is only PROJECTED as a player in the
     trade is also refused, or blocks Run. The pick would be priced as him, so this follows
     the first review's rule.
4. Accessibility. The change region is always rendered, empty and sr-only, so it can announce.
   The blocked Run button stays in the tab order (aria-disabled) and is described by the
   visible reason. Remove buttons are 44 px. Each figure is one text node. The row detail now
   wraps on a phone, where it was cut off before. Open point: finding 4.
5. Tests. The limit test runs the real pipeline at 8 and 12, at the limit and one over. No
   existing test was weakened. The signed-out mock only gained the new action. No guard test
   or allow list is changed.
6. Text. No character outside ASCII anywhere in the two on-the-clock folders. American
   spelling. Open points: findings 1, 3 and 5.

Also checked: notCountedNote is already in HEAD with the same behavior, so this piece can be
committed before or after the trade builder piece. The old cap of 48 raw entries is gone; the
framework's request size limit bounds the parsing, and the limit is checked before a slot is used.

## Checks run
- npx tsc --noEmit -p . : clean.
- npx eslint on the six changed source files: clean.
- npx vitest run, seven files: 77 passed.

## Not done
- No browser or screen reader check. The findings are code traces; I did not run them as tests.
- No database query. The live limit of 12 is from the first review.
