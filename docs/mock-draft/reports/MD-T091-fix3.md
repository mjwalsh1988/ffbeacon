# MD-T091 fix 3: the queue button, browser pass 3, and two checks it could not make

No database change. No function the auto pick engine calls was changed.

## Task 1, the queue button

One shared component, `QueueButton` in `player-parts.tsx`, used everywhere.

- Not queued: "+ Queue", plus sign hidden from screen readers, spoken "Add [name] to queue".
- Queued: check mark (hidden) and "Queued", spoken "Queued. Press to remove [name] from queue."
- Queued, on mouse hover or keyboard focus: "Remove" in flare red. The spoken name does not change. No hover style on a touch screen. No motion.
- All three labels share one grid cell, so the width is fixed. Both states measured at the same width in headless Chrome.
- The player card's button used to change the queue silently. It now says it once, like the rows.
- Literal reading of the plan: right after a press that queues a player, a pointer or keyboard focus still on the button shows "Remove" at once.

## Task 2, browser pass 3

1. "Should be there" touching the finish figure. Cause: the small meter's `1fr` columns counted as almost no width. Fixed in `gone-mark.tsx`, with a fixed Next pick column and Draft above Queue from 1280 px. Measured at list widths for windows of 1100, 1300 and 1524, and at 360: nothing touches.
2. Best value pick. The review sentence and the Best picks list now both come from `teamBestPicks` in `pick-value.ts`, reading the stored steals.
3. Back to back turns. The turn message now starts "You drafted X."
4. Landing art. The picture column is wider and no longer clips. Seen whole at 1300 (night) and 340 wide (day).
5. Ties. "Tied for 1st of 12" in the headline, grade list, review, share card and share image. Every team with the top score gets Best Drafter. The review sentence names its subject and no longer repeats the place.
6. Breadcrumb. Mock Draft, Draft room, Results. The code is never shown.
7. Share switch text lists grade, place and projected points only when the card has them.
8. Teams view. "Average starter age" is left out when the win now meter shows the team age. The header offset came from the "(You)" line height.
9. Lineup cells. One row up to 10 spots, otherwise two even rows.
10. Room layout.
   - The pick panel hangs below the view links and on the left from 1024 px, clear of the queue.
   - The Drafted stamp is above the progress bar, and left of the clock from 640 px.
   - The list no longer moves as a turn starts: the queue warning has a box of constant height with a quiet line in it before the turn, "You pick again in" shares the turn line, and "If you wait" sits by the card's buttons.
   - A finished room has one link to the results, in the clock band.
11. Compare says "[name] taken out of the comparison." once. Market words read "About the same, up 131 in 30 days" or "No change in 30 days".
12. Focus on the page body after a draft. Focus now moves before paint when the drafted row goes.

## Task 3

- Nice pick panel: closes by Escape and by its button, never takes focus, gives focus back if it was on the button. The button is now named "Close Nice pick" (or Robbery). A screen reader finds the title, the player, the facts and that one button. The stamp art is hidden. Tests cover each of these.
- Remove a person: wording was right (names the person, says it is permanent). Nothing was spoken after it worked. It now says "[name] was removed from the room." once, and nothing when it failed. Focus goes to the dialog heading when the button goes. The lobby version was read and needed no change.
- Mute: the button did not say who. It now reads "Mute in this room: [name]". Focus stays on it.

## Decisions where the plan was silent

- The queue warning box is always there for a person with a team, with an explanation line when it has nobody to name. This is new visible copy.
- A tie for the top score gives Best Drafter to each tied team.

## Known limits

- On a phone the Drafted stamp still covers the lower part of the clock digits while it shows. It clears the progress bar.
- On a phone, or with three long names, the warning box can grow past its set height, so the list can still move there. Any at-risk players beyond three add one more line.
- Rooms already finished keep the single Best Drafter award they were saved with. `finish-room.ts` belongs to the other agent.
- The My drafts list shows a rank without saying tied. Also the other agent's.

## Checks

- `tsc --noEmit -p .`: no errors.
- eslint on the folders below: no errors, no warnings.
- vitest on mock draft, draft grading, on the clock, breadcrumbs, draft card, share images, and the guard and naming tests: 246 files, 3592 tests, all passed.
- Tests were added or updated for the findings, except 4 (art), the header offset in 8 and the stamp position in 10, which were checked by picture only. The new tests were mostly written after the fixes and were not each run against the old code.
- Not run: the live room in a browser, the share image rendered with the smaller tied text, the exact position of the pick panel, a real screen reader, the build.

## A last browser look should confirm

- The queue button: hover, Tab, and press in both editions, in a row, a card and the spotlight.
- The pick panel at 1100 and 1524 px: tabs and queue buttons can be pressed while it shows.
- The list stays still as a turn starts, at 1280 px and up, with an empty queue and with one to three players at risk.
- A tied team's share image: the place stays on one line.
- After drafting, `document.activeElement` is never the body.
- Removing and muting a second person: one announcement, focus kept.

## Files touched

Shared and other folders:
- app/globals.css
- app/tools/mock-draft/room-features.tsx
- lib/breadcrumbs.ts, breadcrumbs.test.ts
- lib/draft-grading/room-words.ts, room-words.test.ts
- lib/on-the-clock/draft-grade.ts

lib/mock-draft:
- announce-lines.ts, announce-lines.test.ts
- draft-card.ts, draft-card.test.ts
- draft-results.ts, draft-results.test.ts
- grade-words.ts, pick-value.ts
- market-words.ts, market-words.test.ts

components/mock-draft:
- player-parts.tsx, player-parts.test.tsx, player-card.test.tsx
- member-card.tsx, member-card.test.tsx
- draft/available-row.tsx, available-table.tsx, compare-dialog.tsx, draft-body.tsx, draft-view.tsx, queue-panel.tsx, risk-line.tsx, spotlight-card.tsx, use-draft-step.tsx
- draft/draft-help.test.tsx, draft-reads.test.tsx, draft-view.test.tsx
- owner/owner-controls.tsx, owner-controls.test.tsx
- results/results-view.tsx, grade-list.tsx, headline-panel.tsx, strengths.tsx, results-view.test.tsx, grade-list.test.tsx
- room/pick-moment.tsx, room-shell.tsx, pick-moment.test.tsx, room-client.test.tsx
- share/draft-card-image.tsx, draft-card-page.tsx, share-card-control.tsx, share-card-control.test.tsx
- teams/teams-view.tsx, teams-view.test.tsx
- visuals/gone-mark.tsx, lineup-row.tsx, lineup-row.test.tsx
