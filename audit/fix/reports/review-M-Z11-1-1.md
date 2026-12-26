Verdict: safe once named findings are fixed (finding 1). #308 is safe to commit as it stands.

Batch M-Z11-1-1, issues 308 and 309. Counts: high 0, medium 1, low 4.

Finding 1. Medium, fix before commit. A lost reply makes a second board.
Where: app/tools/custom-rankings/wizard.tsx:161-191, app/tools/custom-rankings/actions.ts:156-160 and 338-377, lib/membership/board-limit.ts:158, supabase/migrations/0419.

Failure: the board limit is on and a free member has 1 of 2 boards. They press Start ranking. The server makes the board and its run, then the reply is lost or the function times out. The new message says "Could not start ranking ... try again". They press again and are refused for being at 2 boards, possibly with a Beacon Plus offer, because of a board they never saw. A member with 0 boards gets two copies and has no place left. Before this change the reader went to the error screen, and a reload opened the run that had been made. The new message steers them into the duplicate, so this belongs in this batch.

The same cause has a second route with no lost connection: actions.ts:375 and 377 return "Could not start the run." after the board exists. A retry makes another.

Fix: a request key. Read-only check of production: create_ranking_board does not exist there, so 0419 is not applied and can be edited in place. No overload or new migration is needed.

a. 0419, before the function:
   alter table public.user_ranking_boards add column if not exists request_key uuid;
   create unique index if not exists user_ranking_boards_request_key on public.user_ranking_boards (user_id, request_key) where request_key is not null;
   Add a ninth parameter, p_request_key uuid. After the advisory lock and BEFORE the count:
   if p_request_key is not null then
     select b.id into v_id from public.user_ranking_boards b where b.user_id = p_user_id and b.request_key = p_request_key;
     if v_id is not null then return v_id; end if;
   end if;
   Add request_key to the insert. Update the revoke and grant signatures and the header comment. lib/security/migrations-0415-0416.test.ts:49 asserts the old signature and must follow (it is not a guard test).
b. lib/membership/board-limit.ts: optional requestKey on NewBoard, passed as p_request_key (null when absent), and on the CreateBoardClient type. board-limit.test.ts and app/my-beacon/rankings/actions.test.ts check the arguments.
c. actions.ts: optional requestKey on StartRunInput, refused unless it matches UUID_RE. For a signed-in "new" start, look up the caller's own board by user_id and request_key BEFORE checkBoardRoom. If it has a run, return that run's payload. If it has no run, skip the room check and carry on with that board id. A failed lookup is a refusal, not "no board". If checkBoardRoom refuses, look up once more: the first call may have finished in between. An edit lock (boardEditRefusal) still applies to a found board.
   For "new", the run upsert at line 363 must use ignoreDuplicates: true, so a late first call cannot blank a run already being answered. "board" mode keeps the overwrite.
d. wizard.tsx: hold { signature, key } in a ref, where signature is JSON.stringify of the start input. Make a new crypto.randomUUID() only when the signature differs, and send it for "new". Keep it after a throw and after an ok:false.
e. Tests: two presses after a throw send the same key; a changed choice sends a new one; the action called twice with one key makes one board and returns the same run, including at the limit; a run insert that fails and is retried reuses the board.

Finding the "just created" board by name and time instead is not safe: default names repeat, and it misses a first call that is still running.

If the owner prefers not to touch 0419, the batch should not ship the "try again" wording for a signed-in new board.

Finding 2. Low. The start message states something the page does not know.
Where: wizard.tsx:180.
Failure: the run may have started, and the cause may not be the connection (a server error, or a page left open over a deploy, where every retry fails).
Fix, with finding 1: "The page did not hear back, so ranking has not opened. Your choices are still here. Try again." Update the test text.

Finding 3. Low. A claim that did succeed can end in silence.
Where: ranker-app.tsx:129-131.
Failure: the claim completes but the reply is lost, and the guest's run was already finished. The retry finds no guest row, returns boardId null, and loads the setup screen with no message. A finished run is not copied, so no run opens. The reader was just told the board is not lost and now cannot see it. The board is in My Rankings. The brief accepts landing on the tool page, so this does not block.
Fix: when boardId is null after an earlier failed attempt, load /my-beacon/rankings in place of the tool page.

Finding 4. Low. The kept choices are not tested.
Where: wizard-start-over.test.tsx, new case.
Failure: it uses default choices and checks only that step 4 is still shown. A change that reset the choices would pass.
Fix: change the scope or depth first, then assert the second startRunAction call has the same input as the first and holds the changed value.

Finding 5. Low. A comment claims more than the code does.
Where: lib/beacon/reference.ts:833-834 and 869.
A cut row returns an empty Set, which is the same value as a clean night. It ends a streak; it is not skipped. That is the safe direction (it delays an email, never invents one), and it matters only for the first nights after the deploy, since new rows store the slugs. Skipping cut rows would be wrong here: the last whole rows in production are from 2026-09-08, so a skip would join nights months apart.
Fix: say "ends the streak, as a clean night does" in the comment.

#308, checked
- Cause confirmed in production. The last 12 successful rows all have previews "[omitted: about 2900 bytes]", each with original_bytes near 3000. 64 kB is about 20 times the real size.
- A tripped source cannot be hidden by the cap. trippedFormatSlugs comes before previews, so it is stored even if previews are cut. The email uses tonight's data in memory, not the stored row.
- A failed history read returns no history, is logged, and gives a streak of 1. It can delay an email. This is older, documented behavior.
- Authentication is unchanged and is still the first step. The refused-candidate email still goes at once.
- The calibration page reads previews from the latest row and works without a change. An old cut row does not crash it.
- Expect an email: every one of those 12 nights had 1 to 3 boards over a limit. The rows do not say which boards. If one board keeps tripping, the first email comes on the third nightly run after the deploy, then nightly while it lasts.

#309, checked
- The claim retry calls the claim directly, past the claimed ref, as the verifier asked. The guest row is copied before it is deleted, so "has not been lost" is true.
- Try again is a real button with a text name, 48 px high. The failure is announced by the status region that is always on the page. Focus is not moved when the button appears, and it stays on the button through a retry.
- Start ranking uses aria-disabled with a press guard, so focus stays. The alert is cleared and added again on each failure, so a repeat is announced.
- The new sentences are plain ASCII and meet the copy rules, apart from the accuracy point in finding 2.

Tests: the drift route, reference, ranker-app and wizard-start-over files, 61 passed. The tests assert behavior. No guard.test.ts or naming.test.ts is changed in the tree. The route test mocks authentication, so it does not cover it; the auth lines were checked by reading.

Not checked: browser, screen reader, a real lost connection, the live cron, typecheck, lint, the full suite and the build.
