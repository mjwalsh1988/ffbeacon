Build report, issue 33: A pick made with no connection looks saved in the Draft Tracker but is lost

Status: built, with tests. Not committed.

What the issue was
A server action that cannot be reached (no connection, or a release while the page is open) rejects instead of returning. Nothing caught it. In the draft room the pick stayed on screen and the player stayed locked. In setup, "Starting..." stuck and blocked every retry. The delete button and two admin forms had the same gap.

Files changed
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\my-beacon\draft-tracker\[trackerId]\draft-room.tsx
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\my-beacon\draft-tracker\new\draft-wizard.tsx
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\my-beacon\draft-tracker\delete-tracker-button.tsx
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\admin\draft-value\draft-value-settings-manager.tsx
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\admin\on-the-clock\on-the-clock-settings-manager.tsx
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\my-beacon\draft-tracker\lost-connection.test.tsx (new, 13 tests)
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\admin\settings-lost-connection.test.tsx (new, 4 tests)

What I checked and found
- The missing catch was present in every place the brief names.
- The team names dialog saves through the room's mutate, as the verifier said. It was changed later for review finding 4.
- The draft tracker actions do not redirect. The admin actions do, through requireAdmin.
- The setup page already has an "All saved drafts" link above the form, so the wizard message points to it by that name.

Review fixes (audit/fix/reports/review-0033.md), applied after the first build
- 1: the top Undo button is off while the last pick is saving.
- 2: a failed board clear merges picks back instead of replacing the list, and the clear button is off while any pick is saving.
- 3: each failed write draws its own alert and names what was lost.
- 4: the team names dialog resets only on opening, so "Team names saved." stays.
- 5: a failed names save raises one alert: inside the dialog if it is still open, otherwise in the room.
- 6: new delete wording.
- 7: the three On The Clock admin buttons use aria-disabled and ignore presses while saving, so focus stays.
- 8: order and status roll back to the last value the server accepted.
- 10: the player list keeps the focused row drawn after a rollback (team list: available-players.tsx). No test of its own.
- 12: setup banner reworded.
- 9 not built: a sticky alert can sit over page content, including a focused control, and the review asks for a browser check, which was not done. The alerts stay in the top panel.
- 11 not built, separate issue: a successful status, names or clear action refreshes the page data and can drop a pick still queued from the screen until a reload. Suggest filing it.

Second review fixes (audit/fix/reports/review-0033-second.md)
- 1: a names save that fails after the dialog is closed raises the room's alert.
- 2: a blocked Undo or Start the board over press says why.
- 3: re-tapping a player during a failing board clear no longer drops the saved pick.
- 4: only the first alert carries the connection advice.
- 5: the player list holds the focused row after more than one rollback, and the Show more count matches what is drawn.
- 6: new setup banner.
- 7: the undo sentence says "this pick" when the player is not on the board.
- 8 skipped (optional): a superseded order or status change still raises its alert.
- Tests added for 1, 2 and 4. None for 3 or 5.

Extra files changed for the review
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\my-beacon\draft-tracker\[trackerId]\team-names-dialog.tsx
- C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\my-beacon\draft-tracker\[trackerId]\available-players.tsx

Design choices
- Every catch calls unstable_rethrow first, so a Next redirect still works.
- One departure from the reviewer's wording: a moved pick whose player is not on the board reads "The move of this pick did not save." (lower case "this").

Visitor-facing sentences, final
Draft room. The first alert is followed by "Check your connection and try again. If it keeps happening, reload the page." Later ones carry only the first sentence.
- "The pick of {player} did not save."
- "The move of {player} did not save." or "The move of this pick did not save."
- "The undo of {player} did not save." or "The undo of this pick did not save."
- "The new board order did not save."
- "The team names did not save." (in the dialog)
- "The draft status did not save."
- "The board was not cleared."
- On a blocked press: "{player} is still saving. Try again in a moment." and "A pick is still saving. Try again in a moment."
Elsewhere
- Draft setup: "That did not save. Check your connection, then look under All saved drafts before you try again, in case this draft was created."
- Setup banner, changed: "Your answers from last time are filled in."
- Delete a draft: "We could not confirm that this draft was deleted. Check your connection, then reload the page. If the draft is still listed, delete it again."
- Admin, Beacon Steals model: "Error: could not save. Check your connection and try again. If it keeps happening, reload the page."
- Admin, On The Clock: "Failed: No answer from the server. Check your connection and try again. If it keeps happening, reload the page."
A refusal the server did answer is unchanged: "That did not save. Try again."

Behavior changes
When a write gets no answer, the draft room undoes the change on screen, unlocks the player and raises an alert. Setup and delete buttons stay usable. Undo (top button) and Start the board over are unavailable while a pick is saving. If the server did save and only the reply was lost, a reload shows the saved state.

Other
progress.md was not edited (shared with other agents). Proposed entry: "Audit #33. Draft Tracker and two admin settings forms: a write that cannot reach the server is now undone on screen, unlocked and announced."

Proposed SQL
None. No database change, so no count select.

Found and not fixed
- First review findings 9 and 11: each should be its own item (9 with the roster sheet and dialog case, checked in a browser).
- Database faults shown as something else (issue 435) and missing action tests (436) are separate issues.

Check results
- npx vitest run app/my-beacon/draft-tracker app/admin/settings-lost-connection: 17 of 17 passed. In-repo fake DOM, not a browser. New: two writes in flight, one alert per failure, names success message staying, a real redirect error getting through the real unstable_rethrow, order rollback, undo and clear blocked while saving and saying why, names failure after the dialog is closed.
- npm run typecheck: passed (the lib/league-signal-check.ts error is gone).
- npx eslint on the nine files: clean.
- verify:idp-invariant: not run, no League Pulse code touched.
- Not run: full suite, build, a real offline test in a browser.
