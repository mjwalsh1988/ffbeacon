# MD-T128 review: findings

No high findings. 2 medium, 6 low, and 2 failures outside this task.

## Medium

1. A live On The Clock draft compares a team with teams that have not been graded.
   - Where: `withRoomWords` and `buildReview`, lib/on-the-clock/draft-grade.ts lines 623 to 721.
   - Wrong: a team with no parts gets the placeholder score 50 (line 566). That 50 goes into the
     room average and into the counts of teams above and below.
   - Case, run through the real code: redraft, 12 teams, one pick made. The team that picked reads
     "C so far, 1st of 12 ... That scores 22% above the average draft in this room." No other team had
     picked. A team with no pick reads "C so far, 2nd of 12 ... That is close to the average draft in
     this room." With a poor first pick, the team that picked reads "23% below".
   - Stored drafts are not affected: none of the 474 stored grades lacks parts.
   - Fix: build `scores` for the comparison from grades with `components.length > 0`. For a grade with no
     parts, leave out the average sentence and say "Nothing to grade yet." after the opening. Keep the
     full team count for the "2nd of 12" opening. Add a test with `inProgress: true` and one pick.

2. The review can still contradict the grade through the lineup sentence.
   - Where: `agrees`, lib/on-the-clock/draft-grade.ts lines 685 to 693. Every part except value and trades
     counts as "close", so it is never left out. The comment above it says a low team is never praised and
     a high one is never blamed, which is not true.
   - Case, run through the real code: a 1st place team reads "That scores 40% above the average draft in
     this room ... Projects 80.0 points a week from their starting lineup, 12th in the league." The last
     place team reads "40% below ... 1st in the league."
   - In stored grades, 16 of 474 teams are in the top half and over the average with a bottom third
     lineup, and 11 are the reverse. The sentence shows when the lineup is one of the two biggest parts,
     so these are upper bounds.
   - An average team also loses its value sentence when value is clearly high or low, but keeps a lineup
     sentence of either kind. So the "furthest from average" part it is meant to lead with can go missing.
   - Fix: give `agrees` the side of every part from that part's own scores across the room
     (`roomSide(part.score, scores of the same key)`), and keep `tradesSide` for trades. When the whole
     draft is "close" or takes no side, leave nothing out. Correct the comment. Add a lineup case to the test.

## Low

3. The simulated room test cannot see finding 2. lib/draft-grading/room-words.test.ts lines 53 and 58 look
   only for the words above, ahead, below and behind, so "12th in the room" in a top team's review passes.
   Otherwise the wording tests are real: they check exact sentences, the old stored text, a tie across the
   middle and one very bad draft, and would fail without the code. Fix: also compare the lineup place in
   the review with the team's half of the room. Add cases for a live draft and a team with no parts.

4. "No other team has a pick to compare for value yet." is wrong in a finished draft, where "yet" promises
   more picks. lib/draft-grading/room-words.ts line 75. It needs a draft where one team alone has priced
   picks. Fix: "No other team has a pick to compare for value."

5. Tied teams get two different places in one review. The opening uses the stored rank, which splits a tie.
   The value sentence and the counts do not. Case: scores 70, 60, 60, 30. The third team opens "3rd of 4"
   and then reads "1 team scored higher and 1 team scored lower." Fix: when another team has the same
   score, say so: "1 team scored higher, 1 team scored the same and 1 team scored lower."

6. The comment on `mock_draft_picks.adp_as_of` (0484 line 27) reads as if the date belongs to the player's
   own ADP. It is one date for the whole pool: when the ADP of the players drafted first last moved
   (`adpDateOf`, lib/mock-draft/pool-loader.ts line 450). It is also null when no change was found, even if
   the ADP exists. The later comparison could misread it. The `pickPayload` comment in
   lib/mock-draft/server/room-pool.ts has the same problem. Fix: correct that comment, and in the next
   migration set the column comment to "The date the room's ADP list last changed, one date for the whole
   pool, not for this player. Null when no change was found."

7. `player_age` is the age when the draft started, not at the pick. The column comment says so, but item 30
   says "at the time". Only a room paused for a long time differs, and by that pause. Fix: none needed if the
   lead accepts it. The room shows the same age.

8. `npm run typecheck` is plain `tsc --noEmit` and sets no memory. The builder ran out at the default limit
   twice. My one run at the default limit finished, so it is near the limit and can fail at the gate.
   Fix: in package.json, `"typecheck": "node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit"`.
   `next build` also checks types, so watch it for the same failure.

## Failures outside this task

- lib/projections/raw-column-guard.test.ts fails: lib/mock-draft/pool-loader.ts (lines 73 to 75 and 361) and
  its test read the raw projected points columns. The builder did not report it; the file was
  saved at 00:04, around the end of that build, and is not on the builder's list. Fix: route the read
  through `loadAdjustedProjections` in lib/projections/read.ts. Do not add an allow-list entry.
- lib/mock-draft/page-links.test.ts fails on components/mock-draft/setup/room-creating.tsx, as the builder said.

## Checks run

- Vitest on the named paths plus guard, naming and migration tests: 2,364 pass, 2 fail (both above). The
  grading guard test passes, and its file was last saved about 5 hours before this task's files, so it
  was not touched here.
- ESLint on the reviewed files: clean.
- Types at 10 GB: one error, `StatLine` in components/mock-draft/draft/available-table.tsx. A later run at the
  default limit gave that one and lib/mock-draft/pick-moment.test.ts line 62. Neither file is in this task.
- Live database, read only: the three nullable columns and the check constraint are there, both function
  bodies match 0484 by md5, execute is for service_role (and the postgres owner) only, RLS is on with the one
  service role policy, and the table is in no realtime publication. lib/database.types.ts has the three columns.
- Every stored On The Clock value, future picks and trades sentence matches a pattern the code rewords.
- No stored pick has the new facts yet (0 of 1,599), so saving them on a real pick is still unproven.
- There is no redo in the code. Undo, remove and roll back delete the row.
