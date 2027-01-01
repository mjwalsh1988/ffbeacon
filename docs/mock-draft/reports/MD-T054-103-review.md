# MD-T054 and MD-T103 review

Findings only. Paths are under components/mock-draft/ unless they start with
another folder. Found by reading the code. Nothing was run in a browser.

Checks run: npx tsc --noEmit -p . clean. npx eslint on the listed files clean.
npx vitest run on the 7 test files: 38 tests pass.

## High

H1. A refused pick can drop focus to the page body.
- draft/draft-view.tsx 79 to 84 and 137, use-row-focus-keeper.ts 56.
- `send` sets `ownKey` before the server answers. If the pick event that takes
  the player arrives first, the row goes while `isOwnRemoval` is true, so the
  keeper does nothing. `onDraft` then resolves false and only clears `ownKey`.
- Failure: the reader drafts a player as the clock runs out. The event removes
  the row, the refusal is spoken, and focus is on the body with the next pick
  running.
- Fix: in the false branch, after clearing `ownKey`, focus `availableRef` from an
  effect when `document.activeElement` is the body. Leave focus alone when it is
  still on the Draft button. Wrap the await in try and catch and treat a rejected
  promise as false: today it is an unhandled rejection and `ownKey` stays set.
  Clear `ownKey` too once a successful pick has moved focus, so a player put back
  on the list later is not still treated as the reader's own removal.
- Tests: `onDraft` false with the row gone, false with the row there, rejected.

H2. The confirm step can say the opposite of what happened.
- draft/draft-view.tsx 94 to 106. `gone` is checked before `late`, and nothing
  looks at who got the player.
- Failure: the reader has the confirm step open on their top queued player and
  time runs out. The timer drafts that same player for them. The room says "Time
  ran out. X was drafted for you." and this view adds "X was just taken. Pick
  someone else." It is false, and it is a second result for one pick.
- The late line is also wrong when the turn ended another way. If the owner
  picked for the reader, opened their team or ended the picking mode, no time ran
  out.
- Fix: decide in this order.
  1. The latest pick is in `mySeat`, or `turn.kind` is watching or finished:
     close and say nothing. The shell already speaks it.
  2. `turn.kind` is paused: the paused line.
  3. The turn ended (`late`): `turnText(turn)`, "You can draft on your turn. Team 7
     is picking now."
  4. `gone` while the reader can still pick: "X was just taken. Pick someone else."
  Keep the focus check for every case. "Your time ran out before that pick
  arrived." then comes only from the server's refusal.
- Tests: timer drafts the same player for me, timer drafts another, owner picks
  for me, paused.

H3. The Best available buttons change player under the reader's focus.
- draft/draft-view.tsx 158 to 172, draft/spotlight-card.tsx. The card has no
  `key` and its buttons have no `rowId`, so React keeps the same button and only
  swaps the name.
- Failure: the reader waits on "Draft Lamar Jackson". He is drafted, the same
  focused button becomes "Draft Jalen Hurts" with no speech from the button, the
  turn starts, and Enter drafts Hurts at once when "Ask before I draft" is off.
  Queue has the same problem. The confirm step names the player, but only when it
  is on.
- Fix: give `SpotlightCard` `key={first.key}` inside a stable wrapper `div`, pass
  `rowId={first.key}` to its name button, injury flag, Draft and Queue, and run
  `useRowFocusKeeper` on the wrapper with `ids: first ? [first.key] : []`,
  `fallbackRef: availableRef`, the same `isOwnRemoval` and the same "was just
  drafted" rule. Focus then lands on a new button, which the screen reader reads.
- Test: the best player is taken while his card's Draft button has focus.

H4. Closing a player card after he was drafted loses focus.
- card-host.tsx 32 to 46, use-row-focus-keeper.ts 33 to 41.
- Opening a card moves focus into the dialog, so `last.current` becomes null. If
  the row goes while the card is open, the dialog gives focus back to a button
  that is no longer in the page (components/slide-up-dialog.tsx 187), and focus
  falls to the body.
- Failure: the reader opens a card from row 4 and reads it for 20 seconds. Someone
  drafts him. Close puts the reader at the top of the page.
- Fix: in the keeper, when `focusin` lands inside `[aria-modal="true"]`, keep the
  held row in a second ref instead of clearing it. Keep its place up to date, and
  mark it lost if the row goes. When no dialog is open and the body has focus,
  run the normal move (same control, last row, fallback). Do it in `useEffect`,
  after the dialog's cleanup (spec 0.7). `CardHostProvider` can expose a "closed"
  count for the keeper to depend on. This covers the list, queue and tray at once.
- Test: open a card, take the row, close, expect the row now at that place.

H5. A failed order change is announced as done, and its error is hidden.
- draft/order-control.tsx 20, 83 to 87 and 264.
- `onChoose` returns nothing, so "Your list is in Sleeper ADP order." is spoken
  before the save. In list and tray mode `choose` also closes the panel, and the
  error line is inside that `hidden` panel. Nobody sees it and it is not spoken.
- Fix: let `onChoose` return `void | boolean | Promise<boolean | void>`, as
  `PlanSelect` does. Speak the success line only when it is not false. On false or
  a rejection, speak "Your list order did not change. Try again." Move the error
  `p` out of the panel to just after it, so it shows while the panel is closed.
- Tests: false in list mode, with the line visible and no success line.

## Medium

M1. A confirm pressed just before the step is closed still sends the pick.
- draft/draft-view.tsx 262 to 265, components/confirm-dialog.tsx 98 to 101.
  `ConfirmDialog` calls `onConfirm` 180 ms after the press, with a timer that is
  not cleared when it is removed.
- Failure: the reader presses Draft, the turn ends within 180 ms, the view closes
  the step and speaks its line, then the timer sends the pick anyway. The server
  refuses it and a second refusal is spoken.
- Fix: keep `pending`, `turn` and the rows in refs. In `onConfirm`, return unless
  that row is still pending, `canDraft(turn)` is true, the row is still listed and
  nothing is being sent. Do not change the shared dialog here.

M2. The confirm step can carry over to a different pick.
- draft/draft-view.tsx 95 and 256 to 266. `late` only asks whether the reader can
  still draft, not whether it is the same pick.
- Failure: the owner has "Give X to Jo?" open. Jo picks, and the owner is next. The
  dialog quietly becomes "Draft X?" with the next pick number. A screen reader user
  heard the first title, presses Enter and drafts X for themselves.
- Fix: store `pickNo` and the turn kind with the pending row. If either differs
  from the current props, close it and say "That pick did not go through. Try
  again."

M3. The refusals this view works out itself are never shown.
- draft/draft-view.tsx 65, 99 and 157. `refused.text` is only spoken. Spec 5.4
  asks for a visible line too.
- Failure: a sighted reader sees the confirm step vanish with no reason.
- Fix: draw `props.refusal ?? refused?.text` in the refusal `ReasonLine`. Clear
  `refused` on the next Draft press and when `pickNo` changes.

M4. "A pick in next year's rookie draft." is false from January to April.
- draft/spotlight-card.tsx 75, draft/draft-confirm.tsx 29.
  `nextRookieClassYear` (lib/mock-draft/rookie-picks.ts 31) uses the current year
  until May, so from January 1, 2027 a "2027 Rookie Pick" is this year's.
- Fix: "A pick in the {classYear} rookie draft." in both places, from
  `entry.classYear`. The spec copy in 6.2 needs the same change.

M5. Brand and source name are mixed up.
- draft/order-control.tsx 117: "A board shared by {sourceName} staff." Staff
  belong to the site, not to a value source. With another default source this
  would name that source's staff.
- draft/available-table.tsx 78: "FF Beacon order from here." is a hardcoded source
  name, while every other line takes it as a prop.
- Fix: write "A board shared by FF Beacon staff." as fixed text. Add a `sourceName`
  prop to `AvailableTable` and use "{sourceName} order from here."

M6. A row can go from under focus with no reason, or with two.
- draft/available-table.tsx 113 to 117, draft/queue-panel.tsx 76 to 80.
  `picksAnnounced` is one flag for the whole room.
- With "Only when my turn is near", a far pick is not read, but the flag is true,
  so focus moves to another player and nothing says why.
- With picks off, the timer's pick for the reader is spoken as "Time ran out. X was
  drafted for you." and this adds "X was just drafted."
- Fix: replace the flag with `pickWasRead(entryId: string) => boolean` from the
  shell, true when the room spoke a line that names that pick, own picks included.
  Speak only when it is false.

M7. A plan that is not saved changes back in silence.
- lobby/plan-select.tsx 39 to 44. The select is controlled by `plan`. On false it
  returns to the old plan and says nothing. While `saving`, a new choice is dropped
  the same way. A rejected promise is not caught.
- Failure: the owner picks Rebuild, hears the select say Rebuild, the save fails,
  and the draft starts with Mix.
- Fix: on false or a rejection, speak "Team {7} plan did not change. Try again."
  and show it under the select. Hold the chosen value locally while it saves. If a
  change arrives while saving, keep it and send it after.

M8. The rankings format is never named, and one press loses it.
- draft/order-control.tsx 44, 165 and 187 to 193.
- Changing "Rankings format" reorders the list with no speech. The button and the
  table caption still say "FF Beacon rankings", so nothing outside the panel says
  the list follows another format.
- Pressing "FF Beacon rankings" when it is already chosen sends `formatSlug: null`
  and drops the chosen format.
- Fix: pass the format's display name to `orderName`, giving "FF Beacon rankings,
  {1QB PPR}" when it is not the room's own. Speak "Your list is in {that} order."
  on change, after the save (H5). When the choice is already "values", keep its
  `formatSlug`.

## Low

L1. draft/available-table.tsx 201 to 206: "-" with an sr-only "No order number" is
a hidden copy plus a spoken twin, and sighted readers get no word. Fix: one text
node, "None", `text-xs`.

L2. draft/available-table.tsx 173 and draft/spotlight-card.tsx 105: "Last season
finish" can be untrue while a season is being played, and the season is unknown
here. Fix: "Finish".

L3. lib/mock-draft/stat-words.ts 28 and 65: with no finish and no reason, the
stacked line reads only "Not available", with nothing saying what. Fix: in
`stackedStats`, use "Finish not available".

L4. draft/spotlight-card.tsx 87: in A to Z order the first name in the alphabet is
called "Best available". Fix: with that order, take the first row of the room's
FF Beacon order, or title the card "First on your list".

L5. draft/draft-view.tsx 237, ruling on "Chat". Accept "Chat" for a watcher's side
column: chat is all it holds, and "Your team" would be false. When chat is off the
column is an empty landmark. Fix: draw no `aside`, and no second grid column, when
the reader has no team and `chat` is empty.

L6. draft/draft-view.tsx 238: when the draft is finished the queue stays, with "If
your time runs out, your top queued player is drafted for you." Fix: leave the
queue out when `turn.kind` is finished.

L7. draft/queue-panel.tsx 98: "Move up" on the first row and "Move down" on the
last do nothing and say nothing (spec 0.3 asks for the reason). Fix: polite "{Name}
is already first in your queue." and "{Name} is already last in your queue."

L8. draft/available-table.tsx 124 to 135: a watcher's rookie pick row has nothing
to focus. If it is the first new row after "Show 25 more" and that button goes
away, focus falls to the body. Fix: fall back to `fallbackRef.current`.

L9. draft/draft-confirm.tsx 28: a team code that `nflTeamName` does not know reads
"Free agent". Fix: `nflTeamName(code) ?? code ?? "Free agent"`, as `NflLine` does.

L10. draft/order-control.tsx 246: if Beacon Plus ends mid-draft, the board in use
loses its "In use" tag (spec 6.5 says it stays in use). Fix: show both tags and
name the row by both.

L11. draft/order-control.tsx 31 and 258: a slot can only close the board list, so
after "Use this board" the list panel stays open. Spec 6.5 closes it and focuses
the order button. Fix: give the slots a second function, `done`, that runs
`closePanel`.

L12. draft/available-table.tsx 168 and 200: at 360 px the Order column is about 68
px (12 edge, 36 for the word, 20 padding), not the 28 in spec section 17. That
leaves about 108 px for the name and stats. Fix: `!pr-2` on both Order cells, then
check at 360 px in the browser pass.

L13. draft/draft-view.tsx 116 to 118: a slow answer moves focus to the heading even
if the reader has gone to the search field or chat. Fix: move it only when focus is
on the body or still in the row that was drafted.

L14. Missing tests: "shows 25 more and focuses the first new name" never checks
focus. No test has a `CardHostProvider` above `DraftView`. No test covers a row
taken by someone else while it has focus inside `DraftView`.

## Rulings on the added copy

- Accept: "That order is not available right now, so the list is in {source}
  order." and "Stats not available".
- Accept: the paused line when a pause closes the confirm step.
- Accept: "Chat" as the watcher's column name, with L5.
- Rewrite: "Last season finish" (L2), "No order number" (L1), the staff help line
  (M5), the rookie pick line in the confirm step (M4).
- The plan names and the plan explainer match lib/mock-draft/cpu-plans.ts, plan
  12.17 and the caps in 9.5. No change.
