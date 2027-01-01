# MD-T053 and MD-T058 review

Read only: code, spec, plan, migrations 0468 and 0471. Nothing was run in a
browser or with a screen reader, and the database was not queried.

Checks: tsc clean, eslint clean, vitest 10 files and 58 tests pass.

Paths are under components/mock-draft/. "Shell" means MD-T052.

## High

### H1. The clock settings cannot be set reliably from the keyboard

owner/owner-controls.tsx 193-208, 223-233, 249-263.

- Wrong: both selects and the tiles send a request on every change. They are
  controlled by the saved `settings`, and a change made while a request runs is
  dropped by `if (!busy)`.
- Failure: on Windows, arrow keys on a closed select fire a change per press.
  From "1 minute" the owner presses Down three times for "5 minutes". The first
  press sends 90 seconds and the select snaps back to 1 minute. The next presses
  are dropped or start from the wrong place. The screen reader has already read
  a value that is not set, and everyone hears "set the clock to 90 seconds".
- Fix: hold `draft: LiveSettings` in local state, filled from `settings` when
  the block appears and after a save. The controls edit only `draft`. Add one
  button "Save clock settings" that calls `onChangeSettings` once with only the
  changed keys and reads "Saving" while `busy === "settings"`. With nothing
  changed it is aria-disabled and says "Nothing has changed." Add a test with
  two changes in a row and one save.

## Medium

### M1. "Out of time" turns into "No timer" a moment after it appears

room/clock-band.tsx 56 and 98-103.

- Wrong: the out of time state needs `msLeft === 0`. With Wait on, the engine's
  `expire_clock` (0468 lines 1033-1041) then sets the deadline to null and sends
  a state event, so `msLeft` becomes null.
- Failure: Jo's minute ends. The band says "Jo is out of time", 0:00, then goes
  back to "Team 7 is on the clock", "No timer". The room has a timer and the
  time is gone. Pausing then also shows "No timer".
- Fix: compute `ranOut = !cpuAutopick && onClock?.kind === "member" &&
  pickTimerSeconds !== null && (msLeft === null || msLeft === 0)`. Use it for
  the live message, and show "0:00" when it is true, live or paused. The engine
  gives a member no null deadline in any other case with a timer set. Tests:
  member, timer 60, Wait, null deadline, live and paused.

### M2. The seat confirm can change person, or lose the name, while open

owner/owner-controls.tsx 135-137, 160-161, 392-421.

- Wrong: the confirm stores only a seat and reads the name live.
- Failure A: "Open Jo's seat?" is open and Jo leaves. The title becomes "Open
  's seat?".
- Failure B: Sam then takes the seat. Confirm now acts on Sam, and the change
  of title is not announced.
- Fix: store `memberName` in the confirm state and draw the words from it. When
  the seat's current `memberName` differs, close the confirm and politely say
  "That team changed. Nothing was done." Check again inside `onConfirm`.

### M3. Fix a pick can move to a different pick by itself

owner/fix-pick-dialog.tsx 54-63, and the shell.

- Wrong: with no `initialPickNo`, `chosen` stays null and means "the newest pick
  now". A chosen pick that is gone also falls back to the newest. The dialog
  says "The draft pauses while you fix a pick.", but the engine pauses only when
  a fix is saved, and nothing here or in the shell notes pauses on opening.
- Failure: the owner hears "Ashton Jeanty goes back to the list." The computer
  makes pick 19. "Change the player", which has no confirm, now acts on pick 19.
  In the rewind confirm, "This removes 5 picks" also grows unannounced.
- Fix: on open set `chosen` to `initialPickNo ?? newest pickNo`, and keep it.
  If that pick goes, draw no actions until the owner picks again and say "That
  pick was removed. Choose another." Add to the shell contract: when live, send
  Pause and wait for it before opening this dialog, then read the picks.

### M4. Undo names one pick and can remove another

owner/owner-controls.tsx 50-51, 64, 299-306.

- Wrong: `onUndoLast` gives no pick number, and the prop is described as "the
  newest made pick". Migration 0471 undoes the pick committed last, which is not
  always the highest number, and accepts the pick number the screen named so it
  can refuse with `pick_moved`.
- Failure: the owner hears "Ashton Jeanty goes back to the list." A computer
  pick lands before the press, and that newer pick is removed. There is no
  confirm to catch it.
- Fix: replace `lastPickName` with `lastPick: { pickNo, name } | null` and call
  `onUndoLast(lastPick.pickNo)`. The route must pass it as `p_pick_no`. The
  state read should give the last made pick number, since `RoomPick` has no
  `created_at` and a changed pick gets a new `seq`. In the shell, on
  `pick_moved` say "Another pick was just made. Nothing was removed."

### M5. Three owner actions succeed in silence

owner/owner-controls.tsx 180-186, 210-265.

- Wrong: a clock restart, a change of "When time runs out" and a change of
  "Computer speed" send a state event with no status change. `stateLines`
  (lib/mock-draft/announce-lines.ts 364-375) speaks only a timer change, and the
  builder's shell notes do not mention it.
- Failure: the owner presses "Restart this pick's clock", hears "Saving" at
  most, then nothing.
- Fix: put it in the shell contract. On success, politely say "The clock was
  restarted." for restart, and "Saved." for a settings save that did not change
  the timer (a timer change already has its own event line).

### M6. "You missed two picks" can be said when it is not true

room/autopick-notice.tsx 9-10, 18-22, and the shell.

- Wrong: `announce` defaults to true, and the contract turns it off only when
  the reader arrived on autopick. The owner can also switch autopick on.
- Failure: the owner turns on autopick for Jo, who has missed nothing. Jo hears
  "Michael turned on autopick for you." and "You missed two picks. The computer
  is picking for you."
- Fix: make `announce` required. The shell passes true only for a live seat
  event with action "auto" and autopick true, on the reader's own seat. Correct
  the prop comment and add that case to the shell notes.

### M7. "Take back control" drops focus and says nothing

room/autopick-notice.tsx 29-37, and the shell.

- Wrong: success removes the notice with the focused button in it.
  `linesForEvent` says nothing for seat action "auto".
- Failure: the owner of this site presses it, focus falls to the page body, and
  no words confirm it.
- Fix: shell contract. After success, focus the h3 "Available players" in an
  effect and politely say "You are picking again." If a Draft or Queue press
  took control back, leave focus alone.

### M8. Phones have no way to change view until MD-T060 is built

room/view-links.tsx 51-52. Ruling:

- `hidden lg:block` matches spec 5.3 and 17 and is right for the finished room.
  By itself it breaks the CLAUDE.md mobile rule. Below 1024 px, including a
  desktop at 200 percent zoom, Board, Teams and Chat have no control. Only
  typing `?view=` reaches them.
- MD-T052 must not be released, and the feature switch must stay off, before
  MD-T060 is in. If the shell has to be used on a phone sooner, take `hidden
  lg:block` off and add `flex-wrap` to the list until the bar exists.
- MD-T060 must: show all four views below lg as real links, reusing
  `ROOM_VIEWS`, `roomViewHref` and `parseRoomViewParam`, with `aria-current`,
  the "Showing Board." line, modified clicks left alone and the unread count in
  words; be the only bar on screen; and never leave both the site bar and the
  room bar absent.
- MD-T060 needs a test that every entry of `ROOM_VIEWS` has a link in the bar.

### M9. A double press on a confirm runs the action twice

owner/fix-pick-dialog.tsx 160-163; owner/owner-controls.tsx 415-420.

- Wrong: `ConfirmDialog` waits 180 ms before it calls back and does not block a
  second press, so both timeouts run the same `onConfirm`.
- Failure: a quick double Enter on "Remove pick" sends two removals. The first
  works and the second is refused as not made, so the owner hears "That did not
  work. Nothing changed." after it did work.
- Fix: guard each `onConfirm` with a ref that is set on the first call and
  cleared when a new confirm opens. Test two clicks inside 180 ms.

## Low

### L1. The time bar is wrong for computer picks

room/clock-band.tsx 102, 105-108. The share always divides by the room timer.
A computer team, or a member on autopick, gets the computer speed instead
(`mock_draft_int_clock_ms`). At 3 seconds with a 1 minute timer the bar starts at
5 percent, and with no timer there is no bar. An autopick member at Instant also
shows "0:00" where a computer team shows "Picking".
Fix: replace `cpuInstant` with `cpuPickSpeedSeconds`, add `autopick` to
`OnClockTeam`, and use that speed as the full time and for "Picking" when
`cpuAutopick && (kind === "computer" || autopick)`.

### L2. The band can say the draft is finished when it is not

room/clock-band.tsx 46. A null `onClock` or `pickNo` while live or paused gives
"The draft is finished", beside a running clock.
Fix: use the finished words only for `status === "complete"`. Otherwise say
"Waiting for the next pick" with an empty line under it.

### L3. The clock trusts the caller to clear stale times

room/clock-band.tsx 98; room/use-countdown.ts 34-37. A paused room with a
deadline still set keeps counting (the "Paused because nobody was here" test has
exactly that input), and a live room with an old `pausedRemainingMs` freezes. A
bad date gives "NaN:NaN".
Fix: call the hook with `deadlineAt: status === "live" ? deadlineAt : null` and
`pausedRemainingMs: status === "paused" ? pausedRemainingMs : null`. In the hook
treat a non-finite `Date.parse` as null.

### L4. The reader's own time out names them in the third person

room/clock-band.tsx 56-58. On the reader's turn it reads "Sam is out of time"
and the words "You are on the clock" are gone.
Fix: when `onClock.isMe`, "You are out of time" and "The draft waits for your
pick." This departs from the 5.2 table, so the lead should add the row.

### L5. Restart is refused while paused, but the engine allows it

owner/owner-controls.tsx 156. `reset_clock` accepts live and paused (0468 line
999) and spec 12.1 sets no limit.
Fix: drop the paused reason and keep "This room has no timer."

### L6. The autopick switch never shows that it is saving

owner/owner-controls.tsx 336-344. The `autopick:{seat}` busy key is never read,
so the switch gives no sign of a running request, against spec 0.3.
Fix: while that key is busy, the visible word reads "Saving" in place of
"Autopick", and a press politely says "Saving."

### L7. A badge goes missing

owner/owner-controls.tsx 326-331. When the team name equals the member's name,
`MemberName` is skipped and the badge with it.
Fix: in that case draw `MemberName` in place of the plain team name.

### L8. Take a team can lose focus when the count does not change

room/take-team-dialog.tsx 39-41. If one team is taken and another opens in the
same update, `count` is the same and the effect does not run.
Fix: depend on `teams.map((team) => team.seat).join(",")`.

### L9. Focus targets the shell will need are missing

room/clock-band.tsx 143. Spec 13.5 sends focus to "See results" when the draft
finishes, but the link has no id or ref. Taking a team also removes its opener,
"Take a team", so focus falls to the body when the dialog closes.
Fix: export `SEE_RESULTS_LINK_ID` and set it on the link. Shell contract: after
a take, focus the h2 of the open view.

### L10. A finished draft must close the owner parts

owner/owner-controls.tsx 48, owner/fix-pick-dialog.tsx, owner/acting-banner.tsx.
The header drops its owner buttons when complete, but a dialog or banner already
open has no complete state, and plan 21.3 item 2 makes a finished draft final.
Fix: shell contract. On complete or closed, close all three first, then apply
13.5. Test it in the shell.

### L11. Wording

owner/fix-pick-dialog.tsx 89: "Removes this pick and the 1 after it."
Fix: with one later pick, "Removes this pick and the one after it."
Same file 155: the remove confirm leaves out what happens next.
Fix: "{name} goes back to the list. {Team 7} picks again."

### L12. Test gaps

- Owner controls and Fix a pick: no test for Escape closing only the top dialog,
  focus returning to the opener, or first focus on Cancel in a confirm.
- Owner controls: no test that focus goes to the h2 when a focused control
  leaves (settings on Resume, a team row when a member leaves).
- Take a team: no test for `busySeat` or for a focused row that leaves.
- Clock band: no test for paused with no timer, `serverOffsetMs`, or a deadline
  that is extended after it reached zero.

Fix: add these with the fixes above.
