# MD-T137: maximize the draft room

Spec: docs/mock-draft/design-spec-4.md, section 11.

## Files

New, all in components/mock-draft/room: maximize-button.tsx, maximized-attribute.ts,
room-frame.tsx, room-frame.test.tsx, undock-motion.ts, use-room-maximized.ts.

Changed: app/globals.css, tailwind.config.ts, components/app-shell/app-shell.tsx,
components/app-shell/page-body.tsx, and in components/mock-draft: use-held-height.ts,
read-the-room.tsx, room/room-client.tsx, room/room-header.tsx, room/clock-band.tsx,
room/room-shell.tsx, lobby/lobby.tsx, teams/teams-view.tsx, chat/chat-and-log.tsx,
board/board-view.tsx, board/draft-tray.tsx, draft/draft-body.tsx.
Docs: design-spec-4.md section 11 and this report.

## Design decisions

- From 1024 px only. An attribute on the root element, data-room-max, hides the site chrome and
  widens the room in CSS. Nothing remounts and the window is still what scrolls, so sticky parts,
  dialogs and the tray work as before. No Fullscreen API and no dialog role.
- Motion is 320 ms, transform and clip-path only, with an accent line around the moving room.
  None under reduced motion, on arrival or when the window crosses 1024 px.
- Escape restores. An open dialog takes Escape first, and it does nothing in a text field.
- The choice is kept in localStorage (md-room-maximized) on this device, not on the account.
- The policy notice and the suspended strip are hidden while the room is maximized.
- The Restore button is at the top of the room and scrolls away with the header.

## Width of each view, maximized

| View | Width |
|---|---|
| Board | all of it |
| Board as a list | at most 1464 px |
| Bottom tray | edge to edge, its contents at most 2000 px |
| Draft | at most 2000 px, centered; from 1800 px the side rail has two columns |
| Teams | all of it, columns of at least 380 px |
| Chat and log | at most 1464 px, centered, up to 1200 px tall |
| Lobby | at most 1464 px, centered |

## Measurements

Page at the top, draft live, 12 teams. Columns are whole team columns in view. Rows are whole
player rows of the tray in view. Viewports are inner sizes.

| Viewport and tray | State | Board width | Columns | Tray top | Rows |
|---|---|---|---|---|---|
| 1904x911, side | normal | 940 | 5 to 6 | 872 | 0 |
| 1904x911, side | maximized | 1317 | 8 to 9 | 274 | 6 |
| 1904x911, bottom | maximized | 1841 | 12 | 511 | 3 |
| 1366x583, side | normal | 747 | 4 | 872 | 0 |
| 1366x583, side | maximized | 779 | 4 | 288 | 2 |
| 1366x583, Wider | maximized | 519 | 2 | 288 | 1 |

Columns vary by one with the sideways scroll position. On a laptop the gain is height, not team
columns.

## Fixed during the browser check

- The motion added a sideways scrollbar for its 320 ms. It is now clipped.
- On a laptop the side tray showed no player without scrolling. Maximized, it now starts beside the
  "Draft board" heading.
- The header took a third line at 1366 px. The "or press Shift and R" hint is left out of the
  maximized room under 1536 px. The shortcut still works.

## Checked in the browser (signed in as the owner, local dev server)

- Lobby, live, paused and finished room. Both motions, looked at as frames stopped part way.
- Half a chat message stays in the field through both toggles, and the field is the same element.
- Room controls opens above the maximized room. Escape closes it, and a second Escape restores.
- At 1000 px wide the button and the maximized state go away, and come back at 1366 px.
- Seven fast presses end in the right state with no motion left running.
- A reload keeps the room maximized. The results page has its site chrome back.
- Skip link, and no focusable site chrome outside the room but the skip link.
- Night edition, and day edition by setting the root attribute by script.
- No error or warning in the console messages read.

## Commands

- npx vitest run components/mock-draft components/app-shell guard naming: 97 files, 1,199 passed.
- npm run typecheck and npm run lint: no output, no errors or warnings. Only documents changed
  after these runs.

## Not verified

- Any window wider than 1904 px inside. The display is 1920x1080, so the 1800 px and 2000 px rules
  were not seen on a very large screen.
- The motion at real speed by eye. Frames only.
- Reduced motion through the system setting. It was simulated by replacing matchMedia in the page
  (no animation ran) and has a unit test.
- A real screen reader. The announcement text and focus were read from the page.
- The full test suite and the build, left to the lead. No browser but Chrome.

## Test room

"TEST maximize", share code 9y1irhddgw, 12 teams, finished with 240 picks. Not deleted. The tray's
Wider and To bottom buttons were used, which save to the owner's account. They were put back to the
side at normal width.
