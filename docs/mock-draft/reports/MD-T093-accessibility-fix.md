# MD-T093 accessibility fixes

All nine findings are fixed. Each has a test that failed before the fix. No database work.

## What changed, by finding

1. Queue Draft button: drawn for everyone but a watcher, blocked off the clock with the reason line attached and spoken on press. "Choose" when the owner picks for a team.
2. Blocked pick buttons: new ss-btn-waiting class (theme tokens, 1 px rule border, weight 500). Carried by DraftButton and by a new shared NotYetButton, so the list, card, queue, tray and phone sheets match.
3. High contrast: blocked ss-btn is GrayText.
4. Pick sending: every Draft press answers "Still sending your pick.", including a confirm that lands late. The sending button is marked unavailable.
5. Owner controls: a blocked row shows its reason and describes the button with it. Where the help already is the reason, it is written once.
6. Pause and Resume: marked unavailable while saving and say "Saving.". Other owner control presses during a request now say it too.
7. Admin switch: named "Mock drafts". Only that name changed in the settings manager.
8. Room code: the visible error is no longer an alert. A hidden alert is filled only when focus is already in the box.
9. Draft card title: spoken grade ("B plus").

## Where the reviewer's fix was adjusted

- 4: a press on the sending button is answered inside DraftButton; other buttons are answered by the list and card handlers.
- 5: the reviewer's code would have written "No picks have been made yet." twice under Undo.
- 9: the review suggested dropping the grade from the page title. The brief said to spell it. The title helper draftCardTitle is in lib/mock-draft/draft-card.ts, which the grading guard allows to use spokenGrade. The same title is used for the link preview titles.

## Files

- app/globals.css
- app/admin/mock-draft/mock-draft-settings-manager.tsx
- app/draft-card/[token]/page.tsx and page.test.tsx
- app/tools/mock-draft/join-form.tsx and join-form.test.tsx
- lib/mock-draft/draft-card.ts
- components/mock-draft/player-parts.tsx and player-parts.test.tsx
- components/mock-draft/player-card.tsx and player-card.test.tsx
- components/mock-draft/board/draft-tray.tsx
- components/mock-draft/draft/available-table.tsx, queue-panel.tsx, reason-line.tsx, use-draft-step.tsx, draft-view.test.tsx
- components/mock-draft/owner/owner-controls.tsx
- components/mock-draft/room/room-header.tsx
- components/mock-draft/md-t093-accessibility.test.tsx (new)

## Checks

- npx tsc --noEmit -p .: clean.
- npx eslint on the touched folders and files: clean.
- vitest (mock draft, draft card, grading, draft-card, guard and naming): 89 files, 959 tests passed.

## For a browser check (none was run)

- Off the clock, night and day: Draft, Choose and Not yet look clearly quieter than Queue beside them, and the text stays readable, in the list, player card, side queue, board tray and phone queue sheet.
- Phone queue sheet: put focus on a queue Draft button and let the clock run out. Focus stays on it and the reason is read on press.
- Windows high contrast: blocked buttons are gray.
- NVDA: wrong room code read once, both from the Join room button and from Enter in the box. Draft card title reads the grade with plus or minus.
