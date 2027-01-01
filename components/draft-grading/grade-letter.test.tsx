import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { GradeLetter } from "./grade-letter";
import { GradeReview } from "./grade-review";

it.each([
  ["C-", "C minus"],
  ["B+", "B plus"],
  ["C", "C"],
])("shows %s once and names it %s", (letter, name) => {
  expect(renderToStaticMarkup(<GradeLetter letter={letter} />)).toBe(
    `<span role="img" aria-label="${name}">${letter}</span>`,
  );
});

it("names the letter a review opens with and leaves the rest as text", () => {
  expect(renderToStaticMarkup(<GradeReview review="C- so far, 3rd of 12." />)).toBe(
    '<span role="img" aria-label="C minus">C-</span> so far, 3rd of 12.',
  );
  expect(renderToStaticMarkup(<GradeReview review="A team that waited." />)).toBe("A team that waited.");
});
