# MD-T130 and MD-T127 review

High: 0. Medium: 2. Low: 11. By reading, tests and read-only queries. No browser, no screen reader,
and no two creates at the same moment were run.

## Part A, MD-T130

### M1. Medium. "No grade to show." is said for drafts that were never graded yet

- Where: `lib/mock-draft/server/finish-room.ts`, `readTeamGrades`; `app/tools/mock-draft/room-row.tsx`.
- Wrong: a finished room with no stored results (`results` is null) gets `null`, the same as a room
  whose results are stored with no grades. The two differ. Opening the results page works the grades
  out when none are stored (`read-results.ts` calls `finishRoom`).
- Failure case: the work after the last pick fails or is still running. The list says "No grade to
  show.", the member opens the results, and a grade is there. When the player pool is gone too, the
  results page says "Grades could not be loaded", so the two pages disagree. The live database has 2
  finished rooms of 11 with no stored results, and none with results but no grades.
- Fix: in `readTeamGrades`, `if (version === null) continue;` before the version check, so the room is
  left out and the list says nothing. Change the comment over it, and add a test with null results.
- Copy: for results stored with no grades, use the sense of the results page. "No grade to show." does
  not say why. Rewrite: "This draft was not graded."

### L1. Low. The grading guard does not see the new letter reader

- Where: `finish-room.ts`, `.map(({ letter, rank }) => ...)`; `room-row.tsx`, `<Grade {...grade} />`.
- The one grading path is kept today: the letter goes through `withCurrentLetter` in the same function,
  ranks through `withRoomWords`, and the page uses `GradeLetter`. Both files read a letter in a way
  the guard's `.letter` check misses, so a later change that skips `withCurrentLetter` here would not
  fail that check.
- Fix, with no guard edit: move the picking into `lib/on-the-clock/draft-grade.ts`, which the guard
  already lists, as `teamGradeOf(grades, rosterId)` that returns
  `{ letter: grade.letter, rank: grade.rank }` or null, and call it from `readTeamGrades`. Do not write
  `.letter` in finish-room.ts: that would need a new list entry.
- What is left: `room-row.tsx` still passes a letter the guard does not see. Making the guard name it
  needs a list entry, which the project rules do not allow without the owner.

### L2. Low. A tie is not named in the list

- Where: `room-row.tsx`, the place line; `TeamGrade` in `finish-room.ts`.
- Failure case: two teams share third. The results page says it is a tie through `placeOf`, and the list
  says "3rd of 12 teams."
- Fix: add `tied: boolean` to `TeamGrade`, set with `isTied` from `lib/mock-draft/grade-words.ts`, and
  draw the line with `placeOf(rank, teams, tied)`, as `headline-panel.tsx` does.

### L3. Low. Handing over a room can still pass the open rooms limit

- Where: `lib/mock-draft/server/room-controls.ts`, `handOverRoom`. Its comment admits it for two
  hand-overs. A create racing a hand-over does it too.
- Failure case: a member one below the limit creates a room while another owner hands them one. The
  hand-over counted before the create saved, so both pass and the member is one over.
- Fix: pass the limit in `p_options`. In `mock_draft_int_hand_over`, take the same
  `pg_advisory_xact_lock` on the receiver, count, and answer `too_many_rooms`. This cannot deadlock with
  create: create takes that lock and then only inserts a new room, so it never waits for a room row that
  a hand-over holds. Two creates, and a create beside a close, are safe now. At worst a create that
  lands just before a close commits is refused.

### L4. Low. The function does not check that every setting was sent

- Where: `0485_mock_draft_create_room.sql`. `mock_draft_edit_lobby` (0472) raises when a key is missing.
  This one does not, and two of the columns allow null.
- Failure case: a later rename of `pickTimerSeconds` in the code. Every new room is saved with no timer
  and nothing fails. Today's code sends every key.
- Fix: in the next migration, the same `p_settings ?& array[...]` check with `draftKind` added, and raise.

## Part B, MD-T127

### M2. Medium. On a narrow phone the page jumps by itself when the sample draft ends

- Where: `app/tools/mock-draft/sample-board.tsx`, the button in the caption.
- Wrong: the caption wraps (`flex-wrap`, text at least 192 px). The button goes from "Pause" to the wider
  "Play again" when the drawing ends. By my arithmetic from the class sizes, at 360 px the row has about
  290 px: "Pause" needs about 277 and fits, "Play again" needs about 309 and drops to a second line.
- Failure case: a reader at 360 px is reading or about to press "Join room" 7 seconds after the page
  opens, and everything below moves down about 56 px.
- Fix: a fixed width for the button, `w-28`, so the row is laid out the same for all three words. Check at
  360 and 375 px.

### L5. Low. The sample's button is part of the figure's name

- Where: `sample-board.tsx`. The button is inside `figcaption`, which names the figure.
- Failure case: a screen reader can say the figure as "Sample draft. Six teams make three rounds of
  picks, then your team gets a grade. Pause the sample draft".
- Fix: put the flex row in a `div`, with the words in `figcaption` and the button beside it. A
  `figcaption` must be a direct child of `figure`, so use `aria-labelledby` on the figure with the id of
  the words if the row stays one element.

### L6. Low. My drafts still moves when it loads

- Where: `app/tools/mock-draft/my-drafts.tsx`. The held rows are 101 px. Real rows are taller on a phone,
  where the details wrap. The loading sentence and its margin (about 40 px) also go away.
- Fix: draw the loading sentence over the held rows with `sr-only` while loading, and hold taller rows
  under `sm`. Some movement stays, since the number of rooms is not known.

### L7. Low. The grade is read before the draft it belongs to

- Where: `room-row.tsx`. The grade square comes before the link, so the order heard is "Grade B minus",
  then the room name.
- Failure case: going down the list by line, each grade is heard with no room yet, straight after the
  details of the room before it.
- Fix: put the text block first in the code and the square second, and place the square in column 1 with
  `col-start-1 row-start-1`.

### Copy

Each of these is low. Every other new sentence matches the code and the copy rules, and both grade lines
are left out while grades are off or unread.

- L8. "Draft a player well after his rank and ADP, and the room calls it a Nice Pick. The biggest ones are
  called a Robbery." Plural and singular do not match, and the room's own words are "Nice pick". Rewrite:
  "Draft a player well after his rank and ADP, and the room calls it a Nice pick. An even bigger one is
  called a Robbery." Title: "Nice pick".
- L9. "See the range of picks where he went in real dynasty startup drafts. It shows once at least 10 of
  those drafts took him." The count is for one format, and no player in one quarterback with tight end
  premium has 10 (MD-T126A-build.md), so a reader in that format never sees it. Rewrite: "See the range
  of picks where he went in real dynasty startup drafts. It shows when at least 10 drafts in your format
  took him."
- L10. "It is an estimate from each player's rank and ADP, and from the positions the teams in between
  still need." ADP is first used here and explained only at the foot of the page. Rewrite: "It is an
  estimate from each player's rank and average draft position (ADP), and from the positions the teams in
  between still need."

### L11. Low. The sample can end before its button knows

- Where: `sample-board.tsx`. The drawing starts with the page's HTML, and the end is caught by
  `onAnimationEnd`, which works only once the page's script has loaded.
- Failure case: on a slow phone where the script takes over 7.6 seconds, the end is missed. The button
  says "Pause" with nothing moving, and "Play again" never comes.
- Fix: in an effect keyed on `run`, if the stamp's `getAnimations()` has none running or waiting, call
  `setDone(true)`. Skip it when reduced motion is on.

## Checks

- Live function: same hash as the file (d02174966503faf12e86d5814331028e, 2,108 characters), security
  definer, empty search_path, execute for service_role and the owner role postgres only. 26 rooms, none
  with the wrong number of teams. `lib/database.types.ts` matches.
- Every column of a room with no default is written, and the rest take the defaults of a new lobby. I
  could not compare with the old two-step code, because these files were never committed.
- npm run typecheck: 2 errors, both in results test files the other agent is editing
  (`grade-list.test.tsx`, `results-view.test.tsx`). None in the reviewed files.
- eslint on the reviewed folders and files, no warnings allowed: clean.
- vitest on the named folders, the bar, pages that hold a bar, and the guard, naming and migration tests:
  118 files, 1,777 passed, 8 skipped.
- Search for hex colors, rgb, gradients and rounded classes in the reviewed files: none.
