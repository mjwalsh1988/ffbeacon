import { CHOICES_RESULT_ID } from "./ids";

export type ChoicesOutcome =
  /** What is on the page follows the saved choices, or there are none to follow. */
  | "applied"
  /** The reader asked for the standard version. */
  | "standard"
  /** The standard version is showing because theirs could not be built. */
  | "unavailable"
  /** No new plan or trade ideas came back at all. */
  | "refused";

/**
 * What the page did with the member's choices, left in the page beside the
 * advice for the panel to read once a refresh lands. The panel streams apart
 * from the advice, so it cannot be told any other way, and without this it
 * would call a plan "up to date" that was never built. Draws nothing.
 */
export function ChoicesResult({ outcome }: { outcome: ChoicesOutcome }) {
  return <span id={CHOICES_RESULT_ID} data-result={outcome} hidden />;
}
