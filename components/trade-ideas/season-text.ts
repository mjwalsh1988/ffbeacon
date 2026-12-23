/**
 * The engine writes its sentences from whatever figures it was handed, and a
 * stored or freshly searched suggestion can still carry last season's lineup and
 * schedule in words. Once the season is over those sentences are left out.
 */
// "This ranking leads on" is the Compete or Rebuild opener: those controls are
// gone after the season, and the sentence at the top already says how trades
// are ranked.
const SEASON_WORDS =
  /this ranking leads on|points a week|projected|projection|lineup|schedule|chasing this season|middle of the pack|power pulse|playoff|surviving|odds/i;

/** Drops each sentence about the finished season, keeping paragraph breaks. */
export function dropSeasonSentences(text: string): string {
  return (
    text
      .split("\n\n")
      .map((paragraph) =>
        paragraph
          // A capital after a lowercase letter or digit, so "A.J. Brown" holds.
          .split(/(?<=[a-z0-9%)'][.?!])\s+(?=[A-Z])/)
          .filter((sentence) => !SEASON_WORDS.test(sentence))
          .join(" "),
      )
      .filter(Boolean)
      .join("\n\n")
  );
}

/**
 * A pitch opens by naming the trade, and a pick label in it can carry a handle
 * or team name ("via @lineupking") that reads like a season word. That first
 * paragraph is kept whole and only the rest is filtered.
 */
export function dropPitchSeasonSentences(pitch: string): string {
  const [opening, ...rest] = pitch.split("\n\n");
  return [opening, dropSeasonSentences(rest.join("\n\n"))].filter(Boolean).join("\n\n");
}
