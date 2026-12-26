# Build: draft room trade analyzer (#133, #134, #292, side limit)

Built on the On The Clock code as committed in f012c838. Nothing committed.

## #133 A placed pick follows the draft
- lib/on-the-clock/placed-assets.ts (new): refKey and refreshPlaced. A placed asset is
  resolved again from resolveContext on every refresh. resolveSide is not used, so nothing
  is dropped. One that no longer resolves stays, with "No longer priced on this board" and
  "No market value".
- Duplicates are matched on the reference, so a current pick is one pick by overall number,
  made or not. This covers the dropdown and the board.
- A grade is cleared only when what is graded (player or pick sent, or value) changes. An
  unchanged refresh keeps it.
- Trade History pricing is untouched. The analyzer still uses resolveDraftAsset (made pick
  is the player taken, future pick is the projection or published pick value).

## #134 Old answers
- A request number is raised on every add, remove, reset, run and draft change. A stale
  answer is ignored and the loading flag is cleared by the same change.

## #292 Running forever
- 30 second limit, try/catch/finally, a failure message and a "Run Signal Check again"
  button. Focus moves to the main Run button when it is pressed.
- Limit of this design: a server action cannot be aborted, and Next.js runs actions one at a
  time. If a request truly hangs (not fails), a retry can wait behind it and time out too
  until the browser gives up on the first. A route handler with an abort signal would remove
  that; not built.

## Assets past 12 a side
- actions.ts: the limit is now 60 and every asset up to it is graded. A side over it is
  refused with a sentence. An unreadable entry refuses the trade in place of being skipped.
  The old "over 48 becomes empty" path is gone.
- Unpriced assets use the live league builder's own notCountedNote (imported from
  components/trade-builder/league-trade-assets.ts, not edited). It shows in the report and
  is spoken with the totals and the verdict.
- Related and fixed with it: a side with only unpriced assets could be graded as giving up
  nothing. Run is now blocked with a sentence. An unpriced row and side total show words,
  not 0.

## The grade
Unchanged: analyzeDraftTrade still returns analyzeManualTrade's view.

## New or changed visitor-facing sentences
- "We could not reach Signal Check. Try again. If it keeps failing, reload the page, which clears this trade."
- "Signal Check did not answer within 30 seconds. Try again."
- "Run Signal Check again" (button)
- "A side can hold up to 60 assets. Remove some and run it again."
- "Each side needs at least one asset with a market value."
- "No market value"
- "No longer priced on this board"
- "Trade updated. " followed by one or more of:
  - "{old label} is now {new label}."
  - "{label} is now valued at {value}."
  - "{label} can no longer be priced, so it is not counted."
  - "{label} has no market value."
  - "The earlier grade was cleared. Run Signal Check again."
- "1 asset with no market value is not counted." / "N assets with no market value are not counted."
  (replaces "N assets could not be priced and were left out of this analysis.")

## Checks
- npx vitest run (5 files: trade-analyzer, actions, signed-out-callbacks, placed-assets,
  trade-assets): 38 passed.
- npx eslint on changed files: clean. npx tsc --noEmit -p .: clean.
- Not checked in a browser or with a screen reader. No review sub-agents run.

## Database step
None.

## Coordinator note
The analyzer now imports notCountedNote from the live league builder's helper. If the
trade builder rewrite renames or moves that file, this import has to follow it.

## Noticed, not fixed
- The add dialog on the board holds the asset as it was when opened. If the pick is made
  while it is open, it shows the old projection; the trade corrects it right after adding
  and announces the change.
- The trade totals region and the existing view.hasMissingValues sentence were left as is.

# Review fixes

All ten findings applied. The "up to 60 assets" claim in the #Assets section above is
withdrawn: there is no 60 limit, and it must not go in a commit message.

1. Limit. actions.ts: the 60 limit is gone. The admin setting
   (loadSignalCheckSettings().maxAssetsPerSide, the pipeline's own read) is checked after
   the free checks and before the rate limit claim. New loadDraftTradeLimit server action
   (signed in, not suspended) gives the room the number; trade-analyzer.tsx states it
   beside Run, blocks a longer side and says why. Only assets with a market value count,
   which is what the pipeline receives. The mocked "longer than twelve" test is replaced
   by tests that call the real runPipeline at limits 8 and 12. The pipeline is unchanged.
2. Double count. placed-assets.ts: samePlayer and duplicatePlayers. A second reference to
   one player is refused on add. When a refresh causes it, both rows stay, the pick counts,
   the player row reads "Not counted" (board total, request and estimate notice leave it
   out), the change is announced and Run is blocked until one is removed.
3. trade-analyzer.tsx: the "Trade updated" region is sr-only while empty, never
   display: none.
4. lib/on-the-clock/trade-analyzer.ts: TradeItemOption.unpriced; the dropdown prints words.
5. placed-assets.ts: a renamed pick with no value names both the old and new player.
6. trade-analyzer.tsx: the dialog stores the pick number and resolves it on render. It
   remounts when the player changes, so it is read again and keeps focus.
7. actions.ts returns retry; signal-check-report.tsx shows "Run Signal Check again" only
   for a timeout, a lost connection or a "try again" refusal.
8. trade-analyzer.tsx: notCountedNote gets one real sum per side, and each side shows its
   note under the total.
9. Tests added for the dropdown refusal and unpriced option, duplicates, the limit, no
   retry, a value-only change, a change while off screen and the empty live region.
10. usedIds comments rewritten (trade-analyzer.ts and its test). resolveSide kept, with a
    comment saying not to use it on a built trade (trade-assets.ts).

signed-out-callbacks.test.tsx: its actions mock gained loadDraftTradeLimit.

## New or changed visitor-facing sentences
- "Signal Check grades up to {N} assets on each side."
- "{Your side | The other side | Side A} has {count} assets with a market value. Signal Check grades up to {N} on each side, so remove {count - N} to run it."
- "Signal Check grades up to {N} assets on each side. Remove some and run it again." (server)
- "{label} was not added. That player is already in the trade as {other label}."
- "{label} is the same player as {other label}, so it is counted once. Remove one to run Signal Check." (change notice)
- "{label} is the same player as {other label}. Remove one to run Signal Check." (beside Run)
- "Same player as {other label}" and "Not counted" (on the row)
- "{old label} is now {new label}, which has no market value and is not counted."
- "no market value" (dropdown, in place of the figure)
- Removed: "A side can hold up to 60 assets. Remove some and run it again."

## Checks
- npx vitest run app/tools/on-the-clock lib/on-the-clock: 61 files, 683 tests passed.
  lib/account-tracking/suspension-coverage.test.ts passed in an earlier run.
- npx tsc --noEmit -p . : clean. npx eslint app/tools/on-the-clock lib/on-the-clock: clean.
- Not checked in a browser or with a screen reader.

## Noticed, not fixed
- The older view.hasMissingValues sentence is unchanged.
- A player placed alone, then drafted by some other pick not in the trade, stays listed as
  a player. He is counted once.

# Second review fixes

1. trade-analyzer.tsx: a side whose assets are left out as duplicates shows and speaks "Not
   counted", never 0. Sides that are only unpriced still say "No market value".
2. trade-analyzer.tsx: the limit is read when a trade is first being built, when a side goes
   over the known limit, when Run is pressed on a side blocked by it, and after a server
   refusal. Nothing is sent on room load. A failed or null read keeps the last number, or
   states none. The server check is unchanged and decides.
   Limit of this: loadSignalCheckSettings turns a failed database read into its default of
   12 (as the pipeline does), so the client cannot tell that apart from a real 12. The
   re-reads above recover once its one minute cache expires.
3. trade-analyzer.tsx: the grade sentences follow what was on screen, and "Run Signal Check
   again." is added only when the refreshed trade can be run.
4. trade-analyzer.tsx and signal-check-report.tsx (retryRef): focus on the retry button
   moves to Run before the button is removed.
5. "1 asset" is singular (trade-analyzer.tsx, actions.ts). Tests added for the open dialog
   following a made pick, a rejected and a null limit read, a raised limit, duplicates on
   opposite sides, the notices and focus.

## New or changed visitor-facing sentences
- "Not counted" (side board value; spoken as "not counted")
- "Signal Check grades up to 1 asset on each side." (plural "assets" for other numbers)
- "Signal Check grades up to 1 asset on each side. Remove some and run it again." (server,
  same plural rule)
- "The earlier grade was cleared." (only when a grade was on screen)
- "The check in progress was stopped."
- "Run Signal Check again." (change notice, only when Run is open)

## Checks
- npx vitest run app/tools/on-the-clock: 14 files, 170 tests passed.
- npx tsc --noEmit -p . : clean. npx eslint app/tools/on-the-clock: clean.
- Not checked in a browser or with a screen reader.
