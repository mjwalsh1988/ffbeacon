# MD-T110 fix: review findings

## Fixed

1. MINUS breaking mid-word: the completion grade column is sm:w-[260px]. From the
   reviewer's measurements at 96px, MINUS is 238px and PLUS 176px; the letters
   and "A" to "F" are single characters. At 72px on a phone MINUS is 178px.
2. Guard: lib/draft-grading/guard.test.ts now fails on a plain A/B/C/F scale
   (comparisons, ternaries, letter-keyed or letter-valued tables), on " minus"
   replaced from a string or a regex, and on a new reader of stored mock draft
   results, saved On The Clock drafts, or a grade letter. It also tests its own
   patterns against the reviewer's samples. No production code was flagged as a
   second scale.
3. Version 1 snapshots: the completion screen takes the saved (empty) grades and
   shows the grades tab's "will not be regraded" sentence, with no spinner.
4. Rounding: new shownScore in scale.ts (rounds down), used by the grades list and
   the completion screen. One expectation from the build changed: 69.6 now prints
   69, was 70.
5. Long names: the grades list wraps with break-words in place of truncate.
6. Record only: one stored team moves from B to B plus because the letter now
   comes from the rounded score. It is the one exception to "C plus and up do not
   move".
7. Comment line wrapped.

## Not flagged by the guard: share card readers

app/draft-card/[token]/page.tsx and components/mock-draft/share/draft-card-page.tsx
read a grade letter. Their data comes from readPublicCard, which uses
readStoredResults, so they are on the display list. A new reader added after this
will fail the guard until it is checked and listed.

## For the share card agent

- components/mock-draft/results/grade-list.tsx line 176 still prints
  Math.round(grade.score) beside the letter, so 62.6 shows 63 next to a C. Use
  shownScore(grade.score) from lib/draft-grading/scale.ts, with a test (62.6
  prints 62). Not edited here.

## Checks

- npx tsc --noEmit -p . : clean.
- npx eslint on the seven files touched: clean.
- npx vitest run lib/draft-grading app/tools/on-the-clock lib/on-the-clock and
  every guard and naming test: 81 files, 853 tests, all pass. The new tests in
  draft-grades.test.tsx failed (5 of 5) before the fixes.

## Unverified

- No browser check of the completion screen at 640px and 1280px.
