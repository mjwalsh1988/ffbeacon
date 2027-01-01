# MD-T110 build: one grading system, one scale

Spec: design-spec-2.md part C. Plan 21.4 items 1 and 1a.

## What was done

- lib/draft-grading/grade-draft.ts has gradeDraft(), the only caller of
  computeDraftGrades. The live On The Clock room, the completed draft snapshot,
  the repair script and computeDraftResults all call it.
- lib/draft-grading/scale.ts has the letter table from spec C3, letterFor,
  gradeWords, AVERAGE_TEAM_SENTENCE and withCurrentLetter.
- Stored grades keep their score. Their letter and the opening of their review are
  worked out on each read, in rowToPayload (On The Clock) and readStoredResults
  (mock drafts). No migration, no backfill, no database write.
- On The Clock now shows grades in words: the grades list, the completion screen,
  the review and the league chat text. The grades list draws the grade once.
- Both features show the same sentence about what an average team gets.
- GRADE_VERSION is 2. RESULTS_VERSION stays 1. MARKET_REFERENCE is exported.
- gradeDraft also returns the pick surpluses, ready for the steals task.
- A finished room with no draft position data and no projections logs a warning
  (spec C3, known limit).

## Files

Created:
- lib/draft-grading/scale.ts, grade-draft.ts, scale.test.ts, guard.test.ts
- app/tools/on-the-clock/draft-grades.test.tsx

Changed:
- lib/on-the-clock/draft-grade.ts, draft-snapshot.ts, heavy-engines.ts,
  draft-recap.ts, draft-intel.test.ts, draft-snapshot-finalize.test.ts
- app/tools/on-the-clock/on-the-clock-client.tsx, draft-grades.tsx,
  draft-complete.tsx
- scripts/repair-draft-snapshot-grades.ts
- lib/mock-draft/draft-results.ts, grade-words.ts, server/finish-room.ts,
  server/finish-room.test.ts, server/advance.test.ts, server/picks.test.ts
- components/mock-draft/results/grade-list.tsx, grade-list.test.tsx

server/read-results.ts was on the task list and needed no change.

## Changed test expectations

- grade-list.test.tsx: a score of 50 is "C", was "D plus". The average team
  sentence is the new one.
- advance.test.ts and picks.test.ts: gradeVersion is 2, was 1. Not a letter.
- draft-intel.test.ts: only the import moved. All four letters are the same.
- No other existing expectation changed.

## Slot count check (spec C2)

The live room and the snapshot both take the slot count from the same Draft Pulse
service. One mismatch was fixed: in snapshot mode the room took its teams from the
snapshot and its slot count from the live pulse. Both now come from one pulse. It
could only affect a version 1 snapshot, which shows no grades tab.

## Decisions where the spec was silent

- The live room no longer grades before the first pick. The tab already showed its
  "nothing to grade yet" card then, but the league chat text could list grades.
- League chat lines read "B minus: Name".
- The completion screen grade is 72px on a phone and 96px above, in a 220px column,
  so "B minus" takes two lines. It was one or two characters at up to 140px.

## Cache keys

No cache key needed a version. No server cache holds a grade: the snapshot API
answers private, no-store, and the results page reads the row. The member picture
(app/mock-draft/[code]/results/image) is kept by the member's own browser for 60
seconds, so an old letter could last that long after release.

## What the "same inputs" test leaves out

The guard sends one draft through both paths, with and without projections, and
every team's score, letter and rank match. The future part is set to weight 0 on
the On The Clock side. A Sleeper dynasty team is always scored on future picks,
and a mock draft team with no rookie picks is not. Spec C1 calls this a difference
of input and keeps it. It means a real Sleeper draft and a mock draft with the same
players can still score differently, because the Sleeper team also has future picks.

## Checks

- npx tsc --noEmit -p . : clean.
- npx eslint on every file created or changed: clean. A comment in
  on-the-clock-client.tsx was rewrapped after the type check and the tests.
- npx vitest run on lib/draft-grading, lib/mock-draft, lib/on-the-clock,
  app/tools/on-the-clock, app/mock-draft, components/mock-draft,
  app/api/on-the-clock, the repair script test, and every guard.test.ts and
  naming.test.ts: 2526 passed, 7 failed.
- All 7 failures are in app/tools/on-the-clock/page.test.tsx: "A component
  suspended while responding to synchronous input". This task did not touch
  page.tsx. The only change in it is another task's MockDraftBar, which is the
  likely cause: the test renders with renderToStaticMarkup and probably needs to
  mock that bar. Not confirmed by running the test without the bar.

## Unverified

- No browser check. Look at the On The Clock grades list and completion screen at
  360px and on desktop, in both editions, with a "B minus" grade.
- No stored snapshot from the live database was opened. The read path is tested with
  a made-up row.
