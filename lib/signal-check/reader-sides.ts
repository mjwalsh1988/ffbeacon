/**
 * Signal Check's "Side A" and "Side B" in the reader's own words.
 *
 * The verdict sentence, the explanation and the side adjustments come from
 * admin-editable templates that say "Side A" and "Side B". In a league trade
 * the builder says "You send" and "You receive", so a verdict about sides made
 * the reader work out which was which, in the reverse of the builder's order.
 *
 * A side holds what it receives, and the reader is always side A here, so A is
 * what the reader receives and B is what they send. Only use this where that is
 * true. The no-league calculator, shared links and Discord keep other names.
 *
 * Applied when the text is shown, never to stored text: saved suggestions keep
 * the raw wording and lib/league-blueprint/strategy.ts parses it.
 *
 * Pure and word-bounded, so "Sideline" and "Inside" are untouched.
 */

import type { BuilderView } from "./builder-view";
import type { SideKey } from "./types";

/** Lower case, for use inside a sentence. */
export const READER_SIDE_PHRASE: Record<SideKey, string> = {
  a: "what you receive",
  b: "what you send",
};

const READER_SIDE_HEADING: Record<SideKey, string> = { a: "You receive", b: "You send" };

const POSSESSIVE: Record<SideKey, string> = {
  a: "the receiving side's",
  b: "the sending side's",
};

/** The order the league builder shows its sides in: what you send, first. */
export const READER_SIDE_ORDER: readonly [SideKey, SideKey] = ["b", "a"];

/** A side wins, but what it holds is worth more. Any verb not here is kept. */
const VERBS: Record<string, string> = {
  wins: "is worth more",
  receives: "includes",
  carries: "is",
};

const SIDE = /\bSide ([AB])\b(?:('s)\b| (wins|receives|carries)\b)?/g;

export function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Rewrite every "Side A" and "Side B" in a sentence or paragraph. */
export function readerSideText(text: string): string {
  return text.replace(
    SIDE,
    (_match, letter: string, possessive: string | undefined, verb: string | undefined, at: number) => {
      const side: SideKey = letter === "A" ? "a" : "b";
      const phrase = possessive
        ? POSSESSIVE[side]
        : verb
          ? `${READER_SIDE_PHRASE[side]} ${VERBS[verb]}`
          : READER_SIDE_PHRASE[side];
      const startsSentence = /(?:^|[.!?])\s*$/.test(text.slice(0, at));
      return startsSentence ? capitalizeFirst(phrase) : phrase;
    },
  );
}

/**
 * A result as a league reader sees it: their wording, their labels, and what
 * they send first. Side keys and the winner are left alone, so anything keyed
 * by side (asset photos, the margin graph) still lines up.
 */
export function toReaderView(view: BuilderView): BuilderView {
  return {
    ...view,
    verdictLabel: readerSideText(view.verdictLabel),
    explanation: readerSideText(view.explanation),
    sides: READER_SIDE_ORDER.flatMap((key) =>
      view.sides
        .filter((s) => s.side === key)
        .map((s) => ({ ...s, teamLabel: READER_SIDE_HEADING[key] })),
    ),
  };
}
