/**
 * Owns the plain words for a value format on the setup page: the short name on
 * a tile ("Superflex, TE premium") and the full one with its scoring. Pure and
 * safe in the browser.
 */

import type { FormatChoice } from "./types";

const SCORING_WORDS: Record<string, string> = { ppr: "PPR", half_ppr: "Half PPR", standard: "Standard scoring" };

export const scoringWords = (scoringType: string): string | undefined => SCORING_WORDS[scoringType];

export function shortFormatName(format: Pick<FormatChoice, "isSuperflex" | "isTePremium">): string {
  const base = format.isSuperflex ? "Superflex" : "1QB";
  return format.isTePremium ? `${base}, TE premium` : base;
}

/** True when two offered formats would share a short name, so each keeps its own. */
export function sharesShortName(format: FormatChoice, formats: readonly FormatChoice[]): boolean {
  return formats.filter((other) => shortFormatName(other) === shortFormatName(format)).length > 1;
}

/** "Superflex, TE premium, PPR". A format's own name already says its scoring. */
export function plainFormatName(format: FormatChoice, formats: readonly FormatChoice[]): string {
  if (sharesShortName(format, formats)) return format.displayName;
  return [shortFormatName(format), scoringWords(format.scoringType)].filter(Boolean).join(", ");
}
