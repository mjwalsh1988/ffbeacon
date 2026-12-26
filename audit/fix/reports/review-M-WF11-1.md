Review, batch M-WF11-1: audit 346 to 352 (2026-12-25)

VERDICTS
- 346: safe to commit as built.
- 347: not safe until findings 1 and 2 are fixed. The database function itself is sound.
- 348: safe to commit as built. Findings 5, 6 and 7 are small and worth including.
- 349: safe. The fix really is in the earlier commit, and the new test proves it. Finding 8 is a small leftover.
- 350: safe to commit as built. Findings 4 and 9 are rare timing cases.
- 351: not safe until finding 3 is fixed.
- 352: safe to commit as built. The number 50 is an owner decision, below.
Nothing blocking. No security hole found.

WHAT I RAN AGAINST THE DATABASE
1. One read-only select: board counts per account, largest board, and the columns, policies, triggers, constraints and grants of the board and bookmark tables.
2. One call, begin to rollback, holding the bodies of 0415 and 0416 (same statements as the files, formatting aside) and a test block. It used a new test board under a real account id, then switched role to authenticated and anon. The first attempt expired waiting for confirmation and never ran. The second ran:
   - own board, 2,000 players into an empty board: 205 ms
   - own board, 2,000 replaced by another 2,000: 156 ms, 2,000 rows after
   - a list with an unknown player: refused (23503), the 2,000 old rows still there
   - account filled to 50, then a 51st board: refused (23514, board_limit)
   - another member calling it on that board: refused (board_not_found)
   - anon: refused (42501, permission denied for the function)
   - rows after the refusals: 2,000
3. One read-only select afterwards, to confirm nothing persisted: no function, no trigger, still 12 boards, no test board.
Not run: a suspended account, and two truly parallel sessions. Both are judged from the SQL and the policies.

RELEASE STEPS, IN ORDER
1. Apply 0415. The old code never calls it, so nothing changes for the live site.
2. Apply 0416, before or after the deploy. The old code shows its generic "Could not create the board" at the limit. Nobody is near it.
3. Check grants: replace_ranking_board executable by authenticated and service_role, not anon.
4. Regenerate lib/database.types.ts.
5. Deploy the code.
6. Import into a test board once on the live site, then delete that board.
If the code goes out before 0415, imports fail with the old list intact. A fallback to the old three steps on error PGRST202 is possible, but it would bring back the bug in 347. I recommend the order above, not the fallback.

OWNER DECISION
How many ranking boards may one account keep? 50 is only the brief's example, and the verifier asked for the owner to choose. Today 10 accounts have 12 boards. The largest counts are 3, then 1 for each of the other nine. No account is over 50, so nobody is affected by any number from 3 up. My pick is 50. Changing it means editing 0416 and MAX_BOARDS_PER_ACCOUNT together; the test holds them equal.

IS 0415 THE SHARED FUNCTION THE EARLIER REVIEW ASKED FOR?
No. It is used only by the import. Beacon Ranker still checks the board, claims it by updated_at, then deletes, upserts and updates in separate requests (lib/ranking-boards/run-store.ts:344-435), and the editor still saves in three (app/my-beacon/rankings/actions.ts:157-221).
- Closed: an import landing before the Ranker's claim is noticed, because 0415 moves updated_at.
- Still open: an import or editor save landing after the claim can mix with the Ranker's list. 0415 takes no expected version, so it cannot detect this.
None of these seven issues requires closing it. To close it later, add a function that takes the expected updated_at and the full new list, compares under the same row lock, and is called by the Ranker and the editor. That would also stop a failed Ranker save from leaving a half-written board, which matters for "without saving".

FINDINGS

1. #347. Should fix. app/my-beacon/rankings/[boardId]/import-from-rankings.tsx:148
A failed import gives two messages that disagree. The status says "Could not replace the board. Your old list is unchanged." The alert beside the button says "Imported the rankings but saving failed. Try again." A screen reader hears both.
Change: the alert text to "The rankings were not imported. Try again."
With finding 2, onImport should return which case it was, so an unconfirmed import does not say "not imported".

2. #347. Should fix, rare. board-editor.tsx:307-314 and app/my-beacon/rankings/actions.ts:411-413
A lost reply is not a failed import. If the database committed and the reply was lost, the editor keeps the old list on screen, and keepWaiting or the next change saves it over the imported one. The two lists end up mixed on one board. "Your old list is unchanged" can also be false, because supabase-js returns a network failure as an error with no SQL code.
Change:
- In the action, use the "unchanged" sentence only when replaceError.code is set. Otherwise return "We could not confirm the import. Reload this page to see your board."
- In the editor's catch, use that same sentence.
- In both cases do not call keepWaiting, and hold further saves until the page is reloaded.

3. #351 and #352. Should fix. app/tools/custom-rankings/page.tsx:178, ranker-app.tsx:519, actions.ts:853 and 868
A reader who uses "Sign in to keep it" arrives with claim=1, and there guestBoardName is not loaded. If the claim fails, "Try again" appears with no button to try with. At the board limit the message does not say the guest board is still there or that it will expire.
Change:
- Load the name whenever user and guestId are set, and show the offer when !claim || claimFailed.
- For the limit in claimGuestBoardAction only, say: "You can keep 50 boards. Delete one on My Rankings, then come back here to keep your guest board. It is still deleted 48 hours after your last change." Use the retention setting for the hours and the constant for 50.
This also covers the retry part of #309.

4. #347 and #350. Minor. board-editor.tsx:274-306
An editor save already on its way when the import starts can land after it and mix the old players in. The builder noted this and pointed to #309 and #641, but neither describes it.
Change: keep the running flushPlayers promise in a ref and await it before replaceBoardFromImport.

5. #348. Minor. app/tools/custom-rankings/actions.ts:381
The first write of a new run still uses checkpoint, which throws on a failed read. The board and run already exist, so the reader gets the error page, and a retry makes a second board. The comment says a failure loses nothing.
Change: call checkpointStored there.

6. #348. Minor. app/tools/custom-rankings/actions.ts:743 and 718
The result of deleting the run is ignored. "Start a different run" can report success while the run is still there and opens again on the next visit.
Change: in discardRunAction, return { ok: false, error: "Could not end the run. Try again." } on an error, as resolveBoardChangeAction already does. At 718, log it.

7. #348. Minor. runner.tsx:301-321 and 666, wizard.tsx, the start function
- The "without saving" button in the runner stays after a later "Save and stop" succeeds. Add setCanDiscard(false) at the start of stop and submit.
- In the wizard, pressing its "without saving" button removes that button at once, so keyboard focus is lost while the request runs, and stays lost if it fails. Clear canDiscard only when the result arrives.
- The claim button in ranker-app.tsx:527 uses disabled while it works, which can drop focus, and nothing is announced. Use aria-disabled with a guard in the handler, and set the status text to "Saving your board."

8. #349. Minor. app/tools/custom-rankings/actions.ts:229-234
startRunAction ignores an error when it reads tier_breaks and stores an empty list in the run. loadAccountRun normally reads them again, so losing lines takes a second failed read just before a tier pass.
Change: take error from the read and return "Could not read that board." when it is set, like the player read above it.

9. #350. Minor. board-editor.tsx:151 and 197
If two saves overlap and the older one succeeds after the newer one failed, playersFailed is cleared and the page says "Saved" though the last change is not.
Change: number each save and let only the newest set playersFailed or metaFailed and the shown state.

10. Tests, across the batch. Minor. Missing cases:
- claimGuestBoardAction: at the limit, and on a failed guest read (cookie and guest row kept)
- the database's board_limit error turned into the plain sentence in createBoard and startRunAction
- undo with a failed board write
- the two "without saving" buttons
- the editor: a failed name or tier save restored under a newer one, a removed player added back, a failed import keeping its removals, and a removal not restored after an import
- a bookmark delete that moves more than eight positions

11. The finished-run button. Minor, not in these seven. runner.tsx:323 startOver
"Start a different run" on a finished, saved board answers "Could not find that run." I searched audit/fix/issues: 348 covers a failed write, 313 covers failed reads, and no issue describes this one. It is a real dead end in a file already being changed, so I suggest fixing it here.
Change: at the top of startOver, if (finished) { onRestart(); return; }. Add a test.

ALREADY COVERED BY ANOTHER ISSUE
- loadAccountRun returns null on a failed read, so starting a new run can still erase unsaved answers without the new question. That is #313, approved, not yet done. It is the remaining way to lose answers after 348, so do it soon.
- startRunAction in the wizard has no catch for a lost connection: #309.

LOOKED AT AND FOUND SOUND
- 0415: security invoker, empty search_path, execute revoked from public, anon and authenticated by name and then granted to authenticated and service_role. It takes no user id. The row lock under the owner and suspension policies is the ownership check, so a suspended account gets board_not_found. All in one transaction, and the 2,000 player limit still applies. It replaces whatever is on the board, including edits made elsewhere, which is what the confirm dialog says.
- 0416: a trigger, so a direct call with a member's own token meets it too. The account lock is taken before a fresh count, so two parallel inserts at 49 cannot both pass. Inserts only, so accounts over a lower number could still edit. The update policy stops a board being moved to another account.
- 346: the updates filter on id and user_id, never insert, and do not recreate a bookmark deleted in another tab, which the old upsert could. Two reorders at once can leave tied positions, which read in a stable order and are fixed by the next move. No migration was needed: the brief offers plain updates as a choice.
- 348: five of the six checkpoint calls report a failure. The sixth, a new run's first write, is left out on purpose (finding 5). The "without saving" flags act only on the caller's own run. An answer is never refused because the board write failed, and the next answer tries again.
- 349: the board row is read before any delete, and an error returns failed. Without that check the test would find a changed board.
- 350: removals and name or tier changes come back in the order the verifier asked for, and nothing from the old list returns after an import.
- 351: nothing is claimed without a press, except through the sign-in link made for it. The guest id comes only from the cookie.
- 352 nightly job: player counts are read with the board list, using the same embedded count two live pages already use. The minimum is applied before the newest board is picked, so a short new board does not displace an older one.
- Every action checks the session first, then suspension, then input. No raw database message reaches the page. createBoard and the import have no rate limit, as before; the board cap is what the brief asked for.
- Live regions: errors use role alert, or the status line that is always present. Apart from the points above, each new sentence is true and plain, ASCII and American English.

CHECKS
- vitest on this change's folders: 29 files, 222 tests pass.
- eslint on the changed files: clean.
- Not done: browser or screen reader pass, full suite, build, typecheck.
