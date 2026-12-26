Build report, batch M-WF11-1: audit 346 to 352 (2026-12-25)

DATABASE STEP (apply BEFORE the code deploys)
- supabase/migrations/0415_replace_ranking_board.sql: new function replace_ranking_board (security invoker; authenticated and service_role only). Rankings import calls it, so import fails until it is applied. The old board is left unchanged in that case.
- supabase/migrations/0416_ranking_board_account_cap.sql: trigger that limits an account to 50 boards. Safe before or after the code.
- Neither was applied or run. The SQL is checked only by text tests. After applying, verify as authenticated (own board, someone else's board, suspended account) and anon, then regenerate lib/database.types.ts. The call site types the function itself, so typecheck does not depend on that.
- Numbering: other builders took 0413 and 0414 while this batch ran, so mine are 0415 and 0416.

346, reorder a full bookmark list
- app/actions/bookmarks.ts: positions are written with plain updates (8 at a time), filtered by id and user_id, not an upsert. No migration and no trigger change: the insert trigger no longer runs on a reorder.
- Test: app/actions/bookmarks.reorder.test.ts.

347, import empties the board
- app/my-beacon/rankings/actions.ts: one call to replace_ranking_board in place of delete, update, insert.
- New sentence: "Could not replace the board. Your old list is unchanged. Please try again."
- import-from-rankings.tsx is unchanged.

348, "saved" when nothing was saved
- app/tools/custom-rankings/actions.ts: checkpoint reports a failed or unperformed write. Save and stop returns an error. Start over and a new run over an open run return an error and keep the run, with a way to drop it unsaved. Answer and undo keep the answer and report the problem. The first write of a brand new run is left to the next save (nothing answered yet).
- runner.tsx, wizard.tsx: show the errors and the two "without saving" buttons.
- New sentences:
  "Could not save the board. Your run is kept. Try again."
  "Your run is kept, but the board could not be saved. It will be tried again at the next save."
  Button: "Start a different run without saving"
  Button: "Start over without saving the earlier run"

349, a failed read wipes tier lines
- Already fixed by the earlier commit for 18 and 35: flushAccountBoard returns failed on a read error or missing row before changing anything. No code change for this. Added a test for the read error.

350, editor stuck on "Saving..."
- board-editor.tsx: both saves are wrapped; removals and queued name or tier changes are put back on any failure (not for a player added back, and not for removals or tier labels sent before a successful import). The next change of either kind retries both. "Saved" is not shown while the other save is still failed. A failed import no longer drops pending removals.
- New sentences: "Could not save your changes. They will be tried again with your next change." and, for an import whose request never came back, "Could not replace the board. Please try again."
- Test: board-editor.test.tsx.

351, guest board lost after the normal sign-in
- runner.tsx "Sign in to keep it" and wizard.tsx "Sign in to keep yours" are now links to LOGIN_HREF.
- page.tsx, ranker-app.tsx: a signed-in reader with a guest board and no claim link is offered it; nothing is claimed without a press. A claim error now shows in the danger color.
- actions.ts claimGuestBoardAction: a failed guest read used to clear the cookie and lose the board; it now returns an error and keeps it.
- New sentences: "This browser has a guest board named {name}. Keep it only if it is yours." Button: "Keep the board you built as a guest". Error: "Could not save your board. Try again." (existing wording).
- site-header-controls.tsx is unchanged: the offer covers that path when the reader next opens Beacon Ranker. If the header sign-in happens and they never return within the retention time, the guest board still expires.
- Test: ranker-app.test.tsx.

352, no limit on boards
- Limit 50 (the brief's example; the owner approved without naming another number). lib/ranking-boards.ts MAX_BOARDS_PER_ACCOUNT.
- Checked in createBoard, startRunAction (new board) and claimGuestBoardAction (guest board is kept). Trigger in 0416.
- lib/community-rankings/build.ts: player counts come with the board list, eligibility runs first, and players are loaded only for counted boards.
- The raw error text at createBoard was already replaced by audit 197.
- New sentence: "You can keep 50 boards. Delete one on My Rankings to make room."
- Not checked: how many boards any account has today. Accounts over the limit keep and edit them and cannot add more.
- Tests: app/my-beacon/rankings/actions.test.ts, lib/community-rankings/build.test.ts, lib/security/migrations-0415-0416.test.ts, actions.test.ts. app/my-beacon/account-error-actions.test.ts got a count in its mock.

Checks
- vitest on the touched folders and lib/security: all pass (one mock failure found and fixed on the way).
- eslint on the files I changed: clean.
- tsc: no errors in my files. Errors remain in other builders' files (app/actions/membership-manage.ts, lib/would-you-rather/discord-post.test.ts; earlier also lib/donate/missing-receipts.ts and lib/manager-pulse/freshness.test.ts).
- Not done: full suite, build, browser or screen reader pass.

Noticed, not fixed
- "Start a different run" on a finished, saved board still answers "Could not find that run." (saving already deleted the run). None of these seven issues describes it. Small fix in runner.tsx startOver.
- loadAccountRun and startRunAction ignore errors on some reads of tier_breaks and of the run row.
- replaceBoardFromImport does not revalidate /my-beacon/rankings (unchanged behavior).
- An editor save already in flight can still land after an import on the server (ordering, related to audit 309 and 641).

Review fixes (review-M-WF11-1.md findings 1 to 11)

1. The import component shows the editor's own sentence; the header status stays quiet on a failed import. Its message had a live region and role="alert" nested, so the alert role was removed to announce it once.
2. A reply without a database code, or a thrown call, is "unconfirmed": every save stops until the page is reloaded, which re-reads the board from the server. There is no automatic reload, so the message can be heard. Changes made after it are announced as not saved.
3. A failed claim after the sign-in link now shows the claim button, kept through retries with focus on it (aria-disabled while working). The board limit message for a guest board says the board is kept and when it is deleted.
4 and 9. Editor saves run one at a time in order. An import waits for those already sent. "Saved" shows only when nothing is waiting or unsaved. A save that falls due during an import waits for it.
5. A new run's first write no longer throws; the run screen opens with the "could not be saved" sentence (RunPayload.saveFailed).
6. A failed run or guest board delete is reported. A finished board's failed run delete is logged.
7. The runner's "without saving" button is cleared by the next save or answer; the wizard's keeps focus while working.
8. A failed tier line read at run start returns "Could not read that board."
10. Tests added for each case listed, including runner-start-over.test.tsx and wizard-start-over.test.tsx.
11. "Start a different run" on a finished, saved board goes to setup. This replaces the first "Noticed, not fixed" item above.
Not touched: the Beacon Ranker check-to-write gap and #313. Migrations 0415 and 0416 are unchanged.

Member-facing sentences, final (all of this batch)
- "Could not replace the board. Your old list is unchanged. Please try again."
- "We could not confirm the import. Reload this page to see your board."
- "The rankings were not imported. Try again."
- "Not saving until you reload this page"
- "{last change} Not saved until you reload this page."
- "Could not save your changes. They will be tried again with your next change."
- "Could not save the board. Your run is kept. Try again."
- "Your run is kept, but the board could not be saved. It will be tried again at the next save."
- "Could not end the run. Try again."
- "Could not read that board."
- "Start a different run without saving"
- "Start over without saving the earlier run"
- "Sign in to keep it" and "Sign in to keep yours" (links)
- "This browser has a guest board named {name}. Keep it only if it is yours."
- "Keep the board you built as a guest"
- "Saving your board."
- "Could not save your board. Try again."
- "You can keep 50 boards. Delete one on My Rankings to make room."
- "You can keep 50 boards. Delete one on My Rankings, then come back here to keep your guest board. It is still deleted 48 hours after your last change." (50 from the constant, 48 from the retention setting)
The earlier "Could not replace the board. Please try again." for a lost request is gone.

Release steps, in order
1. Apply 0415.
2. Apply 0416 (before or after the deploy).
3. Check that replace_ranking_board is executable by authenticated and service_role, not anon.
4. Regenerate lib/database.types.ts.
5. Deploy the code.
6. Import into a test board once on the live site, then delete that board.

Checks: vitest on the touched folders and lib/security passes; eslint clean on this batch's files; tsc clean for the whole project. Not run: full suite, build, browser or screen reader pass.
