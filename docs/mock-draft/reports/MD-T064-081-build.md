# MD-T064 draft tray and MD-T081 board picker: build

## Files created

- components/mock-draft/board/draft-tray.tsx and draft-tray.test.tsx
- components/mock-draft/draft/board-picker.tsx and board-picker.test.tsx

No existing file was edited. No database access.

## Checks

- npx vitest run on both test files: 23 passed, including tests for each tray
  fix (read rows, refused and rejected picks, focus left alone, timer pick,
  moved pick, confirm after the step closed).
- npx tsc --noEmit -p .: one error, in lib/mock-draft/server/read-room.ts
  (missing ./member-view), another agent's file mid-edit.
- npx eslint on the four files: clean.

## Decisions where the spec was silent

- Section 20 gives MD-T081 only the picker, so no server file was added. The
  "snapshot" half of the plan task (copying a board's order into
  mock_draft_member_views, and reading the rows) is still to be built by
  whoever owns the server routes.
- The tray's stop heights apply to the whole tray, not the body. The body is
  never shorter than 160 px; when the header is tall (order panel open, small
  phone) the tray itself scrolls, so nothing is cut off.
- The tray's draft flow matches draft-view.tsx after the MD-T054 review fixes
  (H1, H2, M1, M2, M3, M6, L13). That logic was not pulled into a helper, so the
  tray still has its own copy. Sharing it means editing draft-view.tsx.
- Queue Draft buttons in the tray are always drawn (aria-disabled off turn), so
  focus is not lost when a turn ends. A watcher gets no Draft and no queue.
- Taller and Shorter have sr-only "draft tray". At the ends they say "The tray
  is already fully open." or "The tray is already closed."
- "Use this board" speaks the "Your list follows" line and then calls onDone,
  which closes the panel (MD-T054 fix L11), so that line is not left on screen.
  "Refresh from my board" keeps the list open and shows the line.
- Picker nulls read "No format set", "Positions not listed", "Player count not
  available" and "Update date not available".
- Picker states added: "Loading boards." and a problem line.

## For the room shell (MD-T052)

DraftTray (DraftTrayProps), inside RoomAnnouncerProvider, last child of the
Board view through its tray slot, not on results:

- The DraftView inputs: entries, picks, teams, lineup, rookiePicks, board?,
  formatRanks?, mySeat, turn, pickNo, draftingEntryId, refusal, askBeforeDraft,
  pickWasRead, onDraft, queue, order (OrderControlProps without mode).
- onClockName: team name or null.
- stop: the saved tray_stop or null (the tray picks half, or collapsed for a
  watcher or a screen under 480 px high). onStopChange(stop) must update stop
  and save it.
- onBackToBoard: focus the board's scroll box, or the h2 "Draft board" in the
  list layout.
- headingRef: for "Go to the draft tray". If the tray is collapsed, set stop to
  "half", then focus the ref. The tray says nothing for a change the shell makes.
- banner: the "picking for a team" banner.
- The tray sets --md-tray-h and html scroll-padding-bottom. No ancestor may use
  overflow-hidden.
- The tray does not say "You drafted"; the shell's pick speech does, as for
  DraftView.

BoardPicker, returned by order.mineSlot and order.staffSlot when the reader has
board access: `(close, done) => <BoardPicker kind=... onBack={close} onDone={done} />`.

- mode ("setup", "list", "tray"), inUseBoardId, problem?, rows (null while
  loading or failed).
- kind "mine" rows: boardId, name, formatName, scope, includesDefenders?,
  playerCount, updatedAt, mismatch (run describeBoardMismatch on the server).
- kind "staff" rows add publisher { name, badge }. name is the public label.
  listPublishedBoards returns no scope, player count or mismatch yet, so
  MD-T083 should add them.
- onUse(boardId): resolve { skippedPlayers } or false. It is also "Refresh from
  my board". On false, set order.error to "Your list order did not change. Try
  again." and speak it.
- On success, update order.choice and order.boardName.
- Access is a prop decided on the server (publish permission holders count as
  having it). Without it, pass the MD-T076 offer in the slot instead; that
  component is not in the tree yet.

## Needs a change in a file I do not own

- Nothing required. list-filters.tsx draws stacked; the tray lays it in one row
  with a wrapper class.

## Unverified

- Nothing was viewed in a browser: sticky position, stop heights, pointer drag
  snapping, the filter row layout, both editions and screen reader output. The
  tests run on the fake DOM, which has no layout.
