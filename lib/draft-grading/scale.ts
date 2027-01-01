/**
 * The one grading scale, for On The Clock and for mock drafts.
 *
 * Owns which letter a 0 to 100 score gets, how a grade is shown, the
 * sentence that says what an average team gets, and how a stored grade is brought
 * onto today's scale. Nothing else on the site may map a score to a letter:
 * guard.test.ts beside this file checks that.
 *
 * WHERE C SITS
 * Every part of a grade puts an average team at 50, then blends in a fixed
 * yardstick that lifts most real teams, so an average team lands between 50 and
 * about 62. The C band, 48 up to 63, holds all of that. C+ and up are earned.
 *
 * A stored score is the record and its letter is not. Every reader of a stored
 * grade passes it through withCurrentLetter, so changing this table changes old
 * and new drafts together with no backfill.
 *
 * Pure, tiny and safe in the browser.
 */

/** Best first. A score gets the first letter whose `from` it reaches. */
export const GRADE_SCALE: readonly { letter: string; from: number }[] = [
  { letter: "A+", from: 93 },
  { letter: "A", from: 88 },
  { letter: "A-", from: 83 },
  { letter: "B+", from: 78 },
  { letter: "B", from: 73 },
  { letter: "B-", from: 68 },
  { letter: "C+", from: 63 },
  { letter: "C", from: 48 },
  { letter: "C-", from: 42 },
  { letter: "D+", from: 36 },
  { letter: "D", from: 29 },
  { letter: "D-", from: 20 },
  { letter: "F", from: 0 },
];

/** Letter for a 0 to 100 score. */
export function letterFor(score: number): string {
  return GRADE_SCALE.find((step) => score >= step.from)?.letter ?? "F";
}

/**
 * The whole number printed beside a letter. Rounded down, so 62.6 never prints as
 * 63 next to the C that 63 would not get.
 */
export function shownScore(score: number): number {
  return Math.floor(score);
}

/**
 * The grade as a reader sees it: the letter with its sign, "C-", "B+" or "C". Never
 * the sign spelled out as a word (plan 21.4 item 17).
 */
export function gradeText(letter: string): string {
  return letter;
}

/**
 * The grade as a screen reader says it, "C minus" or "B plus", since many skip a lone
 * hyphen. For accessible names and alt text only, never for text anyone sees. On a
 * page, use components/draft-grading/grade-letter.tsx.
 */
export function spokenGrade(letter: string): string {
  return letter.replace("+", " plus").replace("-", " minus");
}

/** What an average team gets, said the same way wherever grades are explained. */
export const AVERAGE_TEAM_SENTENCE =
  "An average team scores between about 50 and 60 out of 100, which is a C.";

/**
 * The grade a review opens with: "B-, " or "B- so far, ". Some stored reviews spell
 * the sign as a word, so those openings are matched too and rewritten with the sign.
 */
const REVIEW_OPENING = /^[A-F](?:[+-]| plus| minus)?(?=,| so far,)/;

/** A review split after the letter it opens with, so a page can name that letter. */
export function splitReview(review: string): { letter: string | null; rest: string } {
  const opening = REVIEW_OPENING.exec(review)?.[0];
  return opening ? { letter: opening, rest: review.slice(opening.length) } : { letter: null, rest: review };
}

/**
 * A stored grade with the letter, and the review opening, that its score gives
 * today. The rest of the review is left alone, and so is a review that opens some
 * other way.
 */
export function withCurrentLetter<T extends { score: number; letter: string; review: string }>(
  grade: T,
): T {
  const letter = letterFor(grade.score);
  return { ...grade, letter, review: grade.review.replace(REVIEW_OPENING, gradeText(letter)) };
}
