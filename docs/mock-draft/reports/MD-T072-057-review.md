# MD-T072 toast and MD-T057 announcer: review

Findings marked "reproduced" were run against the real modules in a throwaway
test outside the project. The rest come from reading the code.

## Ruling: where the 12.4 lines are spoken from

Not sound as built. Speak from the room events. Chat system lines are for the
screen only and are never spoken. Reasons:

- A room can have chat off (types.ts line 124). The speech for pause, resume and
  room closed would then depend on the server still sending chat events.
- Spec 11.2 makes every pick a chat system line ("Pick 18: Team 7 drafted Ashton
  Jeanty."). This code speaks every line with no name. See finding 1.
- An owner's pick is spoken outside the pick rules. See finding 2.
- The turn line and its cause arrive as two events, so they cannot be ordered or
  merged.

Normal, timer and computer pick lines already come from pick events. Keep that.
To do the rest, add to lib/mock-draft/types.ts, before the server functions that
send events are written:

- actorName (string or null) on pick, pick_changed, pick_removed, state and
  seat. When it is null, say "The room owner".
- action on pick_removed ("remove", "undo" or "rewind").
- The new owner's seat on state, for "{Jo} is now the room owner."

Then build each 12.4 line in linesForEvent and return [] for a chat event whose
name is null.

## High

1. lib/mock-draft/announce-lines.ts 274 to 280. Every nameless chat line is
   spoken, whatever the settings.
   Failure: the server writes the pick lines spec 11.2 asks for. Each pick is
   heard twice ("Pick 18, Team 7: Ashton Jeanty, running back." then "Pick 18:
   Team 7 drafted Ashton Jeanty."). With "Read picks aloud" off, every pick is
   still read.
   Fix: the ruling above.

2. announce-lines.ts 207, with the chat path. An owner's pick is a "notice", so
   it ignores the picks setting, is never summed up and is never cleared by a
   turn message. Spec 13.1 says the pick a turn message names gets no other line.
   Failure: "When time runs out" is Wait and the owner picks for Team 4. The
   owner hears "Team 5 is on the clock... Last pick: X, to Team 4." and also
   "Michael picked X for Team 4."
   Fix: build it from the pick event as kind "pick", with the 12.4 wording. Drop
   it when a turn line is made. Let it follow the picks setting.

3. lib/mock-draft/announce-queue.ts 101 to 104. A turn line does not replace a
   turn line still waiting, and assertive lines are paced one after another.
   Reproduced: an owner picking for empty teams every 2.5 seconds made the last
   of 8 picks at 17.7 seconds. "Team 5 is on the clock" was spoken at 20.7
   seconds and the current team (Team 9) at 47.9 seconds. The owner drafts
   against stale information.
   The same happens to clock warnings: "10 seconds left." can wait behind other
   lines and be heard after the pick is made.
   Fix: a new turn line removes waiting turn lines and waiting clock warnings.
   Give warnings a kind "clock". A pick event also removes waiting clock
   warnings. Keep "Time ran out" and room closed.

4. announce-queue.ts 90 to 93 and 70 to 71. A line written to a dialog's outlet
   is lost if that dialog closes in the same update or just after.
   Reproduced: assertive("Time ran out. X was drafted for you.") and closing the
   dialog in one update. The words never appeared in any region.
   Failure in use: the Draft confirm is open, the clock runs out, and the pick
   event both closes the dialog (spec 13.5) and speaks. The member never learns
   who was drafted. "You are on the clock" is lost the same way when Escape is
   pressed at that moment.
   Fix: keep the last line per channel with its outlet and time. If that outlet
   is removed within about 1 second of the write, put the line back at the front
   and pump. This bends "a spoken message is never sent again" (spec 13.1), but a
   line removed that fast was not heard. Add a test.

5. announce-lines.ts 290. There is no line for a state read (plan 7.3): polling
   when the channel cannot be joined, a version gap, a reconnect or a tab waking.
   Only single events make lines.
   Failure: the member's channel drops, picks 15 to 18 happen, the browser reads
   state again and the member is on the clock. Nothing is said, although "Your
   turn" is "always". In the polling fallback the whole draft is silent.
   Fix: add linesForSnapshot(before, after) to this file. It gives a changed
   status, then the turn message if the current pick changed, otherwise one
   summed pick line. Say it in the shell brief (MD-T052).

## Medium

6. announce-queue.ts 80 to 83, room-announcer.tsx 73 to 82. The two channels do
   not know about each other. One say() can fill both regions in one update, and
   the polite nodes come first in the page. Assertive speech commonly interrupts
   or clears polite speech.
   Failure: with 3RR on, team 12 makes pick 24 and is up at pick 25. "Round 3,
   third round reversal..." and "You are on the clock" land together, so the 3RR
   line is likely cut off. "The draft is on again." with a turn message is the
   same.
   Fix: do not pump polite until the assertive line's time has passed. An
   assertive line still goes at once.
   Not checked with a real screen reader. Add it to the browser pass.

7. announce-lines.ts 231 to 233 and 153. Picks back to back (the turn of a
   snake) with "Read picks aloud" off: "You drafted X" is dropped because a turn
   line exists, and the turn line leaves out "Last pick" because picks are off.
   Failure: seat 10 drafts at pick 10 and hears only "You are on the clock. Pick
   11. 1 minute." There is no word that the pick went through.
   Fix: when the pick is the reader's own, always include "Last pick", or keep
   the "You drafted X." line.

8. announce-lines.ts 302 to 305. Any change of the reader's seat to a computer
   team says "The room owner opened your team."
   Failure: a member presses "Leave team" in the lobby (spec section 4) and is
   told the owner removed them.
   Fix: say it only when the room is not in the lobby and the actor is not the
   reader. With the ruling, use actorName or an action on the seat event.

9. announce-queue.ts 104. Chat, pick and notice lines share one first in, first
   out polite queue, paced at 60 ms per character. A 280 character message holds
   it for 17.5 seconds.
   Failure: five long messages arrive. "You pick next.", "Saved." and the reason
   a button is unavailable wait over a minute. Turning chat off does not stop the
   messages already waiting.
   Fix: put notices ahead of picks and picks ahead of chat, keeping order inside
   each kind and clearing no chat. Drop waiting lines of a kind when the reader
   turns that kind off.

10. announce-lines.ts 320 to 342. "Once per pick" is not enforced. The function
    only sees a crossing between two readings.
    Failure: "30 seconds left." is spoken, then a state read corrects the clock
    offset and the time goes from 29.8 back to 30.3. It is spoken again. Pausing
    and resuming near the mark can do the same.
    Fix: take pickNo and set once to "clock-{pickNo}-{seconds}". Accept that
    "Restart this pick's clock" does not warn again, or add a restart count to
    the key. Test a clock that jumps back, and pause then resume at 30 seconds.

11. components/slide-up-dialog.tsx 158 to 167 (the builder's first open point).
    Reproduced: with focus on the body, one Escape closed the dialog and the
    confirm.
    Failure: the member clicks plain text in the Draft confirm, presses Escape,
    and loses the player card as well.
    Fix: when the active element is not inside any aria-modal element, compare
    with the page instead. If the last [aria-modal="true"] in document order is
    not this dialog's own shell, return. Portals are added in opening order, so
    the last is the top. Make the same change in bottom-sheet.tsx. Add a test.

12. components/confirm-dialog.tsx 60 and 89 (the builder's second open point).
    Reproduced: a dialog and a confirm over it removed together leave the body at
    overflow "hidden", whether the confirm is a sibling or is drawn inside the
    dialog's children. The builder's advice to nest it does not help. Closing the
    dialog with open={false} while removing the confirm is fine in both layouts.
    Failure: the room is closed or the member goes to the results page with the
    card and its confirm open. The next page cannot scroll until a reload. This
    is new behavior for ConfirmDialog, which used to clear the value.
    bookmarks-launcher.tsx nests a confirm in a SlideUpDialog too.
    Fix: one small shared module that counts locks. The first lock saves the
    value, the last release restores it. Use it in confirm-dialog, slide-up-dialog
    and bottom-sheet. Test both layouts.

13. components/toast.tsx 170. A fourth toast evicts the oldest even while the
    reader's focus is on it, and moves focus to the next Dismiss. Plan 13.2 says
    a focused toast stays, and spec 0.7 says focus never moves because of another
    person's action.
    Failure: focus is on "Dismiss message from Jo" and three more lines arrive.
    Focus jumps to Kim's Dismiss, and Enter dismisses the wrong message.
    Fix: evict the oldest toast that is not focused or hovered.

14. components/mock-draft/chat/use-chat-toasts.ts 46 to 56. The chat list is
    looked up only when view changes. The Chat and Log tabs (spec 11.1) swap the
    list without a view change, and the list may be drawn only after history
    loads.
    Failure: the reader opens Log, goes back to Chat, and every new line still
    shows a toast and counts as unread over the open chat.
    Fix: take the list element from a callback ref held in state, and depend on
    the element. Otherwise add ready and the open tab to the dependencies.

15. components/mock-draft/announce-settings-dialog.tsx 71 to 74. A rejected
    onChange is not caught, so nothing is announced.
    Failure: the connection drops, fetch throws, and the member hears neither
    "Saved." nor the failure line.
    Also, next is built from the settings prop. If the caller waits for the
    server before updating it, two quick changes lose the first one.
    Fix: catch and say the failure line. State in the prop comment that the caller
    must update settings at once and put them back on failure.

## Low

16. announce-lines.ts 237. The 3RR line depends only on payload.pickNo. If the
    owner removes pick 24 during round 4 and it is filled again, "Round 3, third
    round reversal" is spoken in round 4.
    Fix: also require nextPickNo === teams * 2 + 1.

17. announce-lines.ts 204. A name ending in a period gives two: "You drafted
    Marvin Harrison Jr.. You pick again in 8 picks."
    Fix: leave out the added period when the name ends with one.

18. announce-lines.ts 278. The channel is chosen by matching the end of an
    English sentence. A change of wording silently makes room closed polite.
    Fix: goes away with the ruling (status "closed" on a state event).

19. announce-lines.ts 282 to 285. A watcher's own message is recognized only by
    id. The live event can arrive before the send request returns the id.
    Failure: a watcher sends "hi" and hears it read back.
    Fix: let the browser make the message id and send it with the request.

20. components/mock-draft/read-the-room.tsx 19 to 28. Key repeat is not ignored.
    Failure: holding Shift and R rewrites the region many times a second, and a
    screen reader may start the summary over and over.
    Fix: return when e.repeat is true.

21. read-the-room.tsx 24. Radios and checkboxes count as text fields, so the
    shortcut does nothing right after the member turns it on in the settings
    dialog.
    Fix: skip only inputs that take typing.

22. lib/mock-draft/room-summary-text.ts 55. When the room has a timer and the
    time left is unknown, nothing is said about time.
    Fix: "The time left is not known."

23. toast.tsx 186 to 189. beforeRef is kept when focus enters from the body and
    after the stack empties.
    Failure: a later Dismiss sends focus to a control used minutes earlier.
    Fix: set it to null in both cases.

24. Missing tests: a burst of 16 picks followed by a turn line, two lines in one
    update on both channels, seat left in the lobby, a pick filled again after a
    removal, eviction of a focused toast, and the list element changing under
    use-chat-toasts.

## Checks

- npx tsc --noEmit -p .: clean.
- npx eslint on the reviewed files: clean.
- vitest, their tests and the tests of existing users of both dialogs: 100
  files, 714 passed.
- Not checked: a browser or a real screen reader.
