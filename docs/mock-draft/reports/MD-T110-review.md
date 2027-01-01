# MD-T110 review: one grading system, one scale

No high findings. Two medium, five low.

## Findings

### 1. Medium. "MINUS" is wider than its box on the On The Clock completion screen
app/tools/on-the-clock/draft-complete.tsx lines 445 and 450. From 640px up, the
grade is 96px type in a 220px column. Measured from the advance widths in
assets/og-fonts/BigShoulders-Black.ttf (kerning not counted), "MINUS" is 238px wide at
96px. ss-display sets overflow-wrap: break-word, so the word itself breaks.
Failure: a team graded B minus on a desktop sees "B", "MINU", "S".
"PLUS" is 176px and fits. On a phone "MINUS" is 178px at 72px and fits.
Fix: change sm:w-[220px] to sm:w-[260px]. Or keep the width and use sm:text-[84px]
(about 208px). Then look at a B minus at 640px and at 1280px in a browser.

### 2. Medium. The guard test misses the most likely second mappings
lib/draft-grading/guard.test.ts lines 76 to 90. I ran its patterns on sample code:
- A plain scale, `if (s >= 80) return "A"; if (s >= 70) return "B"; return "F"`,
  counts 0 signed letters and passes.
- A map with letter keys, `{ A: 90, B: 80, C: 48 }`, counts 0 and passes.
- A letter with its sign added separately, `base + (x ? "+" : "-")`, counts 0 and passes.
- `letter.replace(/-/, " minus")` is not caught, only the quoted form is.
- Nothing fails when a new file reads a stored letter without withCurrentLetter. The
  test only checks that two known files use it. The share card task is about to add a
  reader, so this is the gap that matters most.
Fix, in the same file:
- Add a check that the files selecting `results` from mock_draft_rooms are only
  lib/mock-draft/server/finish-room.ts, plus cleanup.ts, which only filters on it.
- Add a check that the files reading on_the_clock_draft_snapshots are the known list:
  draft-snapshot.ts, manager-pulse/load.ts (score only), the snapshot API route
  (id only), the admin panel and the repair script.
- Add a check that `.letter` is read only in a known list of display files.
- Fail on any file outside scale.ts with a numeric comparison followed by return of a
  quoted single letter A, B, C, D or F, twice or more.
- Match " minus" as a replacement whether the first argument is a string or a regex.

### 3. Low, older than this task. Version 1 snapshots show a grade on one screen and refuse it on another
app/tools/on-the-clock/on-the-clock-client.tsx line 3034 and about line 4014. A version 1
snapshot has no stored grades. The grades tab says it "will not be regraded". The
completion screen of the same draft calls gradeDraft and shows a grade, because
gradesNeeded is true on the pick view of a finished draft. The live database has 17
such drafts, all with a stored board and none with a pulse, so that grade has no lineup,
construction or reliability part. It uses the shared function and scale, so it is not
a second path. The builder's note that a version 1 snapshot shows no grade is true of
the tab only.
Fix: use `snapshotMode ? snapshot.grades : ...` at line 3035. A version 1 row then
gives an empty list, and the completion screen says it could not be graded. That line
says "yet", so for version 1 use the wording of the grades tab.

### 4. Low. The whole number shown can sit in the next band
draft-grades.tsx line 135, draft-complete.tsx line 334, grade-list.tsx line 176. The
letter comes from the score to one decimal, the page shows a whole number. A 62.6
prints "63 out of 100" with C, next to a real 63 with C plus. In the stored drafts at
least 16 of 392 teams do this (checked at 48, 63 and 68 only). It also happened before.
Fix: one helper in scale.ts, `shownScore(score) = Math.floor(score)`, used in all
three places. The bands stay as in the spec.

### 5. Low. Long names lose more room on a phone
draft-grades.tsx lines 119 to 133. The grade column grew from 64px to 96px and the name
and team lines still use `truncate`. At 360px that leaves about 150px, down from about
180px. A long name is cut, and the "(You)" tag sits inside the cut line, so it can
disappear for a sighted reader. The mock draft list wraps instead.
Fix: replace `truncate` with `break-words` on both lines, as grade-list.tsx does.

### 6. Low. The score rounding moved one good grade
draft-grade.ts line 570. The letter now comes from the rounded score, as the spec asks.
One stored team moves from B to B plus. The spec says C plus and up do not move. This
is correct behavior and needs no code change. Record it as the one exception.

### 7. Low. Comment wrap
on-the-clock-client.tsx line 136 is one very long comment line. Rewrap it.

## Question 1: one path

Yes. computeDraftGrades has one caller, gradeDraft. gradeDraft has four callers: the
room, the snapshot finalizer, the repair script and mock drafts. letterFor and gradeWords
are defined once. I found no other mapping in app, components, lib, scripts or
supabase/migrations. Emails, the league relay, admin pages, AI prompts, the announcer
and the social pictures do not use a draft grade letter. Manager Pulse reads the stored
score as a number. Game Plan and Blueprint grades are a separate team score out of 10.

## Question 2: the scale and old letters

The boundaries match the spec exactly.

Live database: 392 stored teams in 33 version 2 drafts.
- New letters: A plus 6, A 13, A minus 11, B plus 22, B 23, B minus 26, C plus 53,
  C 155, C minus 42, D plus 19, D 15, D minus 6, F 1. This matches the spec's table.
- No table has a column of its own for a draft letter. The letter is stored, inside the
  `grades` jsonb of on_the_clock_draft_snapshots, and all 392 are old-scale letters.
  It will also be inside mock_draft_rooms.results. Neither is shown as stored.
- Every score and review is present, and every review opens in a form
  withCurrentLetter can rewrite.
- No mock draft results are stored yet.

Can old and new letters mix after release?
- Saved On The Clock drafts: no. rowToPayload rewrites the letter and the opening.
- Mock draft results: no. readStoredResults does the same.
- Server data cache: no. No cached function holds a draft letter.
- Snapshot API: no. It answers private, no-store.
- Social picture cache: no. No public picture prints a grade.
- Member picture, kept 60 seconds in that member's browser: not at this release, because
  no mock draft has finished. After a later change of scale, for up to 60 seconds. No
  fix needed.
- A tab open across the release: a live room keeps showing old letters until it is
  reloaded. No fix needed beyond a reload.
- Text already pasted into a league chat keeps the old letter. Nothing can change it.
- Reading the database by hand shows old letters. gradeVersion is stored for mock
  drafts only. No fix needed.

## Question 3: future picks

It is one function with a documented input, not a second scoring path. The same
gradeDraft and the same scale run both times. Mock drafts set the weight of the
future part to 0 when nobody drafted a rookie pick with a value, and the weight of
trades to 0 always. The engine then shares that weight among the other parts. This meets
"same inputs, same grade", and the guard proves it for one draft with that part left out.

The effect is not small. I took the future part out of the stored dynasty scores, using
the stored rounded weights, so these are close estimates. Of 116 startup teams, 59 would
get a different letter, 10 of them by two or more steps. The average move is 4.3 points
and the largest 17.6.

What to tell the owner: "Both tools use the same grading code and the same scale. A real
dynasty league also grades the future picks each team holds and any trades made during
the draft. A mock draft has no trades, and it has future picks only if rookie picks were
drafted. So the same players can get a different letter in each, often one step apart.
The list under each grade shows which parts counted." No change is needed unless the
owner wants real drafts graded without future picks, which would be a new decision.

## Question 4: other behavior changes

- Ordering and ties are unchanged: score, then roster number.
- Rounding: finding 6.
- Review text: only the opening changed, to words.
- The live room no longer grades before the first pick, so the league chat text no
  longer lists grades then.
- Grades list: one real text node for the grade, no hidden copy. Nothing is hidden at a
  phone width except the cut names in finding 5.

## Question 5: the 7 failing tests

Cause: page.tsx now renders MockDraftBar, which is an async server component
(components/mock-draft/mock-draft-bar.tsx line 19). The test renders with
renderToStaticMarkup, which cannot wait for one, so React reports a suspended component.
It is not a grading fault. The other agent's one-line mock of the bar is already in
page.test.tsx and all its tests pass now. I did not run the test with the mock removed.

## Checks

- npx tsc --noEmit -p . : clean, run twice.
- npx eslint on the reviewed files: clean.
- npx vitest run on lib/draft-grading, lib/mock-draft, lib/on-the-clock,
  app/tools/on-the-clock, app/mock-draft, components/mock-draft, app/api/on-the-clock,
  the repair script test and every guard and naming test: 191 files, 2541 tests, all pass.
- The first run, about 90 seconds earlier, had 5 failures in
  lib/mock-draft/server/finish-room.test.ts, all about awards, steals and
  resultsVersion 2. Another agent was part way through adding those. Run it again when
  that task is done.
- Not checked in a browser.
