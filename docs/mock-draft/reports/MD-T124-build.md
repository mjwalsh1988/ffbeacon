# MD-T124 build: the results side

Design spec: docs/mock-draft/design-spec-3.md, part 0, and the results page and share
card items of parts 1 and 2. Nothing here was seen in a browser. The two share pictures
were drawn as real PNG files with test data and looked at.

## Part 0, the steal rule

- New `lib/mock-draft/pick-value.ts` has the one rule: place against FF Beacon rank and
  against Sleeper ADP, the smaller of the two gaps for a steal, the larger for a reach,
  nothing when they disagree, rank alone with no ADP. The bar is 5 places, or 15 percent
  of the place, rounded up. Twice the bar is a big steal.
- Results are version 3. Every steal is stored, largest first, with place, rank, gap and big.
- Older rooms: `readStoredResults` drops the stored steals of versions 1 and 2 and works
  them out again from the saved picks, through the same function, by rank alone. This costs
  one more read of the picks for an old room. Nothing is written back.
- Tests with simulated rooms hold steals between 5 and 20 percent of picks. On the seven
  finished rooms in the database (read only query) the rule by rank gives about 9 to 14 percent.

## Results page

| Item | Done |
| --- | --- |
| F49, P9 awards and steals | Yes. Award plates, the reader's in lamp, then the five largest steals. Plates wipe in once per tab |
| F50 one rounding | Yes. Team scores and part scores both go through `shownScore` |
| F51 order | Yes. Headline, awards, value by pick, strengths, grades, lineups, board, teams, share, chat |
| F52, P8 headline | Yes. Grade, place blocks, score gauge, best three picks, review. A watcher gets "Best draft" |
| F53 (F7) board cut off | Yes. "Teams 1 to 8 of 12" with Previous and Next, only when teams are out of view |
| F54 buttons | Yes. Copy results and Go to chat look the same |
| F55 no projections | Yes. The section is left out and the grade text says it once |
| F56 own row | Yes, also in the lineup chart and both tables |
| F27 team headings | Yes. One box and padding for every team |
| P10 value by pick | Yes, with a team select and a table |
| P21 strengths | Yes, with a table |
| P22 score bars | Yes. The 50 to 60 average is marked under each bar |
| P23 team picture | Lineup row and grade letter, yes. Average starter age, no (see Skipped) |

## Share card

| Item | Done |
| --- | --- |
| F63, P24 wide | Yes. One lamp tile, "Steal of my draft". Grade panel 400 px with place blocks |
| F64, P24 tall | Yes. Award, steal and footer text 2 px larger, value columns above the lineup. The header went from 296 to 240 px. The spec says 220 to 180, but the code had 296, and 180 cannot hold a two line name |
| F65 one award | Yes. It shows what won it. With nothing beside it, the lineup takes the other half |
| F66 pick and value | Yes, at the top of the box |
| P25 public page | Yes. The headline panel replaces the three figures. Projected points are a line in it. "Value by pick" is a new section, since the tall picture shows it |

The sentence on the sharing switch now says the card shows how each pick compared with the
player's rank.

## Decisions where the spec was silent

- Kickers and defenses are never a steal or a reach. They still count as players drafted.
- "The Steal of the Draft" now comes from our rule too, because the engine's own winner could
  be a player who is not a steal. With no steals it is not given. If the award is switched
  off in the On The Clock settings it stays off.
- Two award lines used the engine's inflated totals, such as "+30,791 value over market". They
  now read "Most value for the picks they had" and "Most value from round 15 on".
- A shared award is one plate that names every winner.
- "Your own team is first everywhere" was read literally, so the grade list is the reader's
  team, then rank order.
- The best three picks are the team's steals, then the picks that lasted longest past their rank.
- The public page's "grade seen" mark in the browser does not hold the card's address.

## Skipped or left

- P23 average starter age: it is for the live room only, which is not this brief.
- F8, the board caption width: a live room fault, not in this brief.
- The grade review still says things like "28,185 points of value over the market price". That
  text comes from the engine On The Clock shares, and the spec says to leave its curve alone.
  The owner may want to decide on it, as it sits under the new headline.
- P6, marks on the board, belongs to the live room build. On results it should read the stored
  steals, not work them out by rank, or a new room could show two answers.

## Edited outside the folders the brief lists

Both are where the spec puts the fix, and both are shared with the live room:
`components/mock-draft/teams/teams-view.tsx` (F27, P23, so the live Teams view has the lineup
row too) and `components/mock-draft/board/board-view.tsx` (F53).
Also `lib/mock-draft/server/draw-card.tsx`, so that a steal on the bench has a photo.

## Files

New:
- lib/mock-draft/pick-value.ts, pick-value.test.ts
- lib/mock-draft/position-strength.ts, position-strength.test.ts
- components/mock-draft/results/headline-panel.tsx
- components/mock-draft/results/awards-panel.tsx, awards-panel.test.tsx
- components/mock-draft/results/value-chart.tsx, value-chart.test.tsx
- components/mock-draft/results/strengths.tsx, strengths.test.tsx
- components/mock-draft/visuals/lineup-row.tsx, place-blocks.tsx, score-gauge.tsx, steal-tag.tsx,
  table-disclosure.tsx, value-columns.tsx, use-first-view.ts, use-first-view.test.tsx
- components/mock-draft/board/use-visible-teams.ts, use-visible-teams.test.tsx

Changed:
- lib/mock-draft/draft-results.ts, draft-card.ts, draft-card-fixtures.ts and their tests
- lib/mock-draft/server/finish-room.ts, finish-room.test.ts, read-results.ts, draw-card.tsx
- components/mock-draft/results/results-view.tsx, grade-list.tsx and their tests,
  lineup-chart.tsx, results-fixtures.ts
- components/mock-draft/teams/teams-view.tsx
- components/mock-draft/board/board-view.tsx
- components/mock-draft/share/draft-card-image.tsx, draft-card-page.tsx, share-card-control.tsx,
  share-card-control.test.tsx
- app/mock-draft/[code]/results/page.tsx
- app/draft-card/[token]/page.test.tsx
- app/api/og/draft-card/[token]/route.test.tsx

## Database

No change and no migration. Read only queries on finished rooms.

## Checks

- `npx tsc --noEmit -p .`: no errors.
- `npx eslint` on the files above: no errors or warnings.
- The brief's tests with the guard and naming tests: 2,263 pass and 28 fail. The 28 are in six
  files this build did not touch: app/mock-draft/new/page.test.tsx, app/mock-draft/actions.test.ts,
  lib/mock-draft/server/room-service.test.ts, and the owner-controls, lobby and setup-form tests.
  They cover the removal and settings work that was being edited at the same time, and they need
  another run when it is done.
- The results address answers 200 on the dev server signed out. The signed in page was not opened.

## For the browser check

1. A finished room at 360 px and at desktop width, both editions. No sideways scroll outside the
   board and the strengths table.
2. The grade lands once, and the award plates wipe in once. Reload: no motion. Reduced motion: none.
3. Headline panel: a long player name beside the 72 px photo, and the steal tag on violet.
4. Value by pick: 20 columns at 335 px, the name over the best column, and the team select.
5. Strengths: the lamp bar against the wash bars in the day edition.
6. Board: Previous and Next at each end, on a phone and with 12 teams on a desktop.
7. Teams: all headings line up, the lineup row reads on violet, and the phone folds still work.
   Look at the live room's Teams view too.
8. A watcher's view, a room with grades switched off, and a version 2 room.
9. Both share pictures with real photos, from a room with long names and several steals.
10. The public card page, which needs a card turned on. Turn it off again after.
