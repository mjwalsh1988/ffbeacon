/**
 * lib/end-sentence.ts
 *
 * A template that appends "." after a player name prints "Jr.." for half the
 * juniors in the league. Sentences that can end on a name go through here.
 *
 * Pure with no imports.
 */

/** Ends a sentence with one period, adding none after "Jr." or other end punctuation. */
export function endSentence(text: string): string {
  const s = text.trimEnd();
  return /[.!?]$/.test(s) ? s : `${s}.`;
}
