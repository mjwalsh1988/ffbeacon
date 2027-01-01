# MD-T132 fix: the draft tray

Every finding of MD-T132-review.md is fixed. Sizes below were measured in Chrome, in a resized
popup on the dev server, in the test room ewiu2jkeea ("TEST tray fix").

## Findings

| # | Done | What changed |
|---|---|---|
| 1 | yes | Short Order and Supply buttons, "Back to the board" after the list, "Picks" chip. Further on a phone: the turn lines are in the header, and the chips, order and supply are under one Filters button that says how many are on |
| 2 | yes | Order and Supply on the search line in both table trays, one line table heading, half is 46dvh up to 400 px from 1024 and 50dvh up to 480 px on a tablet. A tablet has the turn lines in the header. The mark is beside the team from 1024 px at the bottom, so rows are 66 px |
| 3 | yes | No photo in the wide tray under 1366 px |
| 4 | yes | The rule in globals.css, left off disabled buttons |
| 5 | yes | The strip, the title row and the search line wrap under 360 px |
| 6 | differs | The review's gap alone was not enough: a value of 10,000 is 63 px wide and lay over the finish. The column is 64 px and the side tray is 452 px wide, not 440 |
| 7 | yes | gap-x-2 |
| 8 | yes | The page scrolls whenever the phone tray opens. It now scrolls until the foot of the tray is over the bar. Before, the last 24 px stayed under it |
| 9 | yes | Escape closes an open phone tray and focuses its button. A dialog, the NICE PICK panel or a tooltip goes first, and so do words in the search box. pick-moment.tsx now marks the key as used |
| 10 | yes | The last saved choice is kept in use-tray-layout.ts. A choice that failed to save is not kept |
| 11 | yes | The build report's first section |

Also fixed: the injury mark sat about 10 px too low and lay on the age. Card padding is 6 px, not 8.

## Whole players in view when the tray opens

| State | Screen | First player from the tray's top | Row | Whole rows | Before |
|---|---|---|---|---|---|
| Phone | 390 by 750 | 127 | 126 | 3 | 0 |
| Phone | 360 by 640 | 127 | 126 | 2 | not measured |
| Phone | 320 by 640 | 200 | 174 | 1 | not measured |
| Bottom, half | 1366 by 768 | 147 | 66 | 3 | not measured |
| Bottom, half | 1280 by 720 | 147 | 66 | 2 | not measured |
| Bottom, half | 1024 by 768 | 199 | 66 | 2 | not measured |
| Bottom, half | 768 by 900 | 199 | 81 | 3 | not measured |
| Side | 1280 by 720, 1366 by 768 | 276 | 106 | 2, from the sizes | 1 at 720, with the tools line already shortened |
| Side 400 | 1024 by 768 | 276 | 126 | 2, from the sizes | not measured |
| Wide | 1280 by 720 | 254 | 81 | 2, from the sizes | rows were taller than 109 by the review |
| Wide | 1366 by 768 | 254 | 81 | 3, from the sizes | not measured |

- "From the sizes": the tray's height less the top of the first player, over the row height. The page
  was not scrolled to where the whole side tray was on screen when rows were counted.
- 768 by 1024 was not measured, as this monitor gives at most 902 px. The tray is then 480 px tall, which
  leaves 281 px, so 3 rows.
- A phone was measured with scrollbars hidden, as a phone has none beside the page.
- No sideways scroll of the page or the tray at any size above. At 320 the last button ends at 308.
- Over the half tray the board keeps its 220 px (names and one round) at 1280 by 720 and 1366 by 768.
- On a real 1366 by 768 laptop the browser takes some of the height, so fewer rows show there.

Also seen in the browser: Escape with a player card open closes only the card, with an injury tooltip
only the tooltip, then the tray with focus on "Open draft tray" (key events sent by script).
Hover on Wider in the day edition is violet on white.

## Contrast of the tray header

Title, buttons, hover and focus use ink on the header fill. On turn: white on violet, and violet on
white on hover. Off turn: ink on the wash, hover included. Worked out from the tokens, all over 4.5 to 1.

## Tests added

use-tray-height.test.tsx (toast lift, bleed, sticky height), useTrayState at its limits, the page
scroll on Open, Escape and its layers, the Filters button, the order of the parts, the heading, the
photo, the mark's place, the value column, the last saved choice and the hover rule.
Existing tests changed for new sizes: 452 px, 46dvh, "Finish in 2026" and the phone's turn space.
No guard or naming test was changed. The new tests were not each run against the old code.

## Not verified

- The NICE PICK panel over an open phone tray in a browser (unit tests only).
- A turn starting while the tray is open. Paused and on turn have the same header height at 390 px.
- A real phone, and the browser's Back button.
- The last saved choice is per tab. Another account signing in without a page load would start from it.
