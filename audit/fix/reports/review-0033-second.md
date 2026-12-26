Second review, issue 33: a pick made with no connection looks saved in the Draft Tracker but is lost

VERDICT
Not quite safe to ship. One fix is needed first: finding 1, a failed team names save can now be silent. It comes from the quiet option I proposed in the first review. After that small edit it is safe to ship. Findings 2 to 4 are worth doing in the same pass. The rest are low.

How checked: code trace, the two test files, typecheck. No browser, no real offline run. Findings are traced, not reproduced.

FIRST REVIEW FINDINGS
- 1, undo of a pick still saving: closed, with a test. See new finding 2 for the silent press.
- 2, failed board clear: closed for both scenarios described, with tests. One related case remains, new finding 3.
- 3, one alert per failure with the player's name: closed, with a test.
- 4, "Team names saved." cleared early: closed, with a test.
- 5, two alerts for a names failure: closed while the dialog is open, but it opened new finding 1.
- 6, delete wording: closed.
- 7, admin buttons and focus: closed. Save reads "Saving..." and the live region says it too, so the reason is heard.
- 8, order and status rollback: closed. Both failing, only the first failing, and only the second failing all end on the right value. Order has a test, status does not.
- 10, focus at the bottom of the list: closed for one failed pick, not for two. See new finding 5.
- 12, setup banner: the false sentence is gone. See new finding 6.

NEW FINDINGS

1. Medium, fix before shipping. A names save that fails after the dialog is closed says nothing.
File: app/my-beacon/draft-tracker/[trackerId]/draft-room.tsx, lines 307 and 484 to 500.
Scenario: press Save names on a weak connection, then Cancel or Escape while it reads "Saving...". The save fails. The dialog holds the error but is not drawn, quiet stops the room's alert, and reopening the dialog clears the error. The names are lost with no message. Before this work a refusal from the server did raise the room's alert here, so this is a regression.
Change: decide at the moment of failure.
  const namesOpenRef = useRef(false);
  namesOpenRef.current = namesOpen;
Option type: quiet?: () => boolean;
In mutate: if (!options.quiet?.()) { ... }
In handleSaveNames: quiet: () => namesOpenRef.current,
Test: submit, close the dialog, then fail the save. Expect exactly one alert.

2. Medium. The blocked Undo and Start the board over buttons do nothing and say nothing when pressed.
File: draft-room.tsx, lines 614 to 621 and 639 to 645.
Both stay reachable and are announced as unavailable, which is right. But no reason is given. The common case is a mis-tap followed at once by Undo: the press lands while the pick is saving, is ignored, and the reader may believe it worked.
Change in the Undo onClick:
  if (!lastPick || !lastPickName) return;
  if (lastPickBusy) {
    setAnnouncement(`${lastPickName} is still saving. Try again in a moment.`);
    return;
  }
In the clear onClick:
  if (orderedPicks.length === 0) return;
  if (busyPlayerIds.size > 0) {
    setAnnouncement("A pick is still saving. Try again in a moment.");
    return;
  }
This uses the existing polite region.

3. Low to medium. A saved pick can still leave the screen after a failed clear.
File: draft-room.tsx, lines 334 to 364 and 520 to 535.
Scenario: Sam is drafted and saved. Clear the board on a weak connection, then tap Sam again while the clear is pending. Both fail. The clear's merge keeps the new Sam pick, then that pick's own rollback removes Sam, because at the time of the tap no earlier pick existed. The server still has Sam drafted, but the board shows Sam as available until a reload. Tapping again is safe.
Change:
  const restored = useRef(new Map<string, TrackerPick>());
In addPick's apply, before setPicks: restored.current.delete(player.playerId);
In addPick's revert, before setPicks:
  const back = existing ?? restored.current.get(player.playerId) ?? null;
and return back ? [...rest, back] : rest.
In handleClear's revert, before setPicks:
  restored.current = new Map(snapshot.map((p) => [p.playerId, p]));
The delete in apply stops an old entry from being used by a later pick.

4. Low to medium. Several failures at once repeat the same advice each time.
File: draft-room.tsx, lines 300 to 311.
Five picks queued on a hanging connection give five assertive alerts, each ending with the same two sentences. That is a long stretch of speech with a draft clock running, and some screen readers cut one alert off with the next.
Change: give the advice once. In the catch, set a local let lost = true. When adding:
  setFailures((prev) => [
    ...prev,
    { id, text: lost && prev.length > 0 ? options.unsaved : text },
  ]);
The first alert then carries the advice and later ones only name what was lost. If the first entry is a refusal the server answered, the advice is skipped; that is acceptable, since that text already says to try again. Update the two-failure test.

5. Low. Two failed picks from the bottom row still lose focus, and the Show more count can be wrong.
File: app/my-beacon/draft-tracker/[trackerId]/available-players.tsx, lines 137 and 138, and the Show more block near line 441.
Scenario A: take the last visible row twice. Both fail. The focused row ends two places past the page, the test for heldIndex === visible is false, and focus falls to the body.
Scenario B: when the extra row is the last one, the button still reads "Show more (1 still to come)" and reveals nothing.
Change:
  const heldNear = heldIndex >= visible && heldIndex < visible + PAGE_SIZE;
  const shown = filtered.slice(0, heldNear ? heldIndex + 1 : visible);
Show the button when shown.length < filtered.length, and count filtered.length - shown.length. The bound stops a change of order from drawing hundreds of rows.

6. Low. "Picked up where you left off." is not quite true.
File: app/my-beacon/draft-tracker/new/draft-wizard.tsx, line 287.
The answers are restored but the step is not. The reader is back on the first question and the Settled list is empty. The banner also stays up through every later step.
Change to: "Your answers from last time are filled in."
That is true in every state where the banner shows. It is hidden after Start over and when there was nothing to restore.

7. Low. Wrong capital in one failure sentence.
File: draft-room.tsx, line 447.
Undoing a pick whose player is not on the board reads "The undo of A player who is not on this board did not save." The build report does not list this sentence.
Change: unsaved: `The undo of ${playersById.has(playerId) ? name : "this pick"} did not save.`, and add playersById to the dependency list. This matches the move wording.

8. Low. A superseded order or status change still raises an alert.
File: draft-room.tsx, lines 463 to 518.
Press ADP, then Player. The first fails, the second saves. The alert "The new board order did not save." stays although the order on screen is saved.
Optional change: with quiet as a function (finding 1), pass quiet: () => turn !== orderTurn.current, and the same with statusTurn.

THE LIST OF FAILURE ALERTS
- Growth: bounded in practice. Every new write empties the list, so it holds only failures of writes in flight since the last press. No cap is needed once finding 4 is done.
- Clearing: any new write clears it, so a retry removes the alert at once, before it is known to succeed. If the retry fails, a new alert is added and announced. A pick that saves on its own does not clear another pick's alert, which is right.
- Dismissing: there is no dismiss button. Acceptable, since the next press clears it.
- Removal is not announced, which is right.
- Each alert has its own key, so earlier ones are not redrawn or read again. A test checks this.

SHOULD FINDING 9 BE ITS OWN ITEM
Yes. A sighted reader far down the board on a phone sees a player come back with no reason, and the alerts can appear behind the open roster sheet or the "which team" dialog, where some screen readers skip them. The builder was right not to add the sticky bar untested: it could cover a focused control (WCAG 2.4.11). The new item should cover the phone placement and the open-sheet case together, with a browser check.

Finding 11 should be its own item too, and it does not need a bad connection: a successful clear, status or names change refreshes the page data and can hide a pick still queued behind it, though the pick saves. The change is in the first report.

TESTS
Good and real. The redirect test uses the real unstable_rethrow and a real redirect error. Missing: the closed-dialog names failure (finding 1), re-picking a cleared player (finding 3), status rollback, focus after a rollback, and a repeated delete failure.

BUILD REPORT
Line 19 still says team-names-dialog.tsx needed no change, and lines 14 and 15 give the old test counts. Correct them.

CHECK RESULTS
- npx vitest run app/my-beacon/draft-tracker app/admin/settings-lost-connection.test.tsx: 2 files, 16 tests, all passed.
- npm run typecheck: passed. The earlier error in lib/league-signal-check.ts is gone.
- Not run: lint, full suite, build, browser.
