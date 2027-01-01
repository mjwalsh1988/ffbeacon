# MD-T091 fix 3 review

No high findings. Findings 1 and 2 should be fixed before launch. The rest are low and can wait.

Everything was judged by reading the code and running tests. Nothing was looked at in a browser, so the sizes in findings 1 and 2 are worked out from the classes and need one look at 360 px.

## Findings

### 1. Medium: on a phone the list still moves as the reader's turn starts

Files: `components/mock-draft/draft/risk-line.tsx` 53 to 82, `components/mock-draft/draft/spotlight-card.tsx` 193, `components/mock-draft/draft/draft-body.tsx` 240.

Three things above the list get taller at that moment below 640 px:
- The warning box. It is set to 92 px, but names stack, one 48 px row each. Two names make it about 140 px and three about 188 px, plus the "and N more" line. Even one name can pass 92 px, because "3 players in your queue may not last to pick 34." is likely to wrap at 360 px.
- "If you wait, [name] is likely gone." is a new row under the card's buttons, at least 32 px.
- "You pick again in 12 picks." is likely to wrap under "Your turn. Draft anyone on this list."

Failure case: a person is about to press a player in the list as their turn starts. The list drops by a row, and the press lands on a different player's Draft button, which has just become usable. With "ask before drafting" off, the wrong player is drafted.

Fix, all three:
- `risk-line.tsx`: show one name on a phone and three from 640 px: `const shown = useMedia("(min-width: 640px)") ? 3 : 1`, and slice by it. Do not hide the extra rows with a class, because the focus keeper would try to focus a hidden row. Put the overflow in the count line, not a line of its own. Set both boxes to `min-h-[112px] sm:min-h-[92px]`. The other names stay reachable in the queue, which carries the same marks.
- `spotlight-card.tsx`: wrap the note in a `div` with `min-h-10 sm:min-h-0 sm:self-center` that is always drawn when `canQueue` is true, empty when there is no note.
- `draft-body.tsx` 240: add `min-h-10 content-start sm:min-h-0` to the flex row holding the two lines.

### 2. Medium: on a phone the Drafted stamp covers part of the clock

File: `components/mock-draft/room/pick-moment.tsx` 144.

Failure case: at a turn of the snake the next pick is already running, and the lower part of the time left is hidden for 2.5 seconds. The time must always be readable.

Fix: make the stamp small enough to sit inside the row of pick squares. At 360 px the eight squares take 220 px of about 328, so the right end of that row is free. Use:

`${stamp} pointer-events-none absolute bottom-7 right-4 z-20 max-sm:border-2 max-sm:px-2 max-sm:pb-0.5 max-sm:pt-1 max-sm:text-[18px] sm:right-56`

It is then about 26 px tall, between the progress bar and the digits, and covers neither. Check at 360 px in both editions.

### 3. Low: a finished version 3 room with a tie can still show one Best Drafter

File: `lib/mock-draft/server/finish-room.ts`, `readStoredResults`, the early return for `RESULTS_VERSION`.

Failure case: a room finished before this fix has two teams tied on the top score. The grade list and headline say "Tied for 1st", but the award names one of them, on the results page and on the share card. Rooms of versions 1 and 2, and rooms finished from now on, are right. Only rooms made before launch are affected.

Fix: replace the early return with one that also runs the awards, with no read of the picks:

```ts
if (!data) return results;
if (stored.resultsVersion === RESULTS_VERSION) {
  const gives = (id: string) => stored.awards?.some((award) => award.id === id) ?? false;
  const awards =
    stored.awards &&
    withOurAwards(stored.awards, { steals: stored.steals, grades: results.grades, teams: data.teams, gives });
  return { ...results, awards };
}
```

Add a test in `finish-room.test.ts`: a version 3 room, two equal top scores, one stored award, both teams named on read.

### 4. Low: some phones will show "Remove" after a tap

File: `app/globals.css`, the `.ss-btn-queue` block, `@media (hover: hover)`.

Failure case: some Android phones report that they can hover. After a tap the hover style sticks, so a player just queued shows a red "Remove" and not "Queued".

Fix: `@media (hover: hover) and (pointer: fine)`. The test at `player-parts.test.tsx` 111 looks for the old text and must be changed with it. That test also reads only the CSS before the media block, so a hover rule added after the block would pass. Check the text on both sides of the block.

### 5. Low: three fixes have no test that would catch their return

- Heights on a phone (finding 1): the test only checks that the box is there before the turn. Add one with three names at risk on a narrow screen that expects one name row.
- The stamp's place (finding 2): assert the phone classes on `data-pick-moment="stamp"`.
- Version 3 ties (finding 3): as above.

## Answers asked for

- The box over the list: keep it. It tells a new person what the queue warning does, and removing it would bring back the jump. The copy follows the rules. Its cost is about 112 px on a phone at all times, which is acceptable only with the one name limit in finding 1.
- Best Drafter for ties: consistent at finish, on read for versions 1 and 2, on the share card and in both pictures. The gap is finding 3.
- The builder's known limit that My drafts does not say tied is out of date. It does (`app/tools/mock-draft/room-row.tsx`), with tests.
- The five fixes checked for real tests, by reading and not by breaking a copy: the queue button's names and labels, one source for the best pick, "You drafted X." once, tied places with shared Best Drafter, and focus never on the page body. Each has an assertion that fails without the fix. The focus test proves where focus lands, not that it moves before paint.
- Computer drafts: no `cpu*` file, `choose-pick.ts` or `recommend.ts` is among the files changed in this round, and none of them imports a changed rule or wording file. The pool loader takes one constant from `market-words.ts`, `REAL_DRAFTS_MIN`, which is 10. Its earlier value could not be compared, because the folder is not in git yet.

## Checks run

- `npm run typecheck`: passed.
- `npx eslint --max-warnings 0` on the reviewed folders and files: passed.
- vitest on the named folders with the guard and naming tests: 162 files, 2630 tests, all passed.
- The six computer pick test files, `cpu-rules.test.ts` and the fixed seed tests included, run again alone: 323 tests, all passed.
