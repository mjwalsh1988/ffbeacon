# MD-T064 and MD-T081 review

Paths are under components/mock-draft/ unless they start with another folder.
Found by reading the code. Nothing was run in a browser, so heights are added up
from the classes.

Checks run: npx tsc --noEmit -p . clean. npx eslint on the four files clean. npx
vitest run on the two test files: 23 tests pass.

## High

H1. "Half open" shows no players, and on a phone the three stops are about the
same height.
- board/draft-tray.tsx 45 to 49, 356 to 358, 399 to 462.
- The stops size the whole tray, header included. At 360 px the buttons wrap to
  three rows, so the header alone is about 305 px (324 when the reason line
  wraps). On a 360 by 640 screen, with a 100 px clock band and a 60 px tab bar:
  closed is about 305, half is 288, fully open is 320.
- Failure: a phone user presses Taller, hears "Tray half open." and sees no list.
  The tray gets shorter. The list starts below the tray's own fold, in a second
  scroll box inside the first. Closed still covers about half the screen. A drag
  down from half can never reach closed, because closed is the taller of the two.
- On desktop the header is about 200 px of the 320, so half shows the search field
  and no player row.
- Under 480 px of height (also 400 percent zoom) the tray is no longer sticky but
  keeps "min(45dvh, 320px)". At 256 px high that is a 115 px scroll box.
- Fix:
  1. Shorten the header. Put the h3 and Taller and Shorter in one row (`flex
     items-center justify-between gap-2`). Draw the clock line only when it says
     something the reason line does not: leave it out for "mine", "waiting" and
     "finished". Keep it for paused, watching and acting. Spec 7.3 asks for both
     lines, so change the spec too.
  2. Make the stops the height of the body, on top of the header. In
     `useTrayHeight` also observe `headerRef` and write its height to
     `--md-tray-head` on the section. Half: `calc(var(--md-tray-head) +
     min(45dvh, 320px))`. Tall: `calc(100dvh - var(--md-band-h, 0px) -
     var(--tab-bar-h, 0px) - 96px)`, with a 640 px limit from `lg` only. Keep
     `maxHeight`. Use the same sums in `dragEnd`, or measure them.
  3. Under 480 px of height add `[@media(max-height:479px)]:!h-auto`,
     `[@media(max-height:479px)]:!max-h-none` and `!overflow-visible` to the
     section, and `!overflow-visible` to the body.
  4. In the browser pass at 360 by 640, half must show the search field and at
     least one full player row, and collapsed < half <= tall must hold.

## Medium

M1. A queued rookie pick changes under the reader's focus. This is H3 of the
draft view review, still present in the queue.
- board/draft-tray.tsx 240 to 246 and 589 to 599. The same fault is in
  draft/queue-panel.tsx 62 to 82 and 134 to 197.
- Queue rows are keyed by `entryId`. Every rookie pick of a class shares one
  ("r:2027"), so when 1.01 is taken React keeps the button and only changes its
  name to 1.02. The keeper sees no change and nothing is spoken.
- Failure: focus is on "Draft 2027 Rookie Pick 1.01". Another team takes it, the
  turn starts, Enter drafts 1.02 with "Ask before I draft" off.
- Fix in the tray: use `row.key` for the `li` key, both `rowId`s and the keeper's
  `ids`. `names`, `isOwnRemoval`, `sayDrafted` and the `picked` effect already
  handle a row key. In `sayDrafted`, test only `row.key === id`.
- Fix in queue-panel.tsx: the same for the row ids, `present`, `refocus`, `names`
  and `onRowGone`, but keep sending entry ids to `onQueueChange` and to the move
  and remove helpers. `keeper.ignore` takes the row key.
- Test: a queue holding the rookie pick, focus on Draft, 1.01 taken by another
  seat. Focus is on a new button and "2027 Rookie Pick 1.01 was just drafted." is
  spoken.

M2. An Enter meant for one player can draft the next one.
- board/draft-tray.tsx 233 to 246, and draft/available-table.tsx and
  draft/queue-panel.tsx. When a focused row goes, focus moves to the same control
  on the next row, so from "Draft X" to "Draft Y".
- Failure: the reader waits on "Draft X" to press Enter when the turn starts. The
  team before takes X, the turn starts, and the Enter already on its way drafts Y.
  The draft view fix closed this for Best available (`landOn: "name"`) and noted
  that the lists still have it. The confirm step catches it, but only when it is on.
- Fix: in use-row-focus-keeper.ts, when `held.control` is "draft" and no `landOn`
  is given, treat `landOn` as "name". Other controls stay as they are. A row with
  no name button sends focus to the fallback heading. Change spec 0.8 to match.
  One edit covers the table, both queues and the tray. Update the two tests that
  expect "Draft Player 2" to have focus.

M3. Nothing says whether the tray is open.
- board/draft-tray.tsx 439 to 454. The state is spoken once, on a change. After
  that the only clue is that Shorter is dimmed, with no reason attached.
- Failure: the reader arrives by "Draft from here" in the heading list. The saved
  stop is closed. They find no list and no word that there is one.
- Fix: show the state as text beside the two buttons: `p id={stateId}` with
  `SPOKEN[stop]`. Point both buttons at it with `aria-describedby`. Give the body
  an id, and give Taller `aria-expanded={!collapsed}` and `aria-controls`. The
  line is not a live region, so nothing is said twice.

M4. A board that fails to import can fail in silence.
- draft/board-picker.tsx 117 to 134. A rejected `onUse` is not caught: it is an
  unhandled rejection and nothing is shown or spoken. On false the picker says
  nothing and relies on the shell to set `order.error` and speak. OrderControl
  says its own success and failure, so this contract is the odd one out and easy
  to miss.
- Fix: catch the rejection and treat it as false. On false or a rejection the
  picker speaks "Your list order did not change. Try again." and shows it in the
  `border-flare-ink` line above the list. Clear it on the next press. Change the
  `onUse` comment and tell the shell not to speak or set `order.error` for a
  board. Change the test "stays quiet when the import fails".

M5. The "players are not in this draft" note must be visible too. This is the
ruling asked for.
- draft/board-picker.tsx 125 to 129. "Your list follows X" may be spoken only,
  because the order button then shows "Order: X". The count of left out players
  appears nowhere on screen, and it is lost to a screen reader user who misses it.
  Plan 10.3 asks for a note.
- Fix: take it from the list itself, so it also survives a reload. In
  draft/use-available-list.ts return `skippedBoardPlayers` from `orderPool`. In
  draft-view.tsx and draft-tray.tsx, where the `list.fallback` line is drawn, add
  a `text-sm text-ink-muted` line when a board is in use and the count is above 0:
  "{4} players on {boardName} are not in this draft." (1: "1 player on ... is").
  Keep the spoken line as it is.

M6. A slow import takes focus from wherever the reader went.
- draft/board-picker.tsx 123 to 129. `onDone` runs even if the picker has closed.
- Failure: the reader presses "Use this board", then Escape, and types in the
  search field. The answer arrives, `closePanel` focuses the order button, and the
  next space or Enter presses it.
- Fix: keep a `mounted` ref (set true in the effect, false in its cleanup). Always
  speak the line. Call `onDone` only when the picker is still mounted and focus is
  inside it or on the body. Test: unmount while saving, `onDone` is not called.

M7. Boards arrive with no word.
- draft/board-picker.tsx 147 and 148. Focus is on "Choose a board" while the page
  shows "Loading boards." When the rows arrive nothing is spoken (WCAG 4.1.3).
- Fix: when `rows` goes from null to a list, speak once: "{3} boards." ("1 board."),
  or the empty line. Say nothing when the rows were there at the start.

M8. A staff board is announced without its publisher.
- draft/board-picker.tsx 125. For a staff board the line is "Your list follows
  Official Rankings." The server names the copy "{label} by {publisher}"
  (lib/mock-draft/server/member-view.ts 223 to 232), so the button and the speech
  also disagree.
- Fix: for `kind` "staff" pass `${row.name} by ${row.publisher.name}` to
  `boardImportLine`. Test it.

## Low

L1. board/draft-tray.tsx 322 to 333: L8 of the draft view review was not carried
over. A watcher's rookie pick row has nothing to focus after "Show 25 more". Fix:
add `?? headingRef.current`.

L2. board/draft-tray.tsx 407 to 421: the header is `relative` and drawn after the
grip, so it covers the lower 24 px of the 44 px grip. Only 20 px can be dragged.
Fix: move `relative` from the header `div` to the grip.

L3. board/draft-tray.tsx 439 to 464: when the draft is finished the tray still
opens, on an empty box, under "Draft from here". Fix: when `turn.kind` is finished
use "collapsed" and draw no grip, Taller or Shorter.

L4. board/draft-tray.tsx 505 and 578: the list does not point at "PPG is points
per game." (spec 0.5). Fix: give the line an id and the `ul` `aria-describedby`.

L5. board/draft-tray.tsx 145: the page's bottom scroll padding includes the tray.
A browser may scroll the page to clear that padding when focus moves inside the
tray itself, which would move the board on every Tab. Check in Chrome, Safari and
Firefox. If it happens, use only the tab bar height while focus is in the tray,
switched on `focusin`.

L6. draft/board-picker.tsx 167 to 208: "In use" is the last part of a long
description, so a reader with descriptions off never hears it from the button, and
the list has no name. Fix: put the tag beside the board's name, add sr-only ", in
use" to the button's name, and give the `ul` `aria-labelledby` the heading.

L7. draft/board-picker.tsx 170: the publisher is read with `"publisher" in row`
and a cast, so a staff row that lost it would be drawn with no name. Fix: branch on
`props.kind`, and leave out a staff row whose `publisher.name` is empty.

L8. Tests missing in draft-tray.test.tsx: a pick answered false with the row still
there (focus stays on Draft); the timer drafts someone else for the reader; the
turn goes from acting to mine with the step open; a card closed after its player
was drafted. The stop test checks speech only, which is why H1 passed.

## The draft view's findings, checked in the tray

Fixed in the tray's own copy, by line in board/draft-tray.tsx:
- H1 refused pick and focus: 250 to 263 and 300 to 303. Tested for false and for a
  rejection.
- H2 wrong "was just taken" line: 281 to 292, in the order the review asked for.
  The timer case is tested.
- H4 card closed after the player went: comes from the shared keeper. Not tested
  here (L8).
- M1 press after the step closed: 614 to 630. Tested with a pause.
- M2 step carried to another pick: 278 to 280 and 622 to 623. Tested by pick
  number, not by turn kind (L8).
- M3 refusal shown: 316 to 320 and 432.
- M6 one reason per lost row: 227 to 231. Tested.
- L13 focus left alone: 306 to 314. Tested.
- H5, M4, M5 and M8 are in shared files the tray uses. M7 does not apply.

Not fully fixed: H3, the wrong player under focus. See M1 and M2 above.

## Ruling: one shared helper

Yes. The two copies are the same code apart from names and the focus target, and
the tray already missed one fix (L1). Do it before the fixes above.

File: components/mock-draft/draft/use-draft-step.tsx

    export function useDraftStep(input: {
      rows: readonly PoolViewRow[];        // list.rows
      picks: readonly RoomPick[];
      mySeat: number | null;
      turn: DraftTurn;
      pickNo: number | null;
      draftingEntryId: string | null;
      refusal: string | null;
      askBeforeDraft: boolean;
      onDraft: (entryId: string) => void | boolean | Promise<boolean | void>;
      focusHome: () => void;
    }): {
      draft: (row: PoolViewRow) => void;
      isOwnRemoval: (id: string) => boolean;
      refusal: string | null;
      confirmStep: ReactNode;
    }

Move from draft-view.tsx, unchanged: `Pending`, `DID_NOT_GO`, `latestPick`, `own`,
`pending`, `refused`, `picked`, `lost`, `latest`, `refuse`, `send`, `draft`,
`gone`, `late`, `stale`, `closing`, the four effects from line 183 to 219 in the
same order (closing, refused, lost, picked), `isOwnRemoval`, the `refusal` value
and the `DraftConfirm` block, returned as `confirmStep`. Export `nameOf` from the
same file; the tray's `fullName` and the ones in available-table.tsx and
queue-panel.tsx can use it.

- Hold `focusHome` in a ref that is set on every render, and leave it out of the
  effect lists, or a new function each render would run the effects again.
- Draft view: `focusHome` is `() => (availableRef.current ??
  resultsRef.current)?.focus()`. Tray: `() => headingRef.current?.focus()`.
- Call the hook where `send` is now in the draft view, above the Best available
  keeper, so its effects keep their order.
- In the tray the two keepers need `isOwnRemoval`, so the hook has to come before
  them. Today they run first. One case changes: a refusal and the row's removal in
  the same render now send focus to the tray heading and not to the next row. That
  is what the draft view already does, and focus is never lost.
- Keep out of the hook: the keepers, `sayDrafted`, Show more, and the reason line.
- Both test files must pass with no edits before any other fix starts.

## The server part

The build report says the copy is not built. It now is, in
lib/mock-draft/server/member-view.ts (`setOrder`, `boardChanges`, `refuseBoards`,
`staffLabel`), written by the server agent. It checks, in order: a known order id
and a lower case uuid; the reader may be in the room; the room is open (lobby,
live or paused); Beacon Plus, or a role with mock_draft.publish_board, each time a
board is chosen; a limit of 10 a minute; then ownership (`kind: "owner"` with the
session's user id) or a live staff offer (`kind: "published"`). It copies up to
2,000 players, the tier lines and the label into the caller's own row, and sends
back the view. Choosing the same board again refreshes the copy.

I read it only for this contract. It needs its own review. Still to build:

1. The picker's rows. A server loader, for the session's user only, that refuses
   with the `refuseBoards` rule first and claims a rate limit slot before it reads.
   - mine: `listBoardsForUser(userId)`, with `mismatch` from
     `describeBoardMismatch(board, room format)`.
   - staff: `listPublishedBoards()`. It has to return scope, includesDefenders, a
     player count and the format's slug as well (MD-T083), or every staff row reads
     "Positions not listed. Player count not available." and no mismatch can be
     shown.
   - A failed read becomes `problem` and never an empty list.
2. The route or action that calls `setOrder`. There is none under app/ yet. The
   user id comes from the session, never from the request.
3. `boardAccess` for the page. The room snapshot does not carry it. Export the
   `refuseBoards` rule as one function that both use: Beacon Plus access, or
   mock_draft.publish_board, or an owner account. When the membership read fails,
   show the picker and let the save refuse. Do not show the offer.
4. The left out count. `setOrder` returns none. The browser works it out with
   `orderPool(...).skippedBoardPlayers` from the returned copy. The lobby has no
   player list yet, so pass 0 there.
5. Setup (MD-T050) has no room to copy into, and create-room.ts takes no order.
   Hold the chosen board in the form, then call `setOrder` after the room is made.
   If that fails, open the room and say the list order did not change.
6. The shell: pass `inUseBoardId` only when the current order is that kind. The
   server keeps `order_board_id` after a switch to Sleeper ADP, so passing it as it
   is would show "In use" on a board that is not. A deleted board leaves
   `orderBoardId` null while the copy stays in use, and `OrderingSelection` needs a
   string there, so allow null in lib/mock-draft/types.ts for the two board orders.
7. Say the server's own words for `boards_members_only` and `board_not_found`.
   "Try again" is wrong for both. Let `onUse` resolve `{ problem: string }` as well
   as false, and have M4's line show it.

## Rulings on the added copy

- Accept: the four null phrases in the picker, "Loading boards.", and "The tray is
  already fully open." and "The tray is already closed."
- Accept: `(close, done)` matches the slot contract. No source slug, no hardcoded
  color and no banned punctuation was found in the two components.
