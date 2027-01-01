# MD-T134 fix: the last findings on the tray, the chat and the clock band

Sources: MD-T132-review2.md and MD-T134-browser.md. Checked in Chrome on the dev server, in a sized
popup, by script. Sizes are measurements. Nobody looked at them, and presses were sent by script.

## Done

| Finding | Change | Checked |
|---|---|---|
| review2 1, Filters, Order and Supply open out of sight | `draft-tray.tsx`: a press on a closed disclosure in the toolbar scrolls the list to its top. Rows inside an open panel are left out | test, browser |
| browser 1, "Go to the draft tray" | `board-view.tsx` has `showTray()`: it scrolls until the tray is under the clock band and the links, smooth unless reduced motion is on, and never scrolls back up. Focus goes to the tray's heading | test, browser |
| browser 2, duplicate key | `clock-band.tsx`: each sibling has keys of its own | test (fails without the fix), browser |
| browser 3, rows over the log's sticky heading | `chat-and-log.tsx`: the 8 px moved from the scroller to its content | browser |
| browser 4 and 5, the "You drafted" strip | `pick-moment.tsx`: beside a tray it ends before the tray. With an open phone tray, or a fully open bottom tray, it lies at the foot. Escape closes it first | test, browser |
| browser 6, rookie words in the confirm step | `draft-confirm.tsx`: words are in the reading font and wrap evenly | browser: one line on desktop, two even lines at 390 and 360 |
| browser 7, ORDER and PLAYER | `tray-table.tsx`: Order column 46 to 54 px | browser: 11 px between the words |
| browser 8, short message list | `chat-and-log.tsx`: the columns are up to 48 px taller. 243 to 291 px at 1280 by 720, form still on screen | browser |
| browser 11, paused, "Team 12 is on the clock." to Team 12 | The tray says "You are on the clock." | test, browser |
| review2 2, injury flag | `tray-table-row.tsx`: gap-x-3.5 | by class |
| review2 3, search while scrolled | the two line fix | test, browser |
| review2 4, Escape in Filters | closes Filters only and focuses its button, also with focus on that button | test, browser |
| review2 5, long refusal | The refusal has a set height. A third line would lie over the edge of the search line for as long as it shows | test |
| review2 test gap | the room restarts for another member id, and not for the same one | test |

`lib/dialog-layer.ts` now has the mark of a part that lies over the page (`OVER_PAGE`, `isPageCovered`).
The strip and the NICE PICK panel carry it, and the phone tray asks for it before it takes Escape.

## Not changed, with the reason

- Browser 9, the row header of the phone Draft list. The cell already has `abbr` with the player's name.
  Taking the figures out of the header cell means a new row layout for the main list under 1280 px, which
  is too large for the last step before a push. Whether a screen reader repeats it was not tested.
- Browser 10, the space before the period in the N/A name. The brief says the N/A button must not change.
- Review2 6, the last tray choice saved in a tab. The reviewer's decision was to accept it.

## Whole players in view after "Go to the draft tray"

| State | Viewport | After the press | Scrolled by hand |
|---|---|---|---|
| Side | 1904 by 902 | 7 | 7 |
| Side | 1366 by 768 | 5 | 5 |
| Side | 1280 by 720 | 4 | 4 |
| Side 400 | 1024 by 768 | 3 | 3 |
| Wide | 1366 by 768 | 5 | 5 (browser report) |
| Wide | 1280 by 720 | 4 | 4 (browser report) |
| Bottom half | 1366 by 768 | 3 | 3 (browser report) |
| Tablet | 768 by 900 | 3 | 3 (browser report) |
| Phone | 390 by 750 | 3 | 3 (browser report) |
| Phone | 360 by 640 | 2 | 2 (browser report) |

Console errors at the finish: 0, with the Board view open. One error earlier in the session came from
hot reload after an edit to a hook's list. It did not come back after a reload.

## Seen, not in either report, not changed

- `room/room-header.tsx:72`. In the 784 px wide window the room name had almost no width beside the
  buttons and broke inside words ("TES / T / LA / ST / FIX"). The file is not in this change; it came in with the
  first release. Likely fix, not tried: start the two columns at `lg:` instead of `sm:`.

## Not verified

- The strip at 1024 px: the popup had not taken the new size when the pick was made, so its place there
  is worked out from the widths (the test covers the sum).
- The NICE PICK panel in its new places. It uses the same placement as the strip.
- A refusal of three lines on screen, real touch, and a real screen reader.

## Room and account

- "TEST last fix", code dkbipsuse5, 12 teams, 15 rounds: finished, 180 of 180. Nothing was deleted.
- My team's autopick was turned on to reach the finish. The saved tray choice is side and not wide.
  The bottom height was last saved as half.

## Checks

- `npm run typecheck`, the eslint command with no warnings allowed: exit 0.
- vitest on the brief's folders with the guard and naming tests: 168 files, 2778 tests passed. It includes
  simulation.test.ts, cpu.test.ts and cpu-rules.test.ts. One test helper was reworded for lint after that,
  and the board tests passed again (172).
- No guard or naming test was edited. Dev server stopped, port 3000 is free.
