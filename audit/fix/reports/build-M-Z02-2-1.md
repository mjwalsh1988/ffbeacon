# Build M-Z02-2-1: audit 100 and 41

## 100: Undo in the phone roster sheet throws the reader to the top. Built.

Files:
- components/bottom-sheet.tsx: onClose is read through a ref and the focus effect depends on [open, hideAboveClass].
- app/my-beacon/draft-tracker/[trackerId]/roster-sheet.tsx: after Undo or Move takes a row away, focus goes to the same row if still listed, else the row now in its place (the one before if it was last), else the roster panel. Move waits for its dialog to change the pick.
- app/my-beacon/draft-tracker/[trackerId]/team-rosters.tsx: data-row-undo and data-row-move on the two row buttons.

Checked: the old effect rerun was also what rescued focus after a Move, so Move is covered as well as Undo.

SHARED FILE: another builder (sheet closing on rotation, components/sheet-rotation.test.tsx) was editing bottom-sheet.tsx at the same time and added the same onCloseRef lines, which left a duplicate declaration. I removed the duplicate and took onClose out of the effect deps. Their width listener and focusNearest code is unchanged; their test passes. Commit that file with both pieces in mind.

Tests: components/bottom-sheet.test.tsx (new), roster-sheet.test.tsx (new). No browser or screen reader check.

## 41: Home page can show 0 league types after one failed read. Built.

Files: lib/home-content.ts, lib/relays/load.ts, app/page.tsx, lib/home-content.test.ts (new).

- A failed format, source, Brief or Relay read is thrown inside the cache, so it is not stored. loadHomeContent logs it and serves what did load, uncached, with no second read. It never rejects. Cache key is home-content-v3.
- The Relay loaders (and their follow-up reads) take an optional onError. Other callers behave as before.
- The sources and formats section is left out when either list is empty.
- lib/relays/load.ts also holds another builder's readPublishedBriefs change. Split by section when committing.

New visitor-facing sentence, shown when there is nothing to show and the Brief or Relay read failed:
"We could not load the latest reports just now. Try again in a few minutes."

No DATABASE STEP. No DASHBOARD STEP.

## Checks

tsc clean, eslint clean on the files above, 19 related test files pass (231 tests). Full suite and build not run.

## Noticed, not fixed

- app/tools/on-the-clock/sidebar-sheet.tsx: the comment above `close` still says BottomSheet keys its focus effect on onClose. Now stale.
- Draft tracker desktop rail and "off the board" panel (same TeamRosters): undoing there still drops focus to the page body.
- Draft tracker on a phone: the room's status and alert regions sit outside the modal sheet, so an undo result or failure may not be spoken while the sheet is open.
- components/bottom-sheet.tsx: Escape in a dialog opened over the sheet (move to team) also reaches the sheet's listener and would close both.

## Review fixes

1. Announcements in the sheet: PARTLY DONE, NEEDS WIRING. RosterSheet now takes optional `announcement` and `failures` and shows an always-mounted sr-only status plus alert lines inside the sheet (tested). The state lives in draft-room.tsx, which I was told not to touch. Until these two props are added to its `<RosterSheet>`, nothing is spoken in the sheet:
   `announcement={announcement}`
   `failures={failures}`
   They are only mounted while the sheet is open, so nothing doubles when it is closed.
2. Failed Move: the handoff stays armed after following a row, and rescues focus when the revert unmounts it. Tested.
3. sidebar-sheet.tsx comment corrected (comment only).
4. bottom-sheet.tsx comment corrected. Tests added: focus returns to the opener on a normal close; a failed relay_players read; the new home sentence and the left-out sources section (app/home-read-failure.test.tsx).
5. Desktop rosters keep focus after Undo and Move: the logic moved to app/my-beacon/draft-tracker/[trackerId]/use-row-handoff.ts, used by TeamRosters itself and by RosterSheet. Tested.
   Escape: BottomSheet ignores keys while focus is in another aria-modal dialog. Tested. Rotation-close code unchanged.

Left: in one-team tracking, undoing the only "Taken by someone else" pick in the desktop panel removes the whole panel (draft-room.tsx), so focus still drops there.

New visitor-facing text (screen reader name of the desktop roster list): "Roster list".
The sheet's status and alerts repeat the room's existing sentences unchanged.

Checks: 8 test files pass (35 tests), eslint clean on changed files. tsc errors only in components/admin/beacon-brief/articles-manager.tsx and components/admin/deliverable-editor.tsx (focusCancel, another batch).
- Sheet announcements are now live: draft-room.tsx passes `announcement` and `failures` to RosterSheet (the other builder's lines are unchanged).
- Undoing the only "Taken by someone else" pick on desktop now moves focus to the "What you have taken" heading; the room's status already says the player is back on the board. Test: app/my-beacon/draft-tracker/draft-room-focus.test.tsx. This closes the "Left" item and the wiring note above.
