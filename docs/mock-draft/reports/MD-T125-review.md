# MD-T125 review: live room visuals and faults

Read from code and tests only. Nothing was looked at in a browser, no code was edited,
no room was made and nothing was written to the database. Points marked "worked out"
come from arithmetic on class sizes and need a look on a screen. Two build agents were
editing room-shell, available-table and draft-view during this review, so line numbers
there may have moved by a few. Go by the names.

## High

H1. A finished room that is opened again says "0 steals, 0 reaches."
- Where: components/mock-draft/room/room-shell.tsx lines 142, 143 and 454.
  components/mock-draft/board/board-view.tsx lines 103 and 130.
- Wrong: with no player list, `judged` is the empty map, `marksOf` makes an empty map of
  it, and BoardView draws the count and the switch for any map it is given. The player
  list is read only while a room is live or paused, and is deleted once grades are stored.
- Case: reload /mock-draft/CODE?view=board after the draft. The board says there were no
  steals while the results page lists them. The same false line shows in a live room while
  the list is loading or after it failed ("0 steals, 0 reaches so far.").
- Fix: pass `marks={adp === null ? undefined : marks}` to BoardView and LogPanel. That
  hides the count and the switch. Add a test for a finished room with no pool. If marks
  are wanted there, hand the room the stored steals and set `marksStored`, as results does.

## Medium

M1. Focus is lost from the steal panel when it closes for the reader's turn.
- Where: components/mock-draft/room/pick-moment.tsx lines 103 to 107 and 122.
- Wrong: when `gone` or `overTurn` is true the component returns null in that same render.
  By the time the effect calls `close()` the panel is out of the page, `panelRef` is null
  and `inside` is false, so neither `cameFrom` nor `onFocusLost` is used.
- Case: focus is on Close, the other teams pick, and the reader goes on the clock. Focus
  drops to the page body, then use-focus-rescue.ts puts it on the view heading, not on the
  control the reader came from. The same happens on an undo.
- Fix: keep the panel in that render and close it in `useLayoutEffect`. `close()` then runs
  while the panel is still there, and the state change is applied before paint. Add a test
  with focus on Close and `myTurn` turning true. The test there now never focuses Close.

M2. The reader's own "Drafted" strip can lie over their next turn.
- Where: pick-moment.tsx lines 98 and 104.
- Wrong: the short 2.5 second time is chosen only if the reader is already on the clock as
  the pick lands. `overTurn` leaves the reader's own strip alone. The strip is solid, full
  width on a phone, and covers the top of the list and its Draft button.
- Case: pick 1.11 of 12 with Instant computers. The turn is back in under a second and the
  strip stays for up to 3 more. At a back to back turn it covers the list for 2.5 seconds.
  Presses pass through it, so a press can land on a button nobody can see.
- Fix: treat `myTurn` the same for every kind: close at once if the turn starts after the
  strip, and with the next pick already the reader's, show it for 1 second at most, or put
  only the "Drafted" stamp in the band. The brief says it never covers the Draft button.

M3. Another person's steal is shown and never said.
- Where: pick-moment.tsx line 131 (aria-hidden) and lib/mock-draft/announce-lines.ts
  `madePickLine`.
- Wrong: the file says the room's own line says the same thing. It does for the reader's
  own pick only. For someone else the strip has "Steal" and "Ranked 44th, taken 121st."
  and the spoken line has neither. The owner uses a screen reader.
- Fix: in `madePickLine`, for a steal by a person, add the one word " Steal." to the same
  line when `room.adp` is there. No second line and no new live region. Then correct the
  comment.

M4. The steal words and "Your starting lineup is full." are missing from a state read.
- Where: announce-lines.ts `turnNow` (line 276) and `linesForSnapshot` (line 654).
- Wrong: `turnNow` calls `turnLine` with no `justMade`, and `snapshotPickLines` leaves out
  the own pick line when the turn line names it. The builder listed this as a limit, and it
  is a small fix.
- Case: live updates are down, the reader makes a steal at a snake turn, the panel facts
  are on no line.
- Fix: let `turnNow` take a pick, and in `linesForSnapshot` pass the last made pick when it
  is new since `before` and on the reader's team.

M5. ADP is not in the list on a phone.
- Where: components/mock-draft/draft/available-table.tsx lines 419 to 423.
- It is in the player card and, for one player only, in the spotlight, so it is not a hard
  break of the mobile rule. But F13 calls value and ADP the two numbers a pick is judged
  on, and comparing ten players takes ten cards.
- Fix: put `AdpWords` under the Value figure in the phone row (the `lead` cell), as the
  desktop Value cell has it, and drop the "hidden sm:inline" copy. No new line is needed.

M6. Phone rows at 360 px: four columns are about 41 px each (worked out).
- Where: available-table.tsx line 318 and `StatCells` in player-parts.tsx.
- Sum: 328 px of page, less 44 for Order, 84 for the buttons and 12 of padding is 188 px.
  Three 8 px gaps leave 41 px a column. "9,876" in 14 px Martian Mono is wider than that,
  so the value runs into the finish. "beat rate" and "No market value" wrap.
- Fix: give the figures the row's full width on a phone (a second table row, or the buttons
  on line 1 only), or two columns of two under 400 px. Stacked Draft and Queue (the F22
  departure) is fine by itself. Both stay 44 px tall.

M7. The next picks are cut off on a phone (worked out).
- Where: components/mock-draft/room/clock-band.tsx line 201, draft-path.tsx.
- Eight squares need 220 px. The path sits in the message column beside the digits, which
  leaves about 160 to 190 px at 360, and `overflow-hidden` cuts the rest: 5 or 6 whole
  squares and part of one.
- Fix: draw `props.path` in its own grid row with `col-span-2`, under the message and the
  digits. That also stops the digits from squeezing it on a desktop.

M8. F48, Start in the confirm box. Two faults found by reading, neither reproduced.
- Most likely cause of "closed with no start and no message": a press that reached a
  cancel control. components/confirm-dialog.tsx draws the full screen "Dismiss dialog"
  button from the first frame, while the box slides up for 200 ms (under 640 px it starts
  a full height below). A double press on "Start the draft", or a press on Start before the
  box has settled, lands on that backdrop. Also the box opens with focus on Wait
  (`focusCancel`), so a second Enter closes it. All of these cancel in silence, which
  matches the report. A reload of the lobby by the dev server would look the same.
- Ruled out: no disabled state on Start, the focus trap only handles Tab, and `starting`
  is always cleared. Every refusal from the server comes back with words.
- A real second fault: `ConfirmDialog.close` runs its callback for every press, and the
  lobby's start has no guard. The other lobby confirms use `answered` for this. Two presses
  on Start within 180 ms run `start()` twice from the same render, where `starting` is
  still false. Two requests go out, the second is refused with "The draft is already
  starting.", and that failure is shown and spoken while the first one works.
- Fix, all four: (1) in ConfirmDialog keep a ref so only the first answer counts; (2)
  ignore the backdrop until the entrance is over; (3) guard `start()` with a ref, set at
  once; (4) when the start box is cancelled say "The draft has not started." through the
  announcer. ConfirmDialog is shared, so run its other users' tests. Keep the ten tries.

M9. Every room event draws the whole list again.
- Where: room-shell.tsx line 699, draft/draft-view.tsx, draft/available-table.tsx.
- The shell takes the whole `state`, so a chat line, a heartbeat change or a seat change
  redraws DraftView and each list row (photo, flag, bars, line). On Board and Teams the
  hidden DraftView is redrawn too, and a pick there sorts the pool once for it and once for
  the tray. The spec asks for memo rows with plain props. The clock itself is fine: a tick
  redraws ClockBand alone.
- Fix: move a row into a memo component with plain props and stable handlers, and wrap
  DraftView's list in memo on `picks`, `entries`, `queue` and `turn`. Do this with the
  feature builders, who are adding labels to these same rows. It matters more after that.

## Low

L1. The clock bar fills up slowly as a pick starts. clock-band.tsx line 238: the one second
transition also runs from empty to full, so each new pick shows a bar that grows first.
Fix: `key={pickNo}` on the inner bar.

L2. The season chart says the same sentence twice. visuals/beat-line.tsx, `BeatChart`: the
paragraph and the `role="img"` name are both "2026: beat his projection in 9 of 17 games."
Fix: give the picture what only the picture shows: "Week by week line. Best was week 6,
14.2 over. Worst was week 11, 9.8 under."

L3. "You got him 121st" is a count of players without rookie picks, kickers and defenses,
beside a strip that says "Pick 10.10". lib/mock-draft/pick-moment.ts `stealFacts` and
`rankWords`. In a room with rookie picks the two do not match and nothing says why. Fix:
"Ranked 44th. 120 ranked players went before him." or "the 121st player taken".

L4. An autopick steal shows a "Steal" tag on the strip and is not said. pick-moment.tsx line
145 uses the title, the spoken line uses `choseIt`. Fix: show the tag only with `choseIt`.

L5. The name on the strip is cut with dots on a phone. pick-moment.tsx line 141, `truncate`
in about 140 px (worked out). Fix: `break-words` and two lines.

L6. The last ten seconds only change color on screen, beside digits that were there
already. The digits are text, so nothing is by color alone. Game Plan would do more: raise
the digits one size, or a flare edge on the band, with no extra motion.

L7. `SlideUpDialog` with `title` and `showClose={false}` draws no heading, but still points
`aria-labelledby` at it and leaves out the hidden label. No caller does this today. Fix:
draw the title row when there is a title, or keep the hidden label in that case.

L8. The run strip stands on a row of its own under the list heading, not in the heading row
as P11 says. draft/draft-view.tsx line 284. It adds about 40 px before the first player,
which F19 was meant to win back. Fix: put it in the heading row from `sm` up.

## Answers the lead asked for

- One steal rule: live marks, panel, speech and stored steals all go through judgePicks
  with the pool's ADP, and results stores with the same inputs. H1 is the one place they
  disagree.
- Several steals at once: one moment at a time, the newest wins, computers never get a
  strip, and speech stays one line for each pick under the queue's summing. No pile-up.
- Other teams' steals are not annoying: people only, about one pick in ten, a strip for
  four seconds, never on the reader's turn, and there is a switch.
- Reduced motion: strip, panel, stamps and marks are there and still. Bars, flash and the
  start screen are not drawn.
- F1 to F4, tray: never opens by itself. One 56 px row below 1280 px, a column beside the
  board from there up, under half the height when open.
- Muted Draft buttons (ss-btn-waiting) and the queue's always drawn Draft button hold.
- lib/projection-week.ts: same conditions in the same order as the old loop. The accuracy
  figures do not change.
- The title prop changes nothing for a dialog that does not pass it. The layer and scroll
  lock changes in the same files are from an earlier task.
- No hex, rgb, gradient or rounded class in the new components. No library was added.
- Changed tests: these files were never committed, so there is no older version to
  compare. Read against the spec, the clock band, tray and board tests check the new words
  and sizes. The gaps are the two missing cases in H1 and M1.

## Checks

- npm run typecheck: no errors.
- eslint on components/mock-draft, lib/mock-draft, lib/projection-week.ts,
  lib/calculate-projection-accuracy.ts and the two shared dialogs: clean.
- vitest on components/mock-draft, app/mock-draft, lib/mock-draft, lib/projections, the
  projection week and accuracy tests, and the guard and naming tests: 159 files, 2,610
  tests, all pass. No failures to put down to the two running agents. They began writing
  new files as these checks ran, so this is the state just before most of their work.

## Not checked

Real sizes on a phone, both editions on screen, real screen reader output, the cost of a
redraw in milliseconds, and the value drop count on a real pool (3 to 6 for each position).
