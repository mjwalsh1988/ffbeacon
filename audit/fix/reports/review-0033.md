Review, issue 33: a pick made with no connection looks saved in the Draft Tracker but is lost

VERDICT
Not safe to ship yet. The single-failure case in the brief is fixed correctly in every place, and a normal connection behaves as before. But the new catch makes rollbacks run in cases where they could not run before, and three of those are wrong: an unsaved pick can come back looking saved (finding 1), a saved pick can vanish from the screen (finding 2), and a second failed pick is silent for a screen reader (finding 3). All three are small edits in draft-room.tsx. Fix 1, 2 and 3, then ship. Findings 4 to 7 are small and worth doing in the same pass. 8 to 12 can follow.

How checked: code trace, the installed Next 15.5.31 and React 19.2.6 source, the two test files, and typecheck. No browser and no real offline run. Findings are traced, not reproduced.

Background used below: Next sends server actions one at a time, in order. A second action waits until the first answers or fails, and a failure lets the next one run. So on a weak connection several writes are often queued.

FINDINGS

1. High. Undoing a pick that is still saving can bring back an unsaved pick as if it were saved.
File: app/my-beacon/draft-tracker/[trackerId]/draft-room.tsx, lines 570 to 581, with handleUndo at 414.
Scenario: weak connection. Tap Mine on Sam Carter. While that is pending, press "Undo Sam Carter" in the top panel. Both sends fail. The pick's rollback removes Sam (already gone). The undo's rollback then puts Sam back, because its copy was the unsaved pick. Sam is off the board, unlocked, and in no database: the original bug. The roster undo and move buttons check busyPlayerIds; this top button does not. Same result for an unsaved team move followed by this undo. Before this change the undo's rollback never ran on a lost connection, so this path is new.
Change: above secondaryButton add
  const lastPickBusy = lastPick !== null && busyPlayerIds.has(lastPick.playerId);
On the button:
  aria-disabled={!lastPick || lastPickBusy}
and in its onClick:
  if (!lastPick || !lastPickName || lastPickBusy) return;

2. High. A failed "Start the board over" can drop picks that did save, or restore one that did not.
File: draft-room.tsx, lines 484 to 494 and the button at 595 to 606.
Scenario A: clear the board on a weak connection, then tap a player while the clear is pending. The clear fails and setPicks(snapshot) replaces the whole list, so the new pick leaves the screen. That pick then sends and saves. The player shows as available but is drafted in the database.
Scenario B: clear while a pick is still in flight, and both fail. The snapshot holds the unsaved pick, so it returns looking saved.
Change to the revert:
  revert: () =>
    setPicks((prev) => {
      const since = new Set(prev.map((p) => p.playerId));
      return [...snapshot.filter((p) => !since.has(p.playerId)), ...prev];
    }),
Replace the comment above it, which says a whole-list restore is right. Then block the button while anything is saving:
  aria-disabled={orderedPicks.length === 0 || busyPlayerIds.size > 0}
  if (orderedPicks.length === 0 || busyPlayerIds.size > 0) return;

3. High for this site. Two failed picks in a row are announced once, and the message does not say which player.
File: draft-room.tsx, lines 282 to 295 and the alert at 616 to 620.
Real; the builder's note is right. Scenario: tap player A, then player B, with no connection. A fails and the alert appears. B fails a moment later with the identical string, so the state does not change, the page does not change, and a screen reader says nothing. The reader believes B saved. A repeat after a new tap IS announced, because each new write clears the error first.
The verifier did not ask for the player's name; the brief only wants the reload advice. I still recommend the name, because without it the reader cannot tell which pick came back.
Change:
- Replace the error state with a list:
  const [failures, setFailures] = useState<{ id: number; text: string }[]>([]);
  const failureId = useRef(0);
- Replace NOT_SENT with the advice alone:
  const NOT_SENT_HELP = "Check your connection and try again. If it keeps happening, reload the page.";
- Add a required option to mutate, unsaved: string. In the catch:
  result = { ok: false, error: `${options.unsaved} ${NOT_SENT_HELP}` };
- At the start of mutate: setFailures([]). On failure, instead of setError:
  const id = (failureId.current += 1);
  setFailures((prev) => [...prev, { id, text: result.error }]);
  (copy result.error to a const first so TypeScript keeps the narrowing)
- Render one alert each:
  {failures.map((f) => (
    <p key={f.id} role="alert" className="mt-3 text-sm text-signal-danger">{f.text}</p>
  ))}
- Sentences to pass as unsaved:
  addPick: `The pick of ${player.name} did not save.`
  move: `The move of ${target.name} did not save.`
  undo: `The undo of ${name} did not save.`
  order: "The new board order did not save."
  names: "The team names did not save."
  status: "The draft status did not save."
  clear: "The board was not cleared."
A refusal the server did answer still says only "That did not save. Try again." with no name. Two of those are now both announced, since each gets its own alert.

4. Medium. "Team names saved." is cleared almost at once after a successful save.
File: app/my-beacon/draft-tracker/[trackerId]/team-names-dialog.tsx, lines 48 to 53.
Real by trace; the builder's note is right. The save runs in a transition, so React holds the room's new teamNames until the action ends. "Team names saved." is drawn first. Then the new teamNames array arrives, the effect lists it as a dependency, runs, and calls setSaved(""). The confirmation is blanked long before the 900 ms close, so a screen reader may say nothing or cut off. Older than this change. The failure message is not affected: the rollback restores the same array, so the effect does not run and the typed names stay.
Change: reset only when the dialog opens. Add useRef to the import, then
  const wasOpen = useRef(false);
  useEffect(() => {
    const opening = open && !wasOpen.current;
    wasOpen.current = open;
    if (!opening) return;
    setDraft(Array.from({ length: teamCount }, (_, i) => teamNames[i] ?? ""));
    setError(null);
    setSaved("");
  }, [open, teamCount, teamNames]);

5. Medium. A failed team names save raises two alerts, not one.
File: draft-room.tsx, lines 291 to 295 with handleSaveNames at 457.
mutate sets the room's alert and returns the error, and the dialog draws its own alert. SlideUpDialog sets aria-modal but does not make the page behind it inert, so some screen readers can speak both. The room's copy is also left on the page after the dialog closes. The build report says the message stays inside the dialog; the test looks only inside the form and misses the second one.
Change: add an optional quiet?: boolean to mutate, skip the room's alert when it is set, and pass quiet: true from handleSaveNames.

6. Medium. Retrying a delete whose reply was lost gives a false refusal.
File: app/my-beacon/draft-tracker/delete-tracker-button.tsx, lines 26 and 27.
Scenario: the server deletes the draft and the reply is lost. The message says to try again. The retry finds no draft and answers "That draft is not yours to delete." No harm to data, but it is wrong and alarming.
Change the sentence to: "We could not confirm that this draft was deleted. Check your connection, then reload the page. If the draft is still listed, delete it again."

7. Medium. The On The Clock admin buttons drop keyboard focus while saving.
File: app/admin/on-the-clock/on-the-clock-settings-manager.tsx, lines 1321 to 1343.
Real. disabled={isPending} sits on the button that has focus, so focus falls to the page body and is not returned when it re-enables. After a failure the admin has to find Save again. The Beacon Steals form already does this correctly.
Change: on all three buttons replace disabled={isPending} with aria-disabled={isPending}. Add
  if (isPending) return;
as the first line of save, resetForm and resetSaved (before window.confirm in resetSaved). .ss-btn already styles aria-disabled the same as disabled.

8. Low to medium. Quick repeat changes of board order or draft status can roll back to a value that was never saved.
File: draft-room.tsx, lines 443 to 455 and 473 to 482.
Scenario: the board is ordered by value. Press ADP, then Player, with no connection. The first failure restores value, the second restores ADP, which was never saved. If only the first fails, the screen shows value while the server holds alphabetical. Mark finished then Reopen has the same fault. No pick is affected and a reload corrects it.
Change for order, and the same shape for status:
  const savedOrder = useRef(tracker.orderBy);
  const orderTurn = useRef(0);
In handleChangeOrder:
  const turn = (orderTurn.current += 1);
  revert: () => { if (turn === orderTurn.current) setOrderBy(savedOrder.current); },
  run: async () => {
    const result = await setTrackerOrder(tracker.id, next);
    if (result.ok) savedOrder.current = next;
    return result;
  },
and drop previous.

9. Low to medium. A sighted reader on a phone may not see the failure.
File: draft-room.tsx, lines 616 to 620.
The alert is in the top panel. Someone scrolled down the board sees the player reappear with no explanation, and an undo made inside the phone roster sheet fails behind the sheet. A screen reader hears the alert unless the open sheet hides it. This position is older than the change, but it is the brief's own scenario.
Suggested change: move the alerts to the end of the room's outer div, in a wrapper rendered only when there are failures, with
  className="sticky bottom-[calc(56px+3px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-ground py-3 lg:bottom-0"
That is the offset the On The Clock admin bar uses. Check it in a browser. This does not solve the roster sheet case.

10. Low. Focus can be lost when a pick rolls back at the bottom of the visible list.
File: app/my-beacon/draft-tracker/[trackerId]/available-players.tsx, lines 134 and 171 to 187.
Scenario: take the last visible row (row 25 of 25). Focus moves to the player who slides into that seat. The pick fails, the first player returns, and the focused row becomes row 26, which is not drawn, so focus falls to the body. In every other row focus stays put, because rows are keyed by player.
Change: add const [heldId, setHeldId] = useState<string | null>(null); call setHeldId(next?.playerId ?? null) in the focus handoff before button.focus(); and compute
  const heldIndex = heldId ? filtered.findIndex((p) => p.playerId === heldId) : -1;
  const shown = filtered.slice(0, heldIndex === visible ? visible + 1 : visible);

11. Low, older than this change, suggest its own issue. A pick in flight can be dropped from the screen when a status, names or clear action SUCCEEDS.
File: draft-room.tsx, lines 116 to 120, with revalidateList() in actions.ts at 343, 372 and 394.
Those three actions refresh the room's page data. The effect then replaces the pick list with the server's copy, which does not hold a pick still queued. The pick saves but shows as available until a reload. The comment in actions.ts at 53 to 59 describes this hazard for the other actions.
Change: keep a busyRef in step with busyPlayerIds and use
  setPicks((prev) => [
    ...initialPicks.filter((p) => !busyRef.current.has(p.playerId)),
    ...prev.filter((p) => busyRef.current.has(p.playerId)),
  ]);

12. Low. Setup banner after a lost reply.
File: app/my-beacon/draft-tracker/new/draft-wizard.tsx, line 287.
The saved answers are kept, which is right. But a reader who checks the list, finds the draft was created and later returns to setup reads "Nothing has been created yet." Change to "Picked up where you left off."

CHECKED AND CORRECT

Coverage: only draft-room, draft-wizard and delete-tracker-button import the tracker actions. All seven room actions go through mutate. The create, delete, Beacon Steals save, and On The Clock save and reset calls are all caught. The team names dialog is covered through mutate. No uncaught server action remains under app/my-beacon/draft-tracker.

Several picks in flight: if A fails while B is pending or saved, only A is removed and B stays. Two failed picks both roll back. A failed undo of a SAVED pick restores the original row with its original time, so its pick number is right. A failed move restores the old team. Exceptions are findings 1 and 2.

Lost reply, then retry:
- Pick: safe. An upsert on (tracker_id, player_id), backed by a unique constraint, so no duplicate, and the first pick time is kept.
- Undo and clear: safe. Deleting nothing still answers ok.
- Move, order, names, status, admin saves: safe. They write the same values again.
- Create a draft: NOT safe. It is a plain insert, so a retry makes a second draft. The message warns about it as the verifier asked, and the "All saved drafts" link is on the page above the form.
- Delete: safe for data, wrong message (finding 6).

unstable_rethrow: correct. It is first in every catch. Next rejects with a redirect error when requireAdmin redirects, so the admin forms pass it on. The tracker actions do not redirect.

Site released mid draft: Next throws an unrecognized action error, which is caught. A retry cannot work until a reload, and the message says to reload.

Announcements: role="alert" is right for the room, setup and delete. Setup, delete and Beacon Steals clear the old text first, so a repeat is announced. On The Clock uses a polite region and "Saving..." comes between, so a repeat is announced there too. That text is at the top of a long form while the buttons are at the bottom, which is older than this change.

Focus: the setup, delete, clear and Beacon Steals buttons use aria-disabled and keep focus.

Wording: plain ASCII, American English, no banned phrases.

TESTS
They are real: they mount the real components, reject the action, and check what is drawn. Gaps:
- unstable_rethrow is a mock that does nothing, so no test proves a redirect gets through. Use the real one through vi.importActual and reject with a real redirect error in one admin test. The On The Clock tests do not check the call at all.
- No test has two writes in flight. Add: A fails while B saves; A and B both fail with two alerts; Undo pressed while the pick is pending; a pick made while a failing clear is pending.
- The names test should check the whole page for exactly one alert, and a success test should check that "Team names saved." is still there after the save settles.
- No test repeats a delete failure.
- The room test expects the current sentence, so it changes with finding 3.

CHECK RESULTS
- npx vitest run app/my-beacon/draft-tracker app/admin/settings-lost-connection.test.tsx: 2 files, 8 tests, all passed.
- npm run typecheck: FAILS, run twice, one error: lib/league-signal-check.ts(63,3) TS2305, '@/lib/signal-check/types' has no exported member 'ValueResolver'. That file is another task's uncommitted work. No error in the files for issue 33. It must be fixed before any commit that includes it.
- Not run: lint, full suite, build, browser.
