# MD-T128 fix: the review findings

Both medium and all six low findings are resolved. No database change. Nothing was opened in a browser.

## What changed

1. Teams with nothing graded are no longer compared. The average, the counts and each part's scores
   come from graded teams only. Such a team reads "Nothing to grade yet." (finished draft: "Nothing to
   grade."). The opening still counts every team.
2. Lineup contradiction. When the whole draft is above or below the room, every part's side comes from
   its own scores across the room, and trades keep `tradesSide`. A draft that is close or takes no side
   leaves nothing out.
   - Added to the reviewer's fix: a sentence that states a place ("12th in the league", "Ranks 9th of
     12") is also left out when that place is in the other half. A score can be close to its average,
     or take no side, and still rank there, so the score test alone does not meet the rule.
3. The room test now checks the stated places, and there are cases for a live draft and a team with no
   parts.
4. "No other team has a pick to compare for value." has no "yet".
5. Tied teams share one place: the saved order's split is replaced when a grade is made or read
   (`withRoomWords`), so the review and the grade list agree. The opening says "tied for 2nd of 4", the
   counts say "1 team scored the same", and the value sentence says "Tied for 2nd of 6". Nothing stored
   is changed. A first place tie now gives two teams rank 1. The awards still take the first one.
6. The ADP date is described as one date for the whole pool, null when no change was found, in
   `lib/mock-draft/types.ts` and `room-pool.ts`. The column comment in applied migration 0484 still
   reads the other way. No SQL was edited.
7. `room-pool.ts` says `player_age` is the age when the draft started.
8. `npm run typecheck` now runs with 8192 MB.

## Test changed

The simulated room test required "above" and "below" to match the grade in every review. Under the
reviewer's rule a close draft keeps a high or low value sentence, so the test now applies that only to
reviews that say the draft is above or below the average.

## Files

- lib/draft-grading/room-words.ts, room-words.test.ts
- lib/on-the-clock/draft-grade.ts
- lib/mock-draft/types.ts (comments), lib/mock-draft/server/room-pool.ts (comment)
- package.json (typecheck script)

`grade-words.ts`, `grade-list.tsx` and `results-view.tsx` needed no change.

## Checks

- Vitest on the grading, On The Clock and results paths, including the grading guard test: 956 pass.
- Broken on purpose, in memory with no file changed: 15 branches, and each one made a test fail. The
  scratch runner is deleted.
- Every stored grade, read only (40 rooms, 474 grades), through the new code: in the 424 reviews that
  say above or below, 0 parts on the other side, 0 places in the other half. No first place team shows a
  bottom half lineup. No "yet". The temporary test is deleted.
  - 7 reviews of middle teams (3rd to 7th) still show a lineup place in the top or bottom third. All are
    drafts the review calls close or only counts teams for, so no praise or blame is contradicted.
- `npm run typecheck` finishes. None of its 3 errors is in these files:
  `components/mock-draft/draft/available-table.tsx` (StatLine), `lib/mock-draft/pick-moment.test.ts`
  line 62, and `lib/mock-draft/pool-loader.ts` line 368 (`team` may be undefined).
- ESLint on the touched files: clean.
