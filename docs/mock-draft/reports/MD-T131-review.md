# MD-T131 review: beat rate "N/A" in tight cells

No high findings. Fix 1, 2 and 3 before launch. 4 is a small fix in the same lines. 5 to 7 are optional.

## Findings

1. MEDIUM, must fix. components/mock-draft/na-figure.tsx:25-39. The reason is only an
   aria-describedby. Screen readers commonly read that when the button takes focus by Tab, but
   not when the reader arrows through the list or moves cell to cell in the table.
   Failure case: the owner moves down the Beat rate column with table keys and hears "N/A,
   button" with no reason. They asked for the full description to be read. (From general screen
   reader behavior, not tested here with a real one.)
   Fix: put the reason in the button's own text and drop the description, so it is in the name
   in every reading mode and is said once:
   - remove useId, aria-describedby and the hidden span
   - children: N/A followed by <span className="sr-only">{`. ${note}`}</span>
   "N/A" is still one text node, and the added text is not a second copy of it. The bubble is
   already aria-hidden. The tests that match textContent === "N/A" and use description() must
   then read the name. In the confirm step the reason becomes part of the dialog's description,
   one added sentence when it opens, which is acceptable.

2. MEDIUM, must fix. components/mock-draft/player-parts.tsx:176-201. Rookie and "did not play"
   rows lay out badly. The finish phrase is col-span-full with no row, and the beat rate is now a
   figure pinned to a row (row 1 column 3 in the tray, row 2 column 2 on a phone in the Draft
   list). The grid places the pinned item first and pushes the phrase below it.
   Failure case: tray row for a rookie shows an empty left side with "N/A beat rate" on the
   right, then "Rookie, no games yet" on the next line. The row is taller than before the
   change, and the visual order is the reverse of the reading order.
   Fix: when the stats have a missingReason, place the one phrase beside the figure:
   without lead "col-start-1 col-span-2 row-start-1"; with lead
   "col-start-2 row-start-1 sm:col-span-2". Keep col-span-full for the other phrases.
   (Worked out from the classes, not seen in a browser.)

3. MEDIUM, must fix (one string). lib/mock-draft/stat-words.ts:55. "He did not play in 2026 and
   has too few games to measure a beat rate" can be untrue. The beat rate counts only games the
   chosen projection source covered, and the FF Beacon source has 2026 only.
   Failure case: a ten year veteran who missed 2026 is said to have too few games.
   Fix: `He did not play in ${stats.season} and has fewer than ${MIN_GRADED_WEEKS} games with a
   projection, so there is no beat rate.` Update the two expectations in stat-words.test.ts.

4. LOW, fix with 2. na-figure.tsx:32 in components/mock-draft/board/tray-row.tsx. The 44 px press
   area is centered on a 20 px line, so it reaches 12 px up. In the docked and phone tray the
   stats sit directly under the name row, so it covers the bottom 12 px of a long name's button
   or of an injury flag above it. A tap there opens the wrong thing.
   Fix: in StatCells pass a class that starts the area at the top of the figure:
   before:top-0 before:translate-y-0 in place of before:top-1/2 before:-translate-y-1/2 (a prop,
   since two competing classes would not override reliably). It then covers the 20 px figure,
   the 16 px "beat rate" label and the 8 px row padding. By the widths it does not reach the
   Draft or Queue button at 360 px (columns are about 52 px) and adds no row height.

5. LOW. player-parts.tsx:194 and compare-dialog.tsx:110. The small weekly line is hidden beside
   an N/A, but the desktop cell still draws it (available-row.tsx:173). A player with 2 or 3
   graded games lost that drawing on the phone, tray and compare table only.
   Fix: remove the two "no note" conditions. BeatLine already draws nothing under 2 games.

6. LOW. na-figure.test.tsx. Nothing renders the confirm step, the compare dialog or a tray row
   with a missing figure, and nothing opens the bubble from an N/A. Removing NaFigure from
   draft-confirm.tsx or compare-dialog.tsx, or rowId from tray-row.tsx, leaves every test green.
   Fix: one render test for each, and one that focuses the N/A, finds the bubble, and closes it
   with Escape.

7. LOW, outside the request. The desktop Finish cell still holds "Rookie, no games yet" and "Did
   not play in 2026", which are as long as the phrase the owner disliked. Consider in the tray
   and table redesign.

## Rulings asked for

- Button or plain cell: keep the button. Read-only count of players with no beat rate, by FF
  Beacon rank, over all formats (range covers both projection sources):
  top 50: 0 to 2. Top 100: 0 to 2. Ranks 101 to 200: 0 to 9. Ranks 201 to 300: 2 to 19.
  The list shows 10 rows, then 25 more per press, and each row already has 2 to 4 stops.
  In the offseason a new rookie class has no games. This year's class is 6 to 14 of the top 100
  and 22 to 30 of the top 200, so expect about 1 row in 7. Only the Rookies filter would have
  one on every row.
  A plain cell would save those stops, but a sighted keyboard or touch user would have no way to
  open the tooltip. With finding 1 fixed, the button also reads properly without focus.
- Tooltip, from the code: opens on hover, focus and tap; Escape closes it and goes no further;
  the pointer can move onto it; it stays until dismissed; drawn on the body at z 80, so the tray
  and the confirm step (z 70) do not clip or cover it; kept 8 px inside a 360 px screen.
- Said twice: no. The bubble is aria-hidden and the description span is hidden.
- "He": matches existing copy in this feature ("He would start at WR2", "how often he scored").
  All 32 defenses have a beat rate, so "He" is not reached for a defense today.
- Injury flag: same name, size, row attributes and behavior. Its tests are unchanged and pass.
  The differences are the bubble's z-index (60 to 80) and an explicit font-sans.
- Sorting and filtering: orderings.ts does not use beat rate. The compare table's Best mark
  reads the raw figure, which is null when missing. No real figure is replaced by N/A.
- Tests: by reading, the new cases fail without the change, except "leaves a real figure as it
  was", which is a regression guard. No scratch copy was broken to prove it.

## Checks

- npm run typecheck: no errors
- npx eslint components/mock-draft lib/mock-draft --max-warnings 0: no errors or warnings
- npx vitest run components/mock-draft lib/mock-draft guard naming: 150 files, 2502 tests, all pass

Not verified: browser, real screen reader, touch, 360 px layout.
