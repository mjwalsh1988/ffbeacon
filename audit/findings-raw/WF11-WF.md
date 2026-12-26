Reviewed: 78 files, 15982 lines (51 code files, 27 migrations, read in full). Skipped: read only in part, so not counted: lib/ranking-boards.ts, lib/ranking-boards/run-payload.ts, lib/league-blueprint/choices.ts, app/tools/custom-rankings/wizard.tsx, guest-cap-dialog.tsx and finished-summary.tsx, app/tools/trade-calculator/import-actions.ts, signal-check-builder.tsx and sleeper-import-panel.tsx, components/trade-builder/open-trade-builder.tsx, components/trade-finder.tsx, components/bookmarks/use-bookmark-actions.ts, components/commerce/trade-review-offer.tsx, migrations 0173 and 0274. Not read: the draft tracker wizard and dialogs, app/my-beacon/bookmarks/bookmarks-manager.tsx, app/tools/trade-calculator/league-actions.ts and league-picker-actions.ts, app/api/og/signal-check/[shareId]/route.tsx, components/bookmarks other than the file named above, lib/community-rankings/fit, rank and statements, app/rankings/community/page.tsx, app/tools/faab/actions.ts, the audit/recon inventories, and all test files.

## Flow map

1. Bookmarks. Every bookmark action checks the session and suspension first (app/actions/bookmarks.ts:66-75). Add is at :115-177, rename :180-208, delete :216-246, move :255-287, the bar on or off setting :291-315. Saved addresses are limited to pages on this site by lib/bookmarks/path.ts and by checks in migration 0279. Rows are readable and writable only by their owner. A database trigger caps each member at 40 (supabase/migrations/0280_user_bookmarks_cap_and_index.sql:37-74). Nothing here is public.

2. Draft trackers. Session check at app/my-beacon/draft-tracker/actions.ts:74-83 and ownership check at :90-99. Create :114-184, record a pick :187-223, undo :226-247, reassign :250-278, change order :281-304, rename :307-345, status :348-374, clear :377-396, delete :399-419. The database limits each member to 25 trackers and each tracker to 1200 picks (migrations 0220 and 0223). Nothing here is public.

3. Ranking boards edited by hand. Ownership check at app/my-beacon/rankings/actions.ts:38-56. Create :63-100, delete :107-124, save order and removals :142-206, save name and tiers :216-290, replace from an import :313-406. The import list comes from app/api/rankings/import/route.ts:34-150, which needs a signed-in member. A board holds at most 2000 players (migration 0321).

4. Beacon Ranker (building a board by comparing two players). Start at app/tools/custom-rankings/actions.ts:109-365, load a run :368-399, save the board from the answers so far :403-428, answer :446-505, undo :508-551, stop :555-566, finish :573-593, start over :597-612. The server replays its own answer log and rejects an answer for a pair that is not open. Members' runs live in ranking_builder_runs; guests' boards live in ranking_guest_boards, which only the server can reach (migration 0308).

5. Guest board claim. A guest is identified by a server-made, script-proof cookie (lib/ranking-boards/guest.ts). After sign-in with claim=1 in the address, claimGuestBoardAction (app/tools/custom-rankings/actions.ts:623-751) copies the board, then deletes the guest row only if it has not changed. Two tabs doing it together is safe. An hourly cleanup job (vercel.json:157-158) deletes guest boards 48 hours after their last change (default at lib/ranking-boards/default-settings.ts:97).

6. Community rankings. app/api/cron/community-rankings/route.ts checks the cron secret, then lib/community-rankings/build.ts:65-288 reads every board that has a format and has not opted out, and keeps one per account, format and scope (lib/community-rankings/eligibility.ts:47-70). Only merged figures are published, never one member's board or name. The board page has a per-board opt out (app/my-beacon/rankings/[boardId]/community-panel.tsx); boards are included by default and the panel says so.

7. Trade Ideas saves and passes. declineSuggestion at app/actions/trade-finder.ts:649-674, saveSuggestion :690-717, removeSavedSuggestion :720-745, listSavedSuggestions :748-757. The saved copy is checked against a strict shape (lib/trade-finder-saves.ts:88 and :140) and only its owner can read it. A forged one could only be shown back to the person who forged it. Nothing here is public.

8. Shared trades. runSignalCheck at app/tools/trade-calculator/actions.ts:29-68 calls lib/signal-check/run-manual.ts, which works out the values and verdict on the server and inserts the row. Guests may save only public links and are held to 3 an hour, members to 30. Imported Sleeper trades are saved at app/tools/trade-calculator/import-actions.ts:724-754 after the league is confirmed as theirs. The public page (app/tools/trade-calculator/v/[shareId]/page.tsx:26-38) reads only the frozen public part, only when the row is marked public, and is not indexed by search engines. What becomes public: assets, verdict, explanation, date, and for an imported trade both teams' names (lib/signal-check/freeze.ts:76-109).

9. Game Plan choices. app/actions/game-plan-choices.ts:109-182 requires a signed-in, entitled member whose own roster is proven (lib/league-blueprint/choices-store.ts:70-87). Writes carry a version number so a second tab cannot silently overwrite the first (:150-176). Browsers have read access only after migration 0405.

10. Waivers. app/actions/waivers.ts:96-172 works out the member's roster on the server and never trusts a roster id from the browser. It makes no member writes.

11. Preferences and current league. app/actions/preferences.ts:13-95 checks the source or format exists and is active, then writes a cookie and, for a member, the account row. app/actions/current-league.ts:36-99 confirms the league is the member's before a server write.

Emails, webhooks and charges: none were found in the paths above. The only outside calls are Sleeper reads for league ownership, rosters and trade imports.

Checked and found sound: ownership is worked out again on the server for every write above; owner-only database rules are the final state for bookmarks, trackers, picks, boards, board players, runs, saves and passes; suspended accounts are refused in the actions and in the database (migration 0393); the old rules that let anyone read a profile's boards were removed (migration 0407).

## Manual test steps

These use the live database. Delete the test items at the end.

1. Bookmarks: save a page, rename it, move it, delete it. Writes and then removes one bookmark row. To see WF11-WF-02, fill the list to 40 and move any one of them.
2. Ranking board: create a board, import a list, reorder, remove a player, reload. Writes one board row and its player rows. The board can be counted in the next community rankings build unless you opt it out first.
3. Beacon Ranker against hand edits (WF11-WF-01), on a throwaway board: start a run on it, answer a few questions, press save and stop. Open the board in My Rankings, add a player and move two others, wait for Saved. Go back to "Build by comparing" and press save and stop again. Reload the board. The code says the added player and moves will be gone. Writes board rows and one run row.
4. Guest claim (WF11-WF-10): signed out, start a run in Beacon Ranker, then sign in with the site header's sign-in link and open Beacon Ranker again. The guest board should be missing. Then repeat using the sign-in link in the guest limit window. Writes one guest row, and one board on the working path.
5. Draft tracker: create a tracker, record a pick, turn the network off, record another. Writes one tracker and one pick; the second pick never reaches the server.
6. Trade Ideas: save a deal, reload, open Saved, remove it, pass on another. Writes and removes one saved row and leaves one pass row.
7. Trade calculator: make a share link and open it signed out. Writes one public row that no screen can remove.
8. Preferences: change source and format, sign out and in. Writes one preferences row and two cookies.

## Findings

### WF11-WF-01
- Category: Write flow
- Severity: High
- Title: Going back to Beacon Ranker erases changes made to the same board by hand
- What is wrong: Beacon Ranker keeps its own copy of the board from when the run was started. If a member stops a run, edits the board in My Rankings (moves players, adds players, imports a list), then returns to Beacon Ranker, the next save puts the old copy back. Added players are deleted and the hand-made order is lost, with no warning. Even pressing "Start a different run" does this, because it saves the old run first.
- Location: lib/ranking-boards/run-store.ts:238-275; app/tools/custom-rankings/actions.ts:281-291, 403-428, 555-566, 597-605; app/my-beacon/rankings/actions.ts:142-206, 313-406; app/my-beacon/rankings/[boardId]/page.tsx:151; app/tools/custom-rankings/page.tsx:183-195
- Evidence: flushAccountBoard deletes every row not in the run: "const removals = existing.filter((r) => !keep.has(r.player_id))", then rewrites every rank. Neither editor save touches ranking_builder_runs; only custom-rankings/actions.ts and run-store.ts refer to that table's rows. The Ranker page reopens the latest run by itself, and the board page's link reopens that board's run. discardRunAction calls checkpoint with force set to true before deleting the run.
- How checked: code trace only
- Proposed fix: Record on the run when it last wrote the board. Before any later write, compare that with the board's updated_at. If the board changed by hand, restart the run from the current board or ask the member which to keep. As a smaller first step, have the editor save and the import end that board's open run, and skip the forced save on "Start a different run" when no new answer was given.
- What the fix could break: Ending the run on every hand edit would lose unanswered progress in a long run, so the member should be told. The compare version needs care that the run's own writes do not count as hand edits.
- Needs database change: no for ending the run; yes for a new column if the compare version is chosen
- Effort: medium
- Confidence: high, every step of the path was read, though it was not run

### WF11-WF-02
- Category: Write flow
- Severity: Medium
- Title: A member with a full list of 40 bookmarks cannot reorder them
- What is wrong: Moving a bookmark is written in a way the database first treats as adding one. The limit check runs at that moment, sees 40 already there, and refuses. The bookmark jumps back and the member gets an error, every time, until they delete one.
- Location: app/actions/bookmarks.ts:342-361; supabase/migrations/0280_user_bookmarks_cap_and_index.sql:37-74
- Evidence: reindex uses ".upsert(" with onConflict "id". The trigger is "before insert on public.user_bookmarks" and raises when "existing >= 40". Postgres runs before-insert row triggers even when the conflict turns the row into an update. No later migration changes the trigger.
- How checked: code trace only
- Proposed fix: In the trigger, return early when a row with new.id already exists for new.user_id. Or do the reorder with plain updates, which do not run an insert trigger.
- What the fix could break: Very little. The early return must match both the id and the member, so that it cannot be used to get past the limit.
- Needs database change: yes for the trigger fix; no if the reorder uses plain updates
- Effort: small
- Confidence: high, this is documented Postgres behavior and both pieces were read

### WF11-WF-03
- Category: Write flow
- Severity: Medium
- Title: Importing rankings empties the board before the new list is saved
- What is wrong: The import deletes every player on the board, then changes the board's settings, then adds the new players, as three separate steps. If the second or third step fails, the member's old rankings are gone and the board is empty. The message only says that saving failed, and the old list stays on screen, so the loss shows up at the next reload.
- Location: app/my-beacon/rankings/actions.ts:368-403; app/my-beacon/rankings/[boardId]/import-from-rankings.tsx:146-149
- Evidence: ".delete().eq("board_id", boardId)" runs first and nothing restores the rows when metaError or insertError is returned.
- How checked: code trace only
- Proposed fix: Do the replacement in one database function so it all succeeds or none of it does. Without a database change, write the new players over the old ones first and remove the leftovers last, as Beacon Ranker already does.
- What the fix could break: Writing first and deleting last can briefly pass the 2000-player limit on very large boards. A single database function avoids that.
- Needs database change: yes for the all-or-nothing version; no for the reordered version
- Effort: small
- Confidence: high, the three separate calls are plain in the code; how often one fails is unknown

### WF11-WF-04
- Category: Write flow
- Severity: Medium
- Title: Beacon Ranker can say the board was saved when it was not, and starting over can then lose answers
- What is wrong: When the board write fails, the step that called it is not told. "Save and stop" reports success anyway. "Start a different run" goes on to delete the run, so any answers since the last good save (up to 24 by default) are lost. Starting a new run on the same board has the same gap.
- Location: app/tools/custom-rankings/actions.ts:403-428, 555-566, 597-605, 168-171
- Evidence: checkpoint returns only "flushed.removedTierBreaks" and drops flushed.ok. stopAction then returns "ok: true", and discardRunAction deletes the run on the next line. finishAction does check the result (:586), so the safe pattern already exists. A failed read, unlike a failed write, throws and stops the step.
- How checked: code trace only
- Proposed fix: Have checkpoint return whether the write worked. Stop, start over and restart should return an error and keep the run when it did not.
- What the fix could break: A member whose board cannot be written would be unable to start over until it can. Offer a "discard anyway" choice if that matters.
- Needs database change: no
- Effort: small
- Confidence: high, the ignored result is visible in the code

### WF11-WF-05
- Category: Write flow
- Severity: Low
- Title: A brief database error during a Beacon Ranker save can wipe a board's tier lines
- What is wrong: Before saving, the code reads the board's current tier lines so it can keep them. If that one read fails, the code treats the board as having no tier lines and saves an empty list over them. The record of players deliberately left off is lost the same way.
- Location: lib/ranking-boards/run-store.ts:277-298
- Evidence: "const { data: boardRow } = await supabase" takes no error, then "opts.tierBreaks ?? boardRow?.tier_breaks ?? []" is written back.
- How checked: code trace only
- Proposed fix: Check the read's error, and return the failed result when there is an error or no row.
- What the fix could break: Nothing expected once WF11-WF-04 is fixed, since the failure would then be reported.
- Needs database change: no
- Effort: small
- Confidence: high on the code path; the read failing at that moment would be rare

### WF11-WF-06
- Category: Write flow
- Severity: Medium
- Title: In the draft room, a pick made while offline looks saved but is not
- What is wrong: The draft room shows a pick straight away and then sends it. If the connection drops, the send fails in a way the page does not catch. The pick stays on screen, that player's buttons stay locked, and no error appears, while the page says "Saved as you go". After a reload the pick is gone. People use this at live drafts, where phone signal is often poor.
- Location: app/my-beacon/draft-tracker/[trackerId]/draft-room.tsx:260-282, 510
- Evidence: "const result = await options.run();" has no try or catch around it. The lines that unlock the row, undo the change and show an error all come after it and never run when the call throws.
- How checked: code trace only
- Proposed fix: Catch the failure, treat it as { ok: false } with a sentence such as "Could not reach the server. That pick was not saved.", then run the existing unlock and undo lines.
- What the fix could break: If the pick reached the server but the reply was lost, the page would undo a pick that was saved. Recording the same pick again is safe, because a repeat overwrites the same row.
- Needs database change: no
- Effort: small
- Confidence: high, the missing catch is plain; the lasting lock was not seen in a browser

### WF11-WF-07
- Category: Write flow
- Severity: Medium
- Title: The board editor can hang on "Saving" and bring removed players back
- What is wrong: The editor clears its list of removed players before it sends them. If the connection drops, the page stays on "Saving..." and shows no error, and the removals are forgotten. The next save works and says "Saved", but the removed players are still in the database and return on reload. Name and tier changes are dropped in the same way.
- Location: app/my-beacon/rankings/[boardId]/board-editor.tsx:114-137, 164-173, 175-188
- Evidence: "pendingRemovals.current = new Set();" runs before "await saveBoardPlayers(", and the removals are put back only when the call returns a refusal, not when it throws. saveMeta also clears pendingMeta before writeMeta runs and does not put it back even after an ordinary refusal, although the status line says "retrying on next change" (:739).
- How checked: code trace only
- Proposed fix: Wrap both calls in try and catch, put the removals and the queued name or tier changes back on any failure, and set the error state.
- What the fix could break: A put-back name or tier change must not overwrite a newer one, so merge it under whatever is queued by then.
- Needs database change: no
- Effort: small
- Confidence: high, read directly; not run in a browser

### WF11-WF-08
- Category: Write flow
- Severity: Low
- Title: When saved items cannot be loaded, the site shows an empty list and not an error
- What is wrong: Several reads treat a failed database call as "nothing saved". A member could open a draft and see players who were already taken as available, or open saved trades and be told they have none. A bookmark change can succeed and then blank the bar. Nothing is deleted, but it looks as if it was.
- Location: lib/draft-tracker/store.ts:91-124, 160-182; lib/trade-finder-saves.ts:211-272; lib/bookmarks/load.ts:80-112
- Evidence: loadPicks has "if (error || !data || data.length === 0) break;" and returns what it has. loadSavedTrades reads only "data" from the reply. The Trade Ideas screen has a "could not be loaded" message (components/trade-finder.tsx:853-855), but this path never triggers it.
- How checked: code trace only
- Proposed fix: Return a failed state apart from an empty one. Show "Could not load your draft, try again" in the draft room and "could not be loaded" for saved trades. Bookmark actions should return an error when the reread fails. Keep the bar quiet on ordinary page loads.
- What the fix could break: Callers that expect a plain list need a small change each. The bookmark bar must still never take a page down.
- Needs database change: no
- Effort: medium
- Confidence: high on the code; how often reads fail is unknown

### WF11-WF-09
- Category: Write flow
- Severity: Low
- Title: A source or format choice that fails to save gives no sign of it
- What is wrong: When a member changes their value source or format, the site sets a cookie and then saves the choice to the account. If the account save fails, nobody is told. On a later page the older account setting wins over the cookie, so the choice seems to change back by itself.
- Location: app/actions/preferences.ts:42-51, 85-94; lib/preferences.ts:1-130; components/format-toggle.tsx:127, 146; components/source-toggle.tsx:140, 193-194
- Evidence: Both functions return nothing, and "await supabase.from("user_preferences").upsert(" has its result thrown away.
- How checked: code trace only
- Proposed fix: Return ok or an error from both actions, and have the two toggles say "Could not save that choice to your account."
- What the fix could break: Nothing expected. The toggles need a place to announce the message.
- Needs database change: no
- Effort: small
- Confidence: high on the ignored result

### WF11-WF-10
- Category: Write flow
- Severity: Medium
- Title: A guest told to "Sign in to keep it" loses the board if they use the normal sign-in link
- What is wrong: A guest building rankings is told twice that signing in keeps the board. Neither sentence has a link. The board is carried over only if they use the special link in the limit window or on the finished screen. A guest who follows the advice through the site header is signed in, finds no trace of the board, and it is deleted about 48 hours after its last change.
- Location: app/tools/custom-rankings/runner.tsx:318-323; app/tools/custom-rankings/wizard.tsx:393-400; components/site-header-controls.tsx:256; app/tools/custom-rankings/page.tsx:173-198, 240-241; app/tools/custom-rankings/guest-cap-dialog.tsx:10-11
- Evidence: "claim={claim && Boolean(user) && Boolean(guestId)}" needs claim=1 in the address. The header link is href="/login" with nothing attached. For a signed-in reader the guest board is never looked up, because loadGuestRun sits in the "else if (guestId)" branch. LOGIN_HREF is used only in guest-cap-dialog.tsx and finished-summary.tsx.
- How checked: code trace only
- Proposed fix: When a signed-in reader opens Beacon Ranker and still has the guest cookie with a board behind it, offer "Keep the board you built as a guest" or claim it straight away. Also turn both sentences into links to LOGIN_HREF.
- What the fix could break: On a shared computer, claiming without asking could put one person's guest board in another's account, so an offer is safer than doing it silently.
- Needs database change: no
- Effort: small
- Confidence: high, every use of the claim link was searched for

### WF11-WF-11
- Category: Write flow
- Severity: Low
- Title: There is no limit on how many ranking boards one account can create
- What is wrong: A member can create any number of boards, each with up to 2000 players. The nightly community rankings job loads the players of every included board before it narrows them to one per account. One account running a script could make that job slow or make it fail for everybody. Draft trackers and bookmarks already have limits.
- Location: app/my-beacon/rankings/actions.ts:63-100; lib/community-rankings/build.ts:75-101; lib/community-rankings/eligibility.ts:47-70
- Evidence: createBoard has no count and no rate limit, and no limit on boards per member was found in the migrations (0321 limits players per board only). The job reads all boards' players first and calls eligibleBoardsByFormat afterwards. A board needs a format to be read, which an import sets.
- How checked: code trace only
- Proposed fix: Add a generous limit per account (for example 50) with a trigger like the one for trackers, plus a check in createBoard and startRunAction. In the job, pick the newest boards per account before loading players. While there, replace the raw database error text returned at rankings/actions.ts:95 with a plain sentence.
- What the fix could break: A member already over the limit could not add more, so count existing boards first. Picking before loading must still respect the minimum player count.
- Needs database change: yes
- Effort: medium
- Confidence: medium, the missing limit is clear but the point at which the job fails was not measured

### WF11-WF-12
- Category: Write flow
- Severity: Low
- Title: A shared trade link cannot be taken back, and some of what it shows is not explained
- What is wrong: Once a trade link is public there is no way to make it private or delete it, and it stays up after the account is deleted. A link for an imported Sleeper trade shows both teams' names, or usernames where a team has no name, although the page says "only the trade summary is shown". A guest who presses the button to order a Trade Review has a public link made for them, with no words beforehand.
- Location: supabase/migrations/0101_signal_check_analyses.sql; app/tools/trade-calculator/import-actions.ts:327-349, 692-737; lib/signal-check/freeze.ts:49-60, 99-102; app/tools/trade-calculator/sleeper-import-panel.tsx:842-845; app/tools/trade-calculator/signal-check-builder.tsx:276-297; components/trade-builder/open-trade-builder.tsx:237-258; components/commerce/trade-review-offer.tsx
- Evidence: A search of app, lib and components finds only inserts and reads on signal_check_analyses. buildPublicPayload puts teamLabels in the public part. The order button saves with "makePublic: !signedIn", and the offer component has no wording about a public link. The code comments show the guest behavior is intended; the missing part is telling the reader. A guest's own trade carries no team names on this path.
- How checked: code trace only
- Proposed fix: Change the import sentence to say that both team names appear on the link. Tell guests beside the order button that a link to the trade will be created. Add a "Turn off this link" button for members, handled by an owner-checked server action that sets is_public to false.
- What the fix could break: Turning a link off breaks it wherever it was posted, and a shared image may stay cached for a while. A paid review must still be able to read the row, so check lib/commerce/context.ts before adding it.
- Needs database change: no
- Effort: medium
- Confidence: medium, no removal path was found in code, but links are hard to guess and the need for removal is the owner's call
