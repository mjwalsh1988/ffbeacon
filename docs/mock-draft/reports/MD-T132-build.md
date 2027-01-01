# MD-T132: the draft tray (design spec 4, sections 1, 2, 4, 6)

Nothing here was looked at in a browser. Sizes come from the code and the font files.

## Saving the tray choice

Migration 0487 gives members insert and update on the two columns of 0486, so the choice is saved.
The review proved it on the live database. Sizes in this file were changed by MD-T132-fix.md.

## What was built

| State | When | What |
|---|---|---|
| Phone | under 768 px, or under 480 px tall | 56 px bar, one Open/Close button pressed anywhere on the bar, opens up to the clock band. Starts closed, never saved |
| Bottom, tablet | 768 to 1023 | Full width table, Taller/Shorter, Open/Close, a Players/Queue switch. No move button |
| Side 400 | 1024 to 1279 | Cards with two lines of facts, To bottom |
| Side 440 | from 1280 | Cards, Wider, To bottom |
| Side wide | from 1280 | Table, Narrower, To bottom |
| Bottom | from 1024 | Full width table, To side. From 1280 the queue is beside the list, from 1440 there is a Next pick column |

- Draft and Queue are on one line everywhere in the tray, and on the Draft tab from 1440 px.
- The choice is read on the server and is in the first render.
- The pressed button is the same element after a move and keeps focus. Each move is said once.
- If a turned tablet changes the rows, focus goes to the same control of the same player.
- Turn lines and a refusal share one box, so neither moves the list.

## Differences from the spec

- Figure columns are 54, 54, 42 and 36 px, not 48, 44, 40 and 36. In the font files a digit is
  10.5 px wide at 15 px, so "8,123" needs 53 px and the label FINISH about 50.
- Queue button 98 px, not 94, so "Queued" with its check mark has room. The pair is 180 px.
- Table columns: Order 46, Value 74, Finish 62, PPG 52, Beat rate 62. Order number in a card 32.
- The queue column is 380 px, not 320. With both buttons on the line, 320 left about 64 px for a name.
- In the bottom state from 1280 px the filter chips share the search line, to leave more rows in view.
- "Your turn" is under the title in the side tray, as the two buttons need the width.
- A finish that is missing on its own is N/A with "His finish is not available."
- The table states say "Rookie, no games yet" across two columns, not the short "Rookie".
- After a failed save the next one sends both choices, as the answer may have been lost after the write.

`accessibility.test.tsx` now looks for the Not yet button in `tray-actions.tsx`, where it moved.
It is not a guard test, and no guard or naming test was changed.

## Checks

- `npm run typecheck`: exit 0.
- `npx eslint --max-warnings 0` on every file of this task: exit 0.
- `npx vitest run components/mock-draft app/mock-draft lib/mock-draft components/toast.test.tsx guard naming`:
  exit 0, 163 files, 2694 tests.
- Engine and `cpu-rules` tests on their own: exit 0, 346 tests. No engine, pick route or
  `player-parts.tsx` change.
- The CSS was compiled to a scratch file and the tray's grid, edge and sticky classes are in it.

Not run, by the brief: full test suite, full lint, build, browser.

## Browser checklist

Night and day, at 360, 390, 768, 1024, 1280, 1440, 1920 wide, and 1366 by 768.

1. After the grant: save bottom, reload, then save wide, reload. Never drawn in the other place.
   A second browser shows the same choice. Block the request: the line shows and is heard once.
2. Tray widths 400, 440, and `min(760, content - 496)`. Board at least 472 px beside a side tray.
3. `scrollWidth <= clientWidth` in every state. The bottom tray touches both edges.
4. Row heights with a one line name: 109 (side 440), 129 (side 400, phone), 80 and 66 (table),
   each within 6 px. Table rows may be about 4 px taller: the tag line is 24 px.
5. Header is 52 px plus the 4 px edge. At side 440 the title and both buttons fit with no overlap,
   on and off turn. At 360 px the title, tag and Open fit.
6. First player at most 290 px under the tray's top at side 440, chips on one line.
7. "8,123", "WR100" and FINISH stay in their columns. A long ADP with "Should be there" at side 440
   is the tightest facts line.
8. Draft and Queue share a top and are 44 px tall. Queue a player, and press Draft: widths change by 0.
9. A turn starting, and a refusal, move a row by 0 px.
10. Table heading sticks right under the toolbar, with no gap and no row showing through.
11. Bottom half at 1366 by 768: count the rows in view. If under two, the tools line is what to shorten.
12. Each layout button by keyboard: focus stays on it, one line is heard.
13. Phone: closed 56 px. Opened from the top of the page, the clock, the team and the bottom bar are in
    view. A tap and a drag on the grip. Draft from it with the confirm step.
14. Phone: a NICE PICK panel over an open tray can be closed. A chat toast does not cover the clock.
15. Turn a tablet from 768 to 1024 with focus on Draft: focus is kept, nothing is said.
16. Reduced motion: no slide, and the page moves at once.
17. Draft tab at 1440: one line for the two buttons, and player names still have room.
