Batch M-Z11-1-1 (issues 308, 309)

308: value drift alarm forgets previous nights

Was wrong: still present. recordCronRun cut the stored result at 2 kB, so
"previews" became "[omitted: N bytes]". loadDriftAlertHistory read that as a
clean night and the calibration page had no per-format results.

Changed:
- app/api/cron/beacon-reference-drift/route.ts: the job passes
  maxResultBytes of 64 kB (the existing option), so previews are stored whole
  and the calibration page works without a change. It also stores
  trippedFormatSlugs ahead of previews.
- lib/beacon/reference.ts: history reads trippedFormatSlugs, then the previews
  of an older row. A cut-off row counts as no history.

Tests: new app/api/cron/beacon-reference-drift/route.test.ts (5): email on the
third night running, all previews saved for 12 boards, cut-off old rows are no
history, whole old rows still count, slugs count without previews.

Left: rows already cut off stay cut off. The calibration cards fill in after
the next run, and a new streak needs 3 nights (the default) before an email.
The real stored size was not measured; 64 kB is well above the estimate of
about 1 to 2 kB per format.

309: lost connection when starting a run or carrying over a guest board

Was wrong: partly fixed by 66a78c50 (the claim catches a failure, shows it in
the error color, and offers the keep button for a retry). Still open: the claim
message did not say the board was safe, there was no retry control when the page
had no guest board name, and "Start ranking" had no catch.

Changed:
- ranker-app.tsx: new message for a call that fails: "Could not save your board
  to your account. Your guest board has not been lost. Try again." A "Try again"
  button shows when there is no named keep button.
- wizard.tsx: a failed start shows "Could not start ranking. Your choices are
  still here. Check your connection and try again." and stays on the step.
  "Start ranking" now uses aria-disabled with a press guard, so focus stays on
  it for the retry.

Tests: ranker-app.test.tsx (2 new cases, both retry controls),
wizard-start-over.test.tsx (1 new).

Left: if a start reaches the server and only the reply is lost, a second press
by a signed-in member on "A new board" can make a second board. Preventing that
needs a request key on the server.

Files changed
- app/api/cron/beacon-reference-drift/route.ts
- app/api/cron/beacon-reference-drift/route.test.ts (new)
- lib/beacon/reference.ts
- app/tools/custom-rankings/ranker-app.tsx
- app/tools/custom-rankings/ranker-app.test.tsx
- app/tools/custom-rankings/wizard.tsx
- app/tools/custom-rankings/wizard-start-over.test.tsx

Checks: vitest on the drift route, reference, cron-runs and custom-rankings
tests, 138 passed. eslint on changed files clean. tsc --noEmit clean.

DATABASE STEP: none.

Owner questions: none.

Noticed, not fixed: none.

Not checked: browser, screen reader, the live cron, a real lost connection,
production cron_runs rows. No review sub-agents were run. Full suite and build
not run.

Review fixes

1. Lost reply made a second board: fixed with a request key.
- 0419 (not applied, edited in place): user_ranking_boards.request_key uuid, a
  unique index on (user_id, request_key), and a ninth argument p_request_key
  that returns the account's earlier board after the lock and before the count.
  Revoke and grant signatures and the header comment follow. 0420 needs no
  change.
- lib/membership/board-limit.ts: requestKey on NewBoard, and
  findRequestedBoard (undefined when the read fails).
- actions.ts: the key is shape checked. A "new" start looks up the caller's own
  board before the room check, returns its run or finishes it, keeps the edit
  lock, and inserts a new board's run with ignoreDuplicates. "new" no longer
  takes a boardId from the request.
- wizard.tsx: one key per set of choices, reused on retry.
- New sentence: "We could not check for your board just now, so nothing was
  changed. Try again in a moment."
2. Start wording is now: "The page did not hear back, so ranking has not
  opened. Your choices are still here. Try again."
3. A retried claim with no guest board left says "There is no guest board left
  to copy. Opening My Rankings." and loads /my-beacon/rankings. The sentence is
  on screen only until that page loads.
4. The wizard test changes the depth, checks both calls send the same input and
  key, and checks a changed choice sends a new key.
5. Comment in lib/beacon/reference.ts now says a cut row ends the streak.

Left: changing a choice after a lost reply makes a new board, and the first one
stays in My Rankings. The earlier "Left" note about duplicates under 309 is
replaced by this.

DATABASE STEP (replaces "none" above): apply 0419 before the deploy (it now
adds a column and an index as well as the function), then 0420 after the deploy
is live. database.types.ts needs regenerating after 0419.

Also changed: app/tools/custom-rankings/actions.ts, actions.test.ts,
lib/membership/board-limit.ts, board-limit.test.ts,
lib/security/migrations-0415-0416.test.ts,
supabase/migrations/0419_ranking_board_membership_limit.sql.

Checks: 213 targeted tests passed, eslint and tsc --noEmit clean. 0419 has not
been run against any database.

Second review fixes

1. openStartedRun now keeps boardChange, from the first checkpoint of an empty
   run or from loadBoardChange for a run with answers, so a retry that finds an
   edited board asks which version to keep at once. Tests: 2 in actions.test.ts
   (run deleted, run still open), board rows unchanged.
2. The review's wording fix, for a signed-in new board only, adds: "If you
   change them first, look in My Rankings for a board that was already made."
   Guests and saved boards keep the shorter sentence. Tests in
   wizard-start-over.test.tsx cover both.

Checks: 137 tests passed (custom-rankings, board limit, My Rankings, 0415-0420
migration tests), eslint and tsc --noEmit clean.
