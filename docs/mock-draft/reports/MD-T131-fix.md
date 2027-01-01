# MD-T131 fix: review findings on the beat rate "N/A"

## Findings
1. Done. The reason is hidden text inside the button after "N/A", and the aria-describedby and
   hidden span are gone. Spoken name: "N/A. {reason}". The bubble was already aria-hidden.
2. Done. The rookie or missed season phrase sits beside the beat rate, with the reviewer's classes.
3. Done. "fewer than 4 games with a projection, so there is no beat rate."
4. Done. The press area starts at the top of the figure on the stacked line (NaFigure fromTop).
5. Done. The weekly line draws beside an N/A on the stacked line and in the compare table.
6. Done. Tests for the confirm step, compare dialog, tray row and tooltip bubble.
7. Done for the desktop Draft list table only: its Finish cell says "Rookie" or "Missed 2026"
   (finishCellText in lib/mock-draft/stat-words.ts). No new control or tab stop.

## Decisions
- Finding 7 had no exact fix from the reviewer. The two short words are the smallest one. The
  stacked line, compare table and confirm step keep the full phrases.
- Because the reason is now real hidden text, it is also part of the row header text on the
  phone layout of the Draft list, which holds the stacked line.

## Files for the whole MD-T131 task
- components/mock-draft/tip-button.tsx (new)
- components/mock-draft/na-figure.tsx (new)
- components/mock-draft/na-figure.test.tsx (new)
- components/mock-draft/injury-flag.tsx
- components/mock-draft/player-parts.tsx
- components/mock-draft/board/tray-row.tsx
- components/mock-draft/draft/available-row.tsx
- components/mock-draft/draft/compare-dialog.tsx
- components/mock-draft/draft/draft-confirm.tsx
- lib/mock-draft/stat-words.ts
- lib/mock-draft/compare-rows.ts
- lib/mock-draft/stat-words.test.ts
- lib/mock-draft/draft-help.test.ts

## Checks
- npm run typecheck: exit 0
- npx eslint components/mock-draft lib/mock-draft --max-warnings 0: exit 0
- npx vitest run components/mock-draft lib/mock-draft guard naming: exit 0, 152 files, 2529 tests
- With the source fixes undone, 14 of the new or changed tests fail. Sources restored after.
- An earlier run of lint and tests failed in components/mock-draft/chat while another agent was
  editing those files. This task did not touch them.

## Not verified
Browser, real screen reader, touch device and the 360 px layout.
