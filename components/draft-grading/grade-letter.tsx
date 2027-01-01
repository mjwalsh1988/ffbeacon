import { gradeText, spokenGrade } from "@/lib/draft-grading/scale";

/**
 * A grade letter on a page: one element, one text node ("C-"), whose accessible name
 * says the sign as a word. Put it inside a cell or heading, never make it one.
 */
export function GradeLetter({ letter }: { letter: string }) {
  return (
    <span role="img" aria-label={spokenGrade(letter)}>
      {gradeText(letter)}
    </span>
  );
}
