# MD-T116 build: grades show the sign, screen readers hear the word

Plan 21.4 item 17, plus the lead's note: visible "C-", spoken "C minus".

## What was done

- lib/draft-grading/scale.ts: gradeWords is gone. gradeText(letter) is what is
  seen ("C-"). spokenGrade(letter) is what is said ("C minus"). splitReview
  splits a review after its opening letter. Old stored openings ("B minus, ") are
  still matched and rewritten to the sign.
- gradeText is not called shownGrade because components/trade-finder.tsx has a
  variable of that name, which trips the guard.
- New components/draft-grading/grade-letter.tsx: one span, role="img", one text
  node "C-", aria-label "C minus". It sits inside the p, dd and span, never on them.
- New components/draft-grading/grade-review.tsx: a review paragraph with its
  opening letter drawn by GradeLetter.
- Used on: On The Clock completion screen and grades list (and their reviews),
  mock results grade list, reviews and hero, public share card page.
- Plain strings that are seen use the sign: copied text, league chat text, stored
  review text, both pictures, page title, link preview description.
- Alt text and the picture description header use the spoken words
  (draftCardDescription speaks by default).
- Layout: the completion grade is back to text-[clamp(88px,14vw,140px)] with
  sm:min-w-[178px]. The sm:w-[260px] class is gone. Both grade lists are back to
  w-16 text-5xl. Checked in code only.
- No announcer line, toast or admin page shows a grade letter.

## Files

Created: components/draft-grading/grade-letter.tsx, grade-review.tsx,
grade-letter.test.tsx.

Changed: lib/draft-grading/scale.ts, scale.test.ts, guard.test.ts;
lib/mock-draft/draft-card.ts, grade-words.ts; lib/on-the-clock/draft-grade.ts,
draft-recap.ts; app/tools/on-the-clock/draft-complete.tsx, draft-grades.tsx;
components/mock-draft/results/grade-list.tsx, results-view.tsx;
components/mock-draft/share/draft-card-image.tsx, draft-card-page.tsx;
app/draft-card/[token]/page.tsx.

## Changed test expectations

- scale.test: gradeText gives "A+", "B-", "C" (was words). The words case is now
  spokenGrade. A rewritten review opens "C-, " (was "C minus, "). New cases for
  old spelled openings and splitReview.
- guard.test: gradeText and spokenGrade are defined in scale.ts only. A spelled
  grade may appear in scale.ts only (new patterns, with samples). spokenGrade may
  be used only by scale.ts, grade-letter.tsx and draft-card.ts.
- draft-grades.test: list and completion screen hold the GradeLetter element, the
  words are never text, chat text reads "B-: Jo". The test that pinned
  sm:w-[260px] for the word MINUS is removed.
- grade-list.test: A-, A and A+ are GradeLetter elements.
- results-view.test: the hero is a GradeLetter element, copied text reads "(B-)".
- page.test (draft card): title and fact read "B+"; alt stays "Draft grade B plus".
- draft-card route, results image route: the drawn text is "B+"; the description
  header stays "B plus".
- draft-results.test: review opening pattern is [A-F][+-]?.
- finish-room.test, share-card.test: function name and comment only.

## Checks

- npx vitest run lib/draft-grading components/draft-grading components/mock-draft
  app/mock-draft app/draft-card app/api/og/draft-card app/tools/on-the-clock
  lib/on-the-clock lib/mock-draft/draft lib/mock-draft/server guard.test
  naming.test: 162 files, 2033 tests, all pass.
- An earlier run over all of lib/mock-draft had 8 failures in cpu-human.test.ts
  and simulation.test.ts (draft behavior, the cpu agent's area, not grades).
- npx eslint on the grading, results, share and On The Clock files: clean.
- npx tsc --noEmit -p . : one error, in .next/types/app/mock-draft/new/page.ts
  (the page's props type is "Props | undefined"). Not a file of this task.

## Unverified

- No browser or screen reader check.
