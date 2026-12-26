Verdict: safe to commit. The request key does what the first review asked. Two low findings, neither blocks.

Second review of batch M-Z11-1-1 (request key on ranking board creation). Counts: high 0, medium 0, low 2.

Finding 1. Low. A retry that finds a board edited in the meantime opens it without the "which version do you want to keep" question.
Where: app/tools/custom-rankings/actions.ts:437-455 (openStartedRun), reached from lines 184-187 and 406.
Cause: openStartedRun keeps only saveFailed from checkpointStored and drops boardChange. For a run that already has answers it does not check for a change at all. The tool page does check, in page.tsx:258. Before this change a new board could not have been edited yet, so nothing was lost by dropping it. A retry can now reach an older board.
Failure, the plain case: the reply is lost, the member opens My Rankings in another tab and adds or moves players on the new board, then presses Start ranking again in the first tab. The run opens as if nothing changed. The question comes only at the next save, up to 25 answers later with the current default.
Failure, the worse case: they finished that board in the other tab, which deletes its run. The retry finds the board but no run, so it inserts an empty run (initialBoard is []) over a finished list. They rank from the start again and are asked later which list to keep.
No list is lost without the reader choosing: the board mark refuses the write in both cases.
Fix, in openStartedRun:
   const { saveFailed, boardChange } =
     run.answers.length === 0
       ? await checkpointStored(supabase, run, run.answers, true)
       : { saveFailed: undefined, boardChange: (await loadBoardChange(supabase, run).catch(() => null)) ?? undefined };
   and add ...(boardChange ? { boardChange } : {}) to the payload.
   Import loadBoardChange from run-store. The runner already asks when a payload carries boardChange (runner.tsx:113), so both cases are then asked at once.
Test: make a board with a key, change its player rows and delete its run, repeat the key, and expect payload.boardChange and unchanged rows.

Finding 2. Low. Changing a choice after a lost reply can still be refused over a board the member never saw. The builder lists this as "Left".
Where: app/tools/custom-rankings/wizard.tsx:180-183 and 191.
Failure: a free member at 1 of 2 presses Start ranking and the reply is lost, but the board was made. They go back, change the depth and press again. That is a new key, so they are refused at 2 of 2. A member with more room gets a second board. The message does not say a board may exist.
A new key for new choices is right, because reusing it would return a run with the old choices. The gap is only in the words.
Fix, for a signed-in new board: "The page did not hear back, so ranking has not opened. Your choices are still here. Try again. If you change them first, look in My Rankings for a board that was already made." Keep the current sentence for a guest and for a run on a saved board. Update the test text.

Database check
0415, 0416, 0419 and 0420 were run in order in one call that began a transaction. The statements were copied from the files with comments removed and white space changed. The call ended by raising an error that carried the results, so the transaction was aborted and the final rollback was not reached. A read afterwards confirmed nothing was kept: 12 boards as before, no request_key column, none of the three functions, and the insert grant for authenticated still there. Results:
- No key: makes a board.
- Free account at 1 of 2 with a key: 2 boards. The same key again at 2 of 2: same id, still 2, not refused.
- A new key at the limit, and no key at the limit: both refused with board_limit.
- Another owner with the same key: a different board, owned by them. The first owner's count did not change. That owner's session sees 1 board and none of anyone else's. The index is per owner, so nobody can block or probe another account.
- A direct second row with the same owner and key: refused by the unique index.
- A 26th board with a limit of 99 passed in: refused by the ceiling of 25.
- A key reused after its board was deleted: makes a new board.
- Execute on create_ranking_board: anon no, authenticated no, public no (the access list holds only postgres and service_role), service_role yes. Real calls as anon and authenticated were refused with 42501. There is one version of the function, with no overload left behind.
- Table grants after 0420: anon and authenticated have no insert at table or column level. Select, update and delete are unchanged. An authenticated insert was refused with 42501.
- The access matrix comment in 0419 is right, and 0420 fits without a change.

The lock: the transaction held the advisory lock for each of the three accounts after the calls. In the function the lock comes before the key lookup and the count. Each statement there takes a fresh view of the data, so the second of two calls sees the first one's board. Two real connections at once were not run, because that needs committed data.

Request key, checked
- One key per set of choices, kept in a ref after a throw and after a refusal. A successful start removes the wizard from the page (ranker-app.tsx:222-243), so "Start over" gets a new key even with the same choices. A reload drops the key, and the page then opens the latest open run.
- A key reused with other choices returns the first board unchanged. Our page never sends that; only a hand-made request can, and only for the sender's own board.
- The key is checked as a string in UUID form before any read. The account id comes from the session, and the lookup is limited to that account and by row level security.
- A failed lookup refuses and does not count as "no board". A second lookup runs after a room refusal. The edit lock still applies to a found board.
- A slow first call cannot blank a run that its retry opened (ignoreDuplicates). A start on an existing board still replaces its run as before.
- "new" no longer uses a boardId from the request, which closes an older gap.

Other callers
- My Rankings create (app/my-beacon/rankings/actions.ts:103) and the guest claim (app/tools/custom-rankings/actions.ts:927) leave the key out, so null is sent.
- There is no duplicate board feature. Import writes into an existing board and does not create one.

DATABASE STEP note: right. 0419 must be applied before the deploy, because without the column every signed-in new start is refused by the failed lookup. 0415 and 0416 are not applied either and come first. 0420 goes after the deploy is live. Regenerate the types after 0419.

The other four fixes from the first review: all done.
- 2: the start wording is the text asked for.
- 3: a retried claim with nothing left to copy opens My Rankings and says so.
- 4: the wizard test uses a changed depth, compares both calls and checks for a new key after a change.
- 5: the reference.ts comment now says a cut row ends the streak.

Tests: app/tools/custom-rankings, board-limit, migrations-0415-0416 and My Rankings actions: 9 files, 107 passed.

Not checked: a browser, a screen reader, a real lost connection, typecheck, lint, the full suite and the build.
