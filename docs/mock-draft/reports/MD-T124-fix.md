# MD-T124 fix: the results side

All 2 high, 8 medium and 10 low findings are settled. L10 and the sentence under the grade are
not code changes here, as explained below. Nothing was opened in a browser.

## High

- H1. Steals are ordered by gap divided by bar, then gap, then pick number (`compareSteals` in
  `lib/mock-draft/pick-value.ts`). It drives the stored list, the award, the results list, the
  best picks (and their fill) and the lamp tile. Tests: ranked 43 taken 85 beats ranked 182 taken
  229, and ranked 15 taken 39 beats it too. No version 3 result was stored before the fix: all
  seven stored results are version 2 (checked after it was done).
- H2. Best Drafter goes to grade rank 1, which follows the stored score. The metric is "Highest grade
  in the room, 95 out of 100". No grades, no award. While grades are switched off or cannot be read,
  it is dropped from the results page, the pictures and the public card, as it tells the grade. Old
  rooms are corrected when read. Tested over 8 simulated rooms, each with and without projections.

## Medium

- M1. `gap` only judges and orders. Every printed number is place minus rank (`placesPast`). The
  card's field is now `places`. `STEAL_RULE_WORDS` names Sleeper ADP and what is not counted.
- M2. Kickers and defenses are out of `place` and out of the ADP places. Tested with 24 drafted early.
- M3. The Bargain Bin Award counts the rounds whose best steal a team had, by our rule.
- M4. In the headline, results under version 3 lose the market sentence, and every result loses the
  "best moment" sentence. In the headline and the grade list, the market sentence is hidden
  when it contradicts the grade: "Picked up" for a team in the bottom half or under 50, "Paid" for one
  above both. The same line under the value part of the grade is hidden too. The shared text is unchanged.
- M5. The visible sentence has the figures. The chart's name only says what the picture is.
- M6. A filled RB cell has an ink edge and an `on-violet` center, on every heading.
- M7. The best steal is a wide band: 144 px photo, 36 px name (32 on a phone), the places at 96 px (72 on
  a phone). The other four are rows with a 72 px photo and a track from rank to place. The reader's own are
  violet.
- M8. Lamp is for steals alone, on the page, the public card and the tall picture. Other picks above
  the line are wash with an ink edge. The table and the chart's name say which are steals. The chart now
  names the same best pick as the headline. Spec P10 has the one line.

## Low

- L1, L2. The missing projections are said once, with grades off too, and in the older wording as well.
- L3. Each table control has its own name. The lineup chart uses the shared part.
- L4. The scrolling region has its own name.
- L5. Each award plate is watched by itself.
- L6. One memo map of rosters in the Teams view.
- L7. An old room with a short read of its picks throws, as `compute` does.
- L8. "Took players just before the biggest drop-offs".
- L9. Award titles are h3 on the public page.
- L10. Not changed: De'Von Achane falls in nearly every room. For the computer drafter's owner.

## Decisions where the brief was silent

- The Bargain Bin Award needs 2 rounds or more. With about one steal a round or fewer, one win would
  hand it to most of the room.
- A tie at the exact same top score goes to the team the grade list places 1st, so a team shown 2nd is
  never called the best drafter.
- An old room gets one of our three awards only if it had that award stored, since a missing one may
  have been switched off.

## Left open

- P23, average starter age: left for the live room build, as ruled.
- The shared sentence, for the owner. If it is reworded, the places are all in
  `lib/on-the-clock/draft-grade.ts`: lines 279 and 280 (the value sentence), 430 (future picks) and
  676 (best moment). Line 681 ("over the going rate") uses the same price. Stored reviews keep their old
  words. `marketContradicts` and `BEST_MOMENT` in `lib/mock-draft/grade-words.ts` match the
  present wording ("Picked up", "Paid", "Their best moment was") and must change with it.

## Files

New: in components/mock-draft/results, best-steal.tsx, steal-row.tsx, rank-track.tsx and steal-entry.ts.
Tests: components/mock-draft/visuals/lineup-row.test.tsx, components/mock-draft/teams/teams-view-rosters.test.tsx.

Changed:
- lib/mock-draft: pick-value.ts, draft-results.ts, draft-card.ts, grade-words.ts, server/finish-room.ts,
  server/read-results.ts, server/share-card.ts
- components/mock-draft/results: awards-panel, grade-list, headline-panel, lineup-chart, results-view,
  strengths, value-chart
- components/mock-draft/visuals: lineup-row, steal-tag, table-disclosure, use-first-view, value-columns
- components/mock-draft/teams/teams-view.tsx, components/mock-draft/share/draft-card-image.tsx and
  draft-card-page.tsx, app/mock-draft/[code]/results/page.tsx
- docs/mock-draft/design-spec-3.md (one line)
- The tests beside these. Three test fixtures went from stored version 2 to 3, because an old
  result with no saved picks is now refused: share-card.test.ts, app/draft-card/[token]/joined.test.tsx
  and app/api/mock-draft/snapshot-privacy.test.ts.

Database: no change. Two read only queries on the stored results.

## Checks

- The new tests were run before the code: 37 failed. They pass now.
- `npx tsc --noEmit -p .`: no errors.
- `npx eslint` on the folders above: no errors or warnings.
- `npx vitest run` on the brief's paths, app/mock-draft, and the guard and naming tests: 1,694 pass, 18
  fail. The 18 are in app/mock-draft/new/page.test.tsx (10), app/mock-draft/actions.test.ts (2) and
  lib/mock-draft/server/room-service.test.ts (6), the files another agent is editing.
- Both share pictures were drawn as real PNG files with test data and looked at.

## For the browser check

1. The best steal band at 360 px and desktop, both editions, and when it is the reader's own (violet).
2. The steal rows: a long name beside the tag, and the track in the day edition.
3. Value by pick: lamp against wash columns in the day edition.
4. The RB cell on the violet team heading, in the live room too.
5. Award plates on a phone: each wipes in as it is reached.
