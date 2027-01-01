import { splitReview } from "@/lib/draft-grading/scale";
import { GradeLetter } from "./grade-letter";

/** A grade's review, with the letter it opens with named for a screen reader. */
export function GradeReview({ review }: { review: string }) {
  const { letter, rest } = splitReview(review);
  return (
    <>
      {letter && <GradeLetter letter={letter} />}
      {rest}
    </>
  );
}
