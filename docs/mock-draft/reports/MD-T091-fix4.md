MD-T091 fix 4 (2027-01-01)

Every item in MD-T091-fix3-review.md and MD-T091-browser4.md that the brief listed is done. No database change, no stored room data changed, no room created.

HOW THE HEIGHTS WERE MEASURED

The real components (clock band, turn squares, stamp, draft view) were drawn to static HTML with the site's own stylesheet and measured in Chrome in frames of 360, 376, 390, 430, 640, 768, 1024, 1280 and 1524 px. Nine states at each width: waiting with no picks, waiting, waiting with a run and thin positions, the reader's turn with 0, 1, 2, 3 and 6 queued players at risk, and back to back turns. useHeldHeight does not run in static HTML, so this measured the reserved space by itself.
Result: the search box and the table were at one position in all nine states, at every width.
This was not a live draft. The dev room was finished and no new one was made. The temporary test file, server and browser tab are gone.

1. PHONE, THE LIST STAYS STILL AS THE TURN STARTS
- Warning box: one name under 1280 px, three side by side from 1280. The count line says "Here is the first." when there are more.
- CHANGED FROM THE BRIEF: the box is 120 px on a phone, where the brief said 112. Measured, two lines of words, the name row and the padding take 119. From sm it is 96.
- "If you wait" has its own space by the buttons, there before the turn too. "You pick again" has two lines kept.
- Clock band: its words changed height between a computer's turn and the reader's. On a phone the line under the message now has the full width, both keep two lines, and "Picking" is 18 px. An instant computer keeps the space of the time bar.
- Best available card: least heights on a phone for the name, details and figures. use-held-height.ts keeps the card and the band's words at the tallest they have been on that screen width.
- LIMIT: a name or card taller than the reserved space moves the list once, the first time it is shown. After that the height is held.

2. THE "DRAFTED" STAMP
It is in the free right end of the row of turn squares, 16 px on a phone and 20 px from sm. At 360 px: last square ends at x 260 (reader's turn), stamp starts at 269; digits end at y 52 and the stamp is below them. Clear of digits, squares and time bar at every width measured.

3. DESKTOP, THE 47 PX JUMP
Cause, from the code and measured sizes (not watched live): when 5 of the last 8 picks were one position, the "Run on" tag made the strip too wide for the heading row, and it wrapped to a new line of 35.5 px plus a 12 px gap. The strip now has a row of its own at a fixed height, also before the first pick. Position buttons keep room for "Running thin" on narrow screens.

4. STEALS
- The ranking is unchanged. The list was already in the right order, and the measure behind it was missing.
- Each steal now says "2.4 times the steal mark" beside its places. The best steal has 2.4 as its large figure with "26 places past his rank" under it. A sentence under the steal rule explains the order.
- The same measure is in best picks, the value chart summary and table, the share page and both pictures ("2.4x steal mark").
- Checked on the results page of uxkq99hs2y and both its pictures: 2.4, 1.6, 1.4, 1.3 (the 35 place steal), 1.2.

5. LOWS
- Version 3 results with a tie name every tied team on read, through withOurAwards. Nothing stored changes, and an award that was switched off stays off.
- The "Remove" hover look needs hover and a fine pointer. Keyboard focus still shows it.
- The three missing tests are in, with tests for the reserved heights, the run strip row, the time bar space and the order of steals.

KEPT AS IT WAS
Queue button wording, the steal rule, ss-btn-waiting, autopick, and every function the auto pick engine calls. pick-value.ts gained timesMark, markWords and STEAL_ORDER_WORDS only.

CHECKS
- npm run typecheck: exit 0
- eslint on the eight folders, --max-warnings 0: exit 0
- vitest on the six folders with the guard and naming tests: exit 0, 164 files, 2648 tests
- Engine tests (cpu, cpu-rules, simulation, advance): exit 0, 12 files, 434 tests

NOT CHECKED
A live draft after these changes, a real phone, a real screen reader.

FILES
app/globals.css
app/draft-card/[token]/page.test.tsx
components/mock-draft/use-held-height.ts (new)
components/mock-draft/player-parts.test.tsx
components/mock-draft/draft/draft-body.tsx
components/mock-draft/draft/draft-reads.test.tsx
components/mock-draft/draft/risk-line.tsx
components/mock-draft/draft/run-strip.tsx
components/mock-draft/draft/spotlight-card.tsx
components/mock-draft/draft/supply-strip.tsx
components/mock-draft/room/clock-band.tsx
components/mock-draft/room/clock-band.test.tsx
components/mock-draft/room/pick-moment.tsx
components/mock-draft/room/pick-moment.test.tsx
components/mock-draft/results/awards-panel.tsx
components/mock-draft/results/awards-panel.test.tsx
components/mock-draft/results/best-steal.tsx
components/mock-draft/results/headline-panel.tsx
components/mock-draft/results/results-view.tsx
components/mock-draft/results/steal-row.tsx
components/mock-draft/results/value-chart.tsx
components/mock-draft/results/value-chart.test.tsx
components/mock-draft/share/draft-card-image.tsx
components/mock-draft/share/draft-card-page.tsx
components/mock-draft/visuals/steal-tag.tsx
components/mock-draft/visuals/value-columns.tsx
lib/mock-draft/draft-card.ts
lib/mock-draft/draft-card.test.ts
lib/mock-draft/draft-results.ts (comment only)
lib/mock-draft/pick-value.ts
lib/mock-draft/pick-value.test.ts
lib/mock-draft/server/finish-room.ts
lib/mock-draft/server/finish-room.test.ts
docs/mock-draft/reports/MD-T091-fix4.md (new)
