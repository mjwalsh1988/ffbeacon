# Review M-Z02-2-1: audit 100 and 41

Verdict: #41 passes. The bottom sheet merge is correct. #100 needs two medium fixes before
commit (findings 1 and 2) and one comment fix (finding 3).
High 0, medium 2, low 3.

## Findings

1. Medium. app/my-beacon/draft-tracker/[trackerId]/draft-room.tsx:690-697 with
   roster-sheet.tsx. The result of an Undo or Move in the sheet is not announced there.
   - Wrong: the status region and the failure alerts are in the page Panel, outside the
     aria-modal sheet. This feature's own notes say a reader cannot hear a region there
     (draft-room.tsx:506-507, team-names-dialog.tsx:12-14).
   - Case: on a phone, press Undo on player B. Focus goes to "Put C back on the board" and
     nothing says B went back. Offline, B's row returns, and the "did not save" text is behind
     the sheet, so it is not heard or seen.
   - Scope: the written brief covers focus only, and the regions were already there. The task
     for this review asks for the change to be announced, and focus now lands on another
     player's Undo button with no explanation. Fix now.
   - Fix: pass `announcement` and `failures` to RosterSheet. Inside the sheet content, above the
     tablist, render an always-mounted sr-only role="status" and the visible role="alert" lines.
     Keep the page regions. Test that an undo writes to the status inside the sheet and that a
     failure shows an alert there.

2. Medium. roster-sheet.tsx:127-140. A Move that fails to save still drops focus out of the
   sheet, which is the case the verifier said must not ship.
   - Wrong: the effect clears `handoff` after its first focus. On "Off the board", a moved
     player is still listed, so focus goes to that player's own Move button in the new team.
     When the save fails, the revert puts the row back under the old team. That is a different
     parent, so React unmounts the focused button. No handoff is left, focus falls to the page
     body, and the Tab trap does not catch it.
   - Case: all-teams tracking, "Off the board" tab, move A from Team 2 to Team 3, offline.
   - Fix: when focus goes to the `same` button, keep the handoff armed with the new group. On
     the next group change for that player, move focus only if document.activeElement is no
     longer inside the panel or sheet. Keep clearing it on a tab change. Add a test that moves a
     row between groups and back.

3. Low. app/tools/on-the-clock/sidebar-sheet.tsx:103-108. This batch made the comment false: it
   says the callback has to be stable because BottomSheet keys its effect on it. The code still
   works. Fix now, comment only: the callback may be stable, but BottomSheet no longer needs it.
   The file has no other uncommitted change.

4. Low. components/bottom-sheet.tsx:62. The comment says the focus effect keys on `open` alone;
   the deps are [open, hideAboveClass]. Every caller's gate is constant while the sheet is open,
   so nothing misbehaves. Say "never on `onClose`" instead.

5. Low. Test gaps.
   - bottom-sheet.test.tsx does not check that a normal close returns focus to the opener.
   - home-content.test.ts does not cover a failed follow-up read (for example relay_players).
   - Nothing covers the new home sentence or the left-out sources section.
   One case each is enough.

## The four things the builder noticed

- Desktop rosters drop focus on Undo: real, but older than this batch and outside #100, which
  is about the phone sheet. Not required now. Fix for a follow-up: move the handoff logic out of
  RosterSheet into a hook and use it around both desktop TeamRosters.
- Escape in the Move dialog also closes the sheet: real. Both listen on document, so one press
  runs both closes and focus ends on the Rosters bar. Older than this batch and outside the
  brief. Not required now. Fix for a follow-up: at the top of BottomSheet's onKey, return when
  document.activeElement is inside an aria-modal element other than this sheet's own.
- Stale sidebar-sheet.tsx comment: caused by this batch. Fix now (finding 3).
- Undo messages silent behind the modal: fix now (finding 1).

## Confirmed

Bottom sheet merge
- There is one onCloseRef, updated on every render. Escape and the width listener read it. The
  backdrop and close button use the current onClose prop. No path calls a stale onClose.
- A redraw no longer re-runs the focus effect, so it does not re-focus or touch the scroll lock.
- On close, focus returns to the opener if it is still in the page. focusNearest runs only past
  the gate width, so a normal phone close is unaffected.
- All six direct callers were read: mobile-nav-dock, sidebar-sheet, draft-view-sheet,
  ledger-table, pulse-rankings-table, rankings-table. Each still has a close button, and their
  open, trap and close paths are unchanged. MobileNavDock's two users are roster-sheet and
  brief-shell.

#100, successful paths
- After Undo, focus goes to the row now in that place, then the one before, then the labeled
  panel. A canceled Move returns to the Move button. A saved Move goes to the same player if
  still listed, else the neighbor.
- The Move dialog's own focus return runs later on a detached button, so it does not undo this.
- Closing the sheet with a canceled Move pending does not pull focus later.

#41
- A failed format, source, Brief, Relay or Relay follow-up read throws inside unstable_cache.
  Next's code stores only a returned value, so the failure is not cached.
- With no cached copy, loadHomeContent logs the error and serves what did load, with no second
  read. With a stale copy, Next serves that copy and logs the failed refresh itself.
- A good read is still cached for 300 seconds under the "home" tag. The key went to v3 for the
  new field.
- loadHomeContent catches every failure, so removing content.catch in app/page.tsx is safe.
- The new sentence shows only when both the Brief and the Relays are empty and a news read
  failed, and it is true there. The sources section is left out when either list is empty, so no
  zero count can show. No link in app, components or lib targets that section's ids.
- Other callers of the Relay loaders pass no onError and behave as before.
- The readPublishedBriefs hunk in lib/relays/load.ts belongs to another batch and was not judged.

Checks run: tsc clean; eslint clean on bottom-sheet.tsx and its test, home-content.ts and its
test, load.ts, app/page.tsx and the draft-tracker folder; 15 test files, 173 tests pass
(bottom-sheet, sheet-rotation, home-content, draft-tracker, lib/relays). No guard test or allow
list is part of this batch.

## Not checked

- No browser or screen reader run. Findings 1 and 2 come from reading the code.
- No live failed database read was forced.
