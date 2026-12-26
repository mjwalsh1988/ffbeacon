Second review: audit issues 18 and 35 (2026-12-25)

VERDICT
Safe to ship once findings 1 and 2 below are fixed. Both were opened by this round and each is a one or two line change. They need a test each, not a third full review. The two high findings from the first review are closed, both departures are sound, and I found no way for a finished hand edit to be overwritten silently except the known database gap.

FIX BEFORE SHIPPING

1. Medium. The list titled "Beacon Ranker's list, N players" is not the list that would be written.
Where: app/tools/custom-rankings/runner.tsx:132, 410-416, 650-666.
It shows provisionalBoard(state), which leaves out players on the board the run has not reached yet. The write uses boardForFlush(state), which keeps them.
Scenario: a run over a 100 player board stops at question 5. The question opens beside "Beacon Ranker's list, 5 players", when choosing it writes 100. The member may think 95 players would go, and choose wrongly. The old title, "Board so far", was true. My finding 10e asked for the new title without catching this.
Exact change:
- Import boardForFlush, and set const listed = boardChange ? boardForFlush(state) : provisional.
- Use listed for BoardSoFar's board and for listCount, and listed.length when normalizing breaks outside a tier pass.
- Test: a run over a four player board with no answers shows "Beacon Ranker's list, 4 players".

2. Medium, rare. After a half-finished write, "Start a different run" and starting a new run can drop the run without repairing the board.
Where: actions.ts:171 and 687, with adoptBoard at 442-454.
Both skip the save when answers.length equals checkpointCount. That is right only if the board holds the list from that checkpoint. adoptBoard now marks a half-written board as the run's own, so there is no question and no save.
Scenario: nothing new to save, the member picks "Use Beacon Ranker's list", the hand-added players are deleted, and the write then fails. The error shows. After a reload the mark matches, so no question appears. "Start a different run" then deletes the run, and the players the Ranker's list should have brought back are lost. A failed save after an undo gets there too.
The same gap also deletes the run without asking when an undo was refused because of a hand edit.
Exact change:
- In both places use: run.answers.length > run.checkpointCount || run.savedBoard === null (openRun in startRunAction). savedBoard is null exactly when the board is not known to hold the last checkpoint.
- In startRunAction set boardNotice to "new-run" only when openRun.answers.length > openRun.checkpointCount, so its sentence stays true.
- Test: fail the upsert during a "ranker" choice with checkpoint 3, let it work again, start over, and expect the Ranker's list on the board before the run is gone.

LOW, CAN FOLLOW

3. A hand edit can go unmentioned when all counts come out empty.
Where: board-change.ts:77-85.
If the member adds a player by hand whom the run has also placed but not saved, added is 0 and the order check ignores the player. No sentence then says the member's placing is replaced.
Exact change: when added and removed are 0 and reordered is false, push "Your changes to the list will be replaced." as in the no-counts case.

4. "Saving." is spoken for "Keep my edited board" too, which saves nothing (runner.tsx:334).
Exact change: setMessage(keep === "ranker" ? "Saving." : "Ending the run.").

5. After a tier pass that drew no lines, the finishing text says "The tier lines you drew in this run replace the ones on the board." If the member drew lines by hand during that pass, those lines go and there are none to replace them.
Exact change: "The tier lines from this run replace the ones on the board."

FIRST REVIEW, FINDING BY FINDING
- 1 closed. Counts compare against the last saved list. Both cases I reproduced are now tests and give no false adds or removals. With no provable last save, no counts are shown and the text says only that changes will be replaced.
- 2 closed. The shown mark is required, checked for shape, and compared on the server. A second edit asks again with fresh counts. It cannot loop by itself: each repeat needs the list to have really changed since the last question.
- 3 closed for the false question. It opened finding 2 above.
- 4 closed. A late stamp misses a new run, because that run starts at zero answers.
- 5 closed. The board row is read before any delete, and an error or missing row returns failed with nothing changed.
- 6 closed, apart from the wording in finding 5.
- 7 recorded without a notice, which fits the owner's rule.
- 8 closed. Both notices are true where they appear.
- 10a to 10d and 10f closed, with finding 4 as the one wording point. 10e needs finding 1.

THE TWO DEPARTURES
- Accepting a board at the run's own mark: sound. That mark is server-written, members cannot update runs (migration 0312), and the check repeats inside the write. A board at that mark holds the run's own last work, so nothing of the member's is lost. If it changes in between, the member is asked again.
- Re-marking only after rows started changing: sound, and better than what I proposed. A refused claim or failed read cannot absorb a hand edit. A hand edit landing between the failed write and the re-read could still be absorbed. That is the same sub-second gap as before and needs the database function to close.

OTHER CHECKS
- Forging: the shown mark must equal the hash of the member's own current board. A forged one is refused with the question, or matches what is there. It cannot reach another member's board.
- Ownership: every action still loads the run under the caller's session, and startRunAction still checks user_id. The new server writes use the run id from that load, never one from the request.
- Conditional update: updated_at is never null, and no migration adds a trigger that changes it. A rename or tier label save only causes another read, up to three. It would take a separate save landing inside each of three sub-second tries to fail, and the next save tries again. No false question and no lasting block.
- Status messages: "Saving." and "The board changed again. Check the differences and choose." are each set once in the one live region. On a second change focus returns to the heading, which is described by the reason and new counts. Focus stays on the button when an error comes back.
- Wording: plain ASCII, American English, none of the listed problems.

FINDING 9
It does not need its own item. Only guest boards with defenders, claimed at the limit before this ships and not continued since, are affected. Each gets at most one unneeded question, and either answer ends it safely. The sentence may say the member removed one player when they did not. New claims store the right mark. A line in the build report is enough.

STILL OPEN, NOT CAUSED BY THIS WORK
- 348 should come soon. After a failed write, "Save and stop" still says saved and "Start a different run" still deletes the run.
- Reading the code, "Start a different run" on a finished, saved board returns "Could not find that run.", because saving has already deleted the run. Those lines are unchanged by this work. Worth its own item if not already listed.

TESTS
The new tests are real and cover what the first review listed as missing, except these:
- the runner after a second edit: the spoken message and the focus on the heading
- a runner test for the error path
- findings 1 and 2 above

CHECKS RUN
- vitest on both folders: 10 files, 104 tests pass.
- npm run typecheck: clean. eslint on both folders: clean.
- Findings 1 to 5 come from reading the code; I did not reproduce them by running it.
- Not done: browser or screen reader pass, full suite, build, live database check.
