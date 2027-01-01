# MD-T128 build: the review sentence, and two facts saved with every pick

Both tasks of plan 21.4 item 30 are done. Migration 0484 is applied. The past mocks comparison is
not built. Nothing was opened in a browser.

## Task 1: the written review

### Old and new, side by side

A real finished room (8m54xgkgf1, 12 teams, value only). "New" is what the code now gives for its
stored scores.

Good, 1st:
- Old: "A+, 1st of 12 in the room. Picked up 31,678 points of value over the market price of their 20
  priced picks. Their best moment was Trey McBride at pick 24, worth 3,950 more than that slot usually
  costs."
- New: "A+, 1st of 12 in the room. That scores 56% above the average draft in this room. Ranks 1st of 12
  for the value of their picks, above the room average. Their best pick for value was Trey McBride at
  pick 24."

Average, 6th:
- Old: "C, 6th of 12 in the room. Picked up 26,173 points of value over the market price of their 20
  priced picks. Their best moment was Justin Jefferson at pick 12, worth 3,681 more than that slot
  usually costs."
- New: "C, 6th of 12 in the room. 5 teams scored higher and 6 teams scored lower. Ranks 6th of 12 for the
  value of their picks. Their best pick for value was Justin Jefferson at pick 12."

Poor, 12th:
- Old: "D, 12th of 12 in the room. Picked up 23,214 points of value over the market price of their 20
  priced picks. Their best moment was Caleb Williams at pick 28, worth 2,561 more than that slot usually
  costs."
- New: "D, 12th of 12 in the room. That scores 42% below the average draft in this room. Ranks 12th of 12
  for the value of their picks, below the room average. Their best pick for value was Caleb Williams at
  pick 28."

Other sentences:
- Within 3 percent of the average: "That is close to the average draft in this room."
- Future picks. Old: "Holds 2 future picks worth 3,129, 5% of everything they own." New: "Holds 2 future
  picks, 5% of the value of their whole team."
- Trades (On The Clock only). Old: "Came out 1,500 points ahead across 1 trade." New: "Came out ahead on
  value across 1 trade."
- Worst pick. Old: "The one to argue about is Matthew Golden at pick 8, 340 over the going rate." New: "The
  one to argue about is Matthew Golden at pick 8, a spot that was worth more than the player."

### How it works

- The sentences are in the new `lib/draft-grading/room-words.ts`. `withRoomWords` in
  `lib/on-the-clock/draft-grade.ts` puts the review together for both tools.
- The percent compares the team's score out of 100 with the room's average score.
- "Above" is said only when the score is over the average and more teams are below than above. "Below" is
  the mirror of that. When the two disagree, as for the 6th team above, the sentence only counts teams.
- Inside the review, a value or trade sentence that takes the other side from the grade is left out. It
  still shows in the list of parts, under that part's own score. So a low team with good value can show
  "Ranks 3rd of 12 for the value of their picks, above the room average" beside that part, but never in
  its review.
- Scores, letters, ranks and weights did not change, so the grade version stays 2.

### Hiding removed

`marketContradicts`, `listReview` and the `olderResults` flag are gone, and the grade list shows every
part's sentence. The headline still leaves out the best pick sentence, for its other reason: the three best
picks stand beside it and go by another rule.

The proof is in `room-words.test.ts`: 18 simulated 12 team rooms (with and without projections, with and
without rookie picks). Any review with "above" or "ahead" is in the top half and over the average, and any
with "below" or "behind" is in the bottom half and under it. This test caught one real case while it was
written: two teams tied across the middle. They now get the sentence that counts teams.

### Stored older results

They are reworded when read, in both tools, by the same code. The stored scores are enough. Nothing stored
was changed. A stored grade with no parts keeps its old text.

## Task 2: draft position and age with every pick

- The table `mock_draft_picks` has three new nullable columns: `adp`, `adp_as_of` (the date that ADP last
  changed, as the pool has it) and `player_age` (years with the fraction).
- `pickPayload` in `lib/mock-draft/server/room-pool.ts` builds what is saved, from the room's frozen pool
  and never from the request. Member, owner, computer, timer and corrected picks all use it.
- Null when the pool has no value, never zero. Always null for a rookie pick.
- A corrected pick takes all three from the new player. Undo, remove and roll back delete the row.
- The age is the one in the pool, which is frozen when the draft starts. A room paused for months
  would keep the age from its start.
- The pool stores no name for the ADP market, so only the date is kept.
- The browser is not sent the new columns. The later comparison must add them to `PICK_COLUMNS` in `rows.ts`.

### Applied to the database

Migration `0484_mock_draft_pick_facts.sql`: the three columns, one check constraint (no zero, no date
without an ADP, nothing on a rookie pick), column comments, and new bodies for `mock_draft_commit_pick`
and `mock_draft_change_pick` with the same arguments. Nothing was dropped and no row was changed.

- Before applying, the same change was run on the one paused room in a transaction that ended in an error
  on purpose, so nothing stayed. Results: an owner pick saved 12.4, 2026-12-28 and 24.61; a caller without
  the new keys still worked and saved null; a changed pick took the new player's facts; undo removed the
  row; a zero ADP was refused. Member, computer and timer picks use the same insert but were not run there.
- After applying: the function bodies match the file exactly (md5), execute is for service_role only, RLS is
  on with the one service role policy, and the paused room is still at pick 10.
- `lib/database.types.ts` was regenerated. The only difference is the three columns.
- Picks made before this stay null. No pick has been made with the new code on the live database yet.

## Files

New:
- lib/draft-grading/room-words.ts and room-words.test.ts
- supabase/migrations/0484_mock_draft_pick_facts.sql

Changed:
- lib/on-the-clock: draft-grade.ts, draft-snapshot.ts
- lib/mock-draft: grade-words.ts, draft-results.test.ts
- lib/mock-draft/server: finish-room.ts, read-results.ts, room-pool.ts, picks.ts, advance.ts, and the
  tests finish-room.test.ts, picks.test.ts, advance.test.ts
- lib/database.types.ts
- Outside the files the brief named, because the hiding and the reading of old grades were there:
  components/mock-draft/results/grade-list.tsx and results-view.tsx with their tests,
  app/mock-draft/[code]/results/page.tsx (one line) and lib/on-the-clock/draft-snapshot.ts

## Checks

- The pick tests were run before the code: 4 failed, and they pass now. The wording tests were written
  with the code, so they were not seen failing first.
- `npx eslint` on the files touched: clean.
- `npx vitest run` on the brief's paths, the guard, naming and migration tests: 2,885 pass, 1 fails. The
  failure is `lib/mock-draft/page-links.test.ts`: the other agent's new
  `components/mock-draft/setup/room-creating.tsx` links to /tools/mock-draft and is not in that list yet.
- `npx tsc --noEmit -p .` was clean after the types were regenerated. Two later runs ran out of memory at
  the default 4 GB. With a 10 GB limit it finishes with one error, in the other agent's
  `components/mock-draft/draft/available-table.tsx` (a missing `StatLine` export). The lead should watch for
  the memory failure at the gate.
